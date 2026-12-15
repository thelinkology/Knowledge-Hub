import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { recordAudit } from '@/server/actions/audit'
import { ENTRY_SELECT, mapEntry, type EntryRow } from './mappers'
import { ConflictError, NotFoundError } from '@/@types/errors'
import { mondayOf } from '@/utils/gantt'
import { allInOrder } from '@/utils/promises'
import { TIMESHEETS_PAGE_SIZE } from '@/constants/app.constant'
import type { Collection } from '@/@types/common'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    DecideTimesheetInput,
    TeamTimesheet,
    Timesheet,
    TimesheetDetail,
    TimesheetsQuery,
    TimesheetStatus,
} from '@/@types/time/TimeEntry'

/*
 * Timesheet approvals (migration 20261215000500). A person submits their own week and can withdraw it until it is
 * approved (callers have checked `time.track`); approvers approve it or send it back with a note, an approved one too
 * (`time.approve`, audited). The database locks the week's hours while it is pending or approved. Every submission is a
 * new timesheet, so a decision by id never lands on hours the approver didn't see.
 */

const SELECT = 'id, week_start, status, submitted_at, decided_by_name, decided_at, note'

interface TimesheetRow {
    id: string
    week_start: string
    status: TimesheetStatus
    submitted_at: string
    decided_by_name: string | null
    decided_at: string | null
    note: string
}

const mapTimesheet = (row: TimesheetRow): Timesheet => ({
    id: row.id,
    weekStart: row.week_start,
    status: row.status,
    submittedAt: new Date(row.submitted_at),
    decidedByName: row.decided_by_name,
    decidedAt: row.decided_at ? new Date(row.decided_at) : null,
    note: row.note,
})

// ── The person's own week ─────────────────────────────────────────────────────────────────────────

/** The person's timesheet for the week that starts on `monday`; null = not submitted */
export async function getTimesheet(user: SessionUser, monday: string): Promise<Timesheet | null> {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('timesheets')
            .select(SELECT)
            .eq('user_id', user.id)
            .eq('week_start', monday)
            .maybeSingle(),
        'load your timesheet',
    )
    return row && mapTimesheet(row)
}

/** Sends the week that holds `day` for approval */
export async function submitTimesheet(user: SessionUser, day: string): Promise<Timesheet> {
    const start = mondayOf(day)
    const { error } = await supabaseAdmin().rpc('submit_timesheet', {
        p_user_id: user.id,
        p_person_name: user.name,
        p_week_start: start,
    })
    if (error) throw toAppError(error, 'submit the timesheet')
    const timesheet = await getTimesheet(user, start)
    if (!timesheet) throw new ConflictError('Your timesheet changed meanwhile. Reload the page.', 'TIMESHEET_CHANGED')
    return timesheet
}

/** Takes the week back while it waits for approval: its hours can change again */
export async function withdrawTimesheet(user: SessionUser, day: string) {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('timesheets')
            .delete()
            .eq('user_id', user.id)
            .eq('week_start', mondayOf(day))
            .eq('status', 'pending')
            .select('id')
            .maybeSingle(),
        'withdraw the timesheet',
    )
    if (!row) {
        throw new ConflictError(
            'This timesheet isn’t waiting for approval any more. If it was approved, ask an approver to send it back.',
            'TIMESHEET_NOT_PENDING',
        )
    }
}

// ── Approvers ─────────────────────────────────────────────────────────────────────────────────────

async function listTimesheets(
    status: TimesheetStatus | null,
    id: string | null,
    offset: number,
    limit: number,
): Promise<Collection<TeamTimesheet>> {
    const rows = unwrap(
        await supabaseAdmin().rpc('list_timesheets', {
            // null, not undefined: an undefined argument is left out of the call and the function isn't found
            p_status: status as TimesheetStatus,
            p_id: id as string,
            p_offset: offset,
            p_limit: limit,
        }),
        'load the timesheets',
    )
    return {
        total: rows[0]?.total ?? 0,
        records: rows.map((row) => ({
            ...mapTimesheet(row),
            personId: row.user_id,
            personName: row.person_name,
            scopedMinutes: row.scoped_minutes,
            otherMinutes: row.other_minutes,
        })),
    }
}

/** The team's timesheets with a status: the longest waiting first, or the latest decided first */
export const getTimesheets = ({ status, page }: TimesheetsQuery): Promise<Collection<TeamTimesheet>> =>
    listTimesheets(status, null, (page - 1) * TIMESHEETS_PAGE_SIZE, TIMESHEETS_PAGE_SIZE)

async function loadTimesheet(timesheetId: string): Promise<TeamTimesheet> {
    const [timesheet] = (await listTimesheets(null, timesheetId, 0, 1)).records
    if (!timesheet) {
        throw new NotFoundError(
            'That timesheet was withdrawn or submitted again. Reload the list.',
            'TIMESHEET_NOT_FOUND',
        )
    }
    return timesheet
}

/** A timesheet and the hours in it */
export async function getTimesheetDetail(timesheetId: string): Promise<TimesheetDetail> {
    const [timesheet, entries] = await allInOrder([
        loadTimesheet(timesheetId),
        supabaseAdmin()
            .from('time_entries')
            .select(ENTRY_SELECT)
            .eq('timesheet_id', timesheetId)
            .order('spent_on')
            .order('created_at')
            .order('id'),
    ])
    return {
        timesheet,
        entries: unwrap(entries, 'load the hours').map((row) => mapEntry(row as unknown as EntryRow)),
    }
}

/** Approves a pending timesheet, or sends a pending or approved one back to its person */
export async function decideTimesheet(
    user: SessionUser,
    timesheetId: string,
    input: DecideTimesheetInput,
): Promise<TeamTimesheet> {
    const before = await loadTimesheet(timesheetId)
    const approve = input.decision === 'approve'
    const note = input.decision === 'return' ? input.note : ''
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('timesheets')
            .update({
                status: approve ? 'approved' : 'returned',
                note,
                decided_by: user.id,
                decided_by_name: user.name,
                decided_at: new Date().toISOString(),
            })
            .eq('id', timesheetId)
            // Withdrawn or decided by someone else meanwhile: nothing matches
            .in('status', approve ? ['pending'] : ['pending', 'approved'])
            .select(SELECT)
            .maybeSingle(),
        approve ? 'approve the timesheet' : 'send the timesheet back',
    )
    if (!row) {
        throw new ConflictError(
            'That timesheet was withdrawn or decided by someone else meanwhile. Reload the list.',
            'TIMESHEET_CHANGED',
        )
    }
    await recordAudit(user, approve ? 'timesheet.approved' : 'timesheet.returned', 'user', before.personId, {
        person: before.personName,
        week: before.weekStart,
        minutes: before.scopedMinutes + before.otherMinutes,
        ...(note && { note }),
    })
    return { ...before, ...mapTimesheet(row) }
}
