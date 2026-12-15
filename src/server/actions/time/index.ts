import 'server-only'
import dayjs from 'dayjs'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { readAll } from '@/server/data/supabase/readAll'
import { recordAudit } from '@/server/actions/audit'
import { getTimesheet } from './timesheets'
import { ENTRY_SELECT, mapEntry, mapTimeTask, type EntryRow } from './mappers'
import { ConflictError, ForbiddenError, NotFoundError } from '@/@types/errors'
import { addDays } from '@/utils/calendar'
import { mondayOf } from '@/utils/gantt'
import { taskCode } from '@/utils/taskBoard'
import { allInOrder } from '@/utils/promises'
import { isAdminRole } from '@/@types/auth/Roles'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    RunningTimer,
    SaveTimeEntryInput,
    StopTimerInput,
    TimeEntry,
    TimerInput,
    TimeTaskOption,
    TimeWeek,
} from '@/@types/time/TimeEntry'

/*
 * Logging time (migration 20261215000200): a person's own entries and timer. Callers have checked `time.track`.
 * People add, change and remove their own hours; an administrator may also correct someone else's (audited). The
 * database refuses hours on a subtask and more than 24 hours a day, and turns a timer into an entry in one step
 * (stop_time_timer). It also refuses any change to a week that is submitted or approved (timesheets.ts). Dates are the person's own (the browser sends them): the server doesn't know their time zone.
 */

/** Done tasks stay on the list this long after their last change, for hours logged late */
const DONE_TASK_DAYS = 60

/** Every client's main tasks, open or finished lately, by client and number */
export async function getTimeTasks(): Promise<TimeTaskOption[]> {
    const since = dayjs().subtract(DONE_TASK_DAYS, 'day').toISOString()
    const rows = await readAll(
        (from, to) =>
            supabaseAdmin()
                .from('client_tasks')
                .select('id, number, title, status, client_id, client:clients(name)')
                .is('parent_id', null)
                .or(`status.neq.done,updated_at.gte.${since}`)
                .order('number')
                .order('id')
                .range(from, to),
        'load the tasks',
    )
    return rows
        .map((row) => ({
            id: row.id,
            code: taskCode(row.number),
            title: row.title,
            status: row.status,
            clientId: row.client_id,
            clientName: (row.client as { name: string } | null)?.name ?? '',
        }))
        .sort((a, b) => a.clientName.localeCompare(b.clientName))
}

/** The person's own entries in the week (Monday to Sunday) that holds `day` */
export async function getTimeWeek(user: SessionUser, day: string): Promise<TimeWeek> {
    const start = mondayOf(day)
    const [entries, timesheet] = await allInOrder([
        supabaseAdmin()
            .from('time_entries')
            .select(ENTRY_SELECT)
            .eq('user_id', user.id)
            .gte('spent_on', start)
            .lte('spent_on', addDays(start, 6))
            .order('spent_on')
            .order('created_at')
            .order('id'),
        getTimesheet(user, start),
    ])
    return {
        start,
        entries: unwrap(entries, 'load your hours').map((row) => mapEntry(row as unknown as EntryRow)),
        timesheet,
    }
}

// ── Entries ───────────────────────────────────────────────────────────────────────────────────────

const entryNotFound = () =>
    new NotFoundError('That time entry doesn’t exist any more. Reload the page.', 'TIME_ENTRY_NOT_FOUND')

async function loadEntry(entryId: string): Promise<TimeEntry> {
    const row = unwrapMaybe(
        await supabaseAdmin().from('time_entries').select(ENTRY_SELECT).eq('id', entryId).maybeSingle(),
        'load the time entry',
    )
    if (!row) throw entryNotFound()
    return mapEntry(row as unknown as EntryRow)
}

/** The entry, if this person may change it: their own, or any for an administrator */
async function loadEntryToChange(user: SessionUser, entryId: string): Promise<TimeEntry> {
    const entry = await loadEntry(entryId)
    if (entry.personId !== user.id && !isAdminRole(user.role)) {
        throw new ForbiddenError(
            'You can change your own hours only. Ask an administrator to correct these.',
            'NOT_YOUR_TIME',
        )
    }
    return entry
}

/** The client the task belongs to (hours are always filed under their task's client) */
async function clientOfTask(taskId: string): Promise<string> {
    const task = unwrapMaybe(
        await supabaseAdmin().from('client_tasks').select('client_id').eq('id', taskId).maybeSingle(),
        'find the task',
    )
    if (!task) throw new NotFoundError('That task doesn’t exist any more. Pick another one.', 'TASK_NOT_FOUND')
    return task.client_id
}

const toRow = async (input: SaveTimeEntryInput) => ({
    client_id: await clientOfTask(input.taskId),
    task_id: input.taskId,
    spent_on: input.spentOn,
    minutes: input.minutes,
    note: input.note,
    scoped: input.scoped,
})

export async function addTimeEntry(user: SessionUser, input: SaveTimeEntryInput): Promise<TimeEntry> {
    const row = unwrap(
        await supabaseAdmin()
            .from('time_entries')
            .insert({ ...(await toRow(input)), user_id: user.id, person_name: user.name })
            .select(ENTRY_SELECT)
            .single(),
        'save the hours',
    )
    return mapEntry(row as unknown as EntryRow)
}

/** What an entry says, for the audit of someone else's being corrected */
const auditDetails = (entry: TimeEntry) => ({
    task: `${entry.task.clientName} ${entry.task.code}`,
    date: entry.spentOn,
    minutes: entry.minutes,
    scoped: entry.scoped,
})

export async function updateTimeEntry(
    user: SessionUser,
    entryId: string,
    input: SaveTimeEntryInput,
): Promise<TimeEntry> {
    const before = await loadEntryToChange(user, entryId)
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('time_entries')
            .update(await toRow(input))
            .eq('id', entryId)
            .select(ENTRY_SELECT)
            .maybeSingle(),
        'save the hours',
    )
    if (!row) throw entryNotFound()
    const after = mapEntry(row as unknown as EntryRow)
    if (before.personId !== user.id) {
        await recordAudit(user, 'time_entry.corrected', 'client', after.task.clientId, {
            person: before.personName,
            before: auditDetails(before),
            after: auditDetails(after),
        })
    }
    return after
}

export async function deleteTimeEntry(user: SessionUser, entryId: string) {
    const entry = await loadEntryToChange(user, entryId)
    check(await supabaseAdmin().from('time_entries').delete().eq('id', entryId), 'delete the hours')
    if (entry.personId !== user.id) {
        await recordAudit(user, 'time_entry.deleted', 'client', entry.task.clientId, {
            person: entry.personName,
            ...auditDetails(entry),
        })
    }
}

// ── The timer ─────────────────────────────────────────────────────────────────────────────────────

const TIMER_SELECT = 'note, scoped, started_at, task:client_tasks(id, number, title, client_id, client:clients(name))'

interface TimerRow {
    note: string
    scoped: boolean
    started_at: string
    task: { id: string; number: number; title: string; client_id: string; client: { name: string } | null }
}

const mapTimer = (row: TimerRow): RunningTimer => ({
    task: mapTimeTask({ ...row.task, client_name: row.task.client?.name }),
    note: row.note,
    scoped: row.scoped,
    startedAt: new Date(row.started_at),
})

/** The person's running timer, or null */
export async function getTimer(user: SessionUser): Promise<RunningTimer | null> {
    const row = unwrapMaybe(
        await supabaseAdmin().from('time_timers').select(TIMER_SELECT).eq('user_id', user.id).maybeSingle(),
        'load your timer',
    )
    return row && mapTimer(row as unknown as TimerRow)
}

export async function startTimer(user: SessionUser, input: TimerInput): Promise<RunningTimer> {
    await clientOfTask(input.taskId)
    const { data, error } = await supabaseAdmin()
        .from('time_timers')
        .insert({ user_id: user.id, task_id: input.taskId, note: input.note, scoped: input.scoped })
        .select(TIMER_SELECT)
        .single()
    if (error?.code === '23505') {
        throw new ConflictError('Your timer is already running, maybe in another tab. Stop it first.', 'TIMER_RUNNING')
    }
    if (error) throw toAppError(error, 'start the timer')
    return mapTimer(data as unknown as TimerRow)
}

/** Changes what the running timer is for; it keeps counting */
export async function updateTimer(user: SessionUser, input: TimerInput): Promise<RunningTimer> {
    await clientOfTask(input.taskId)
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('time_timers')
            .update({ task_id: input.taskId, note: input.note, scoped: input.scoped })
            .eq('user_id', user.id)
            .select(TIMER_SELECT)
            .maybeSingle(),
        'change the timer',
    )
    if (!row) throw toAppError(new Error('TIMER_NOT_RUNNING'), 'change the timer')
    return mapTimer(row as unknown as TimerRow)
}

/** Stops the timer and logs its time on the person's own date */
export async function stopTimer(user: SessionUser, { spentOn }: StopTimerInput): Promise<TimeEntry> {
    const { data, error } = await supabaseAdmin().rpc('stop_time_timer', {
        p_user_id: user.id,
        p_person_name: user.name,
        p_spent_on: spentOn,
    })
    if (error) throw toAppError(error, 'stop the timer')
    return loadEntry(data as string)
}

/** Stops the timer without logging anything */
export async function discardTimer(user: SessionUser) {
    check(await supabaseAdmin().from('time_timers').delete().eq('user_id', user.id), 'discard the timer')
}
