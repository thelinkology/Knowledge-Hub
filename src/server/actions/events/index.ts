import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { recordActivity } from '@/server/actions/activity'
import { recordAudit } from '@/server/actions/audit'
import { findClient } from '@/server/actions/clients'
import { NotFoundError } from '@/@types/errors'
import { taskCode } from '@/utils/taskBoard'
import { issueCode, isIssueOpen } from '@/utils/issues'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    CalendarDueItem,
    ClientCalendar,
    ClientEvent,
    EventKind,
    EventRepeat,
    SaveEventInput,
} from '@/@types/calendar/ClientEvent'
import type { IssueStatus } from '@/@types/issues/ClientIssue'

/*
 * The client calendar (migration 20261211000200): the team's events, plus the due dates of the client's
 * tasks and issues (read-only there). Callers have checked `clients.read` (reads) or `clients.manage` (writes).
 */

const SELECT =
    'id, title, notes, kind, starts_on, ends_on, start_time, end_time, location, repeat, repeat_until, updated_at, creator:profiles!client_events_created_by_fkey(display_name)'

interface EventRow {
    id: string
    title: string
    notes: string
    kind: EventKind
    starts_on: string
    ends_on: string
    start_time: string | null
    end_time: string | null
    location: string
    repeat: EventRepeat
    repeat_until: string | null
    updated_at: string
    creator: { display_name: string } | null
}

/** Postgres gives "10:00:00"; the calendar works in "10:00" */
const hhmm = (time: string | null) => (time ? time.slice(0, 5) : null)

const mapEvent = (row: EventRow): ClientEvent => ({
    id: row.id,
    title: row.title,
    notes: row.notes,
    kind: row.kind,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    startTime: hhmm(row.start_time),
    endTime: hhmm(row.end_time),
    location: row.location,
    repeat: row.repeat,
    repeatUntil: row.repeat_until,
    createdByName: row.creator?.display_name ?? null,
    updatedAt: new Date(row.updated_at),
})

async function assertClient(clientId: string) {
    if (!(await findClient(clientId))) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
}

async function loadEvent(clientId: string, eventId: string): Promise<ClientEvent> {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_events')
            .select(SELECT)
            .eq('id', eventId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'load the event',
    )
    if (!row) throw new NotFoundError('That event doesn’t exist any more. Reload the calendar.', 'EVENT_NOT_FOUND')
    return mapEvent(row as unknown as EventRow)
}

/** The client's events and the due dates of its tasks and issues */
export async function getClientCalendar(clientId: string): Promise<ClientCalendar> {
    await assertClient(clientId)
    const db = supabaseAdmin()
    const [events, tasks, issues] = await Promise.all([
        db.from('client_events').select(SELECT).eq('client_id', clientId).order('starts_on').limit(2000),
        db
            .from('client_tasks')
            .select('id, number, parent_number, title, status, due_on')
            .eq('client_id', clientId)
            .not('due_on', 'is', null)
            .limit(2000),
        db
            .from('client_issues')
            .select('id, number, title, status, due_on')
            .eq('client_id', clientId)
            .not('due_on', 'is', null)
            .limit(2000),
    ])
    const due: CalendarDueItem[] = [
        ...unwrap(tasks, 'load the task due dates').map((t) => ({
            kind: 'task' as const,
            id: t.id,
            code: taskCode(t.number, t.parent_number),
            title: t.title,
            dueOn: t.due_on as string,
            done: t.status === 'done',
        })),
        ...unwrap(issues, 'load the issue due dates').map((i) => ({
            kind: 'issue' as const,
            id: i.id,
            code: issueCode(i.number),
            title: i.title,
            dueOn: i.due_on as string,
            done: !isIssueOpen(i.status as IssueStatus),
        })),
    ]
    return { events: unwrap(events, 'load the calendar').map((row) => mapEvent(row as unknown as EventRow)), due }
}

const toRow = (input: SaveEventInput) => ({
    title: input.title,
    notes: input.notes,
    kind: input.kind,
    starts_on: input.startsOn,
    ends_on: input.allDay ? input.endsOn : input.startsOn,
    start_time: input.allDay ? null : input.startTime,
    end_time: input.allDay ? null : input.endTime,
    location: input.location,
    repeat: input.repeat,
    repeat_until: input.repeat === 'none' ? null : input.repeatUntil,
})

export async function createClientEvent(user: SessionUser, clientId: string, input: SaveEventInput) {
    await assertClient(clientId)
    const row = unwrap(
        await supabaseAdmin()
            .from('client_events')
            .insert({ ...toRow(input), client_id: clientId, created_by: user.id, updated_by: user.id })
            .select('id')
            .single(),
        'add the event',
    )
    const event = await loadEvent(clientId, row.id)
    await recordActivity(user, {
        clientId,
        area: 'event',
        action: 'added',
        subjectId: event.id,
        subjectLabel: event.title,
        details: { title: event.title, to: event.startsOn },
    })
    return event
}

export async function updateClientEvent(user: SessionUser, clientId: string, eventId: string, input: SaveEventInput) {
    await loadEvent(clientId, eventId)
    check(
        await supabaseAdmin()
            .from('client_events')
            .update({ ...toRow(input), updated_by: user.id })
            .eq('id', eventId)
            .eq('client_id', clientId),
        'save the event',
    )
    const event = await loadEvent(clientId, eventId)
    await recordActivity(user, {
        clientId,
        area: 'event',
        action: 'changed',
        subjectId: event.id,
        subjectLabel: event.title,
        details: { title: event.title, to: event.startsOn },
    })
    return event
}

export async function deleteClientEvent(user: SessionUser, clientId: string, eventId: string) {
    const event = await loadEvent(clientId, eventId)
    check(await supabaseAdmin().from('client_events').delete().eq('id', eventId), 'delete the event')
    await recordAudit(user, 'client_event.deleted', 'client', clientId, { event: event.id, title: event.title })
    await recordActivity(user, {
        clientId,
        area: 'event',
        action: 'deleted',
        subjectId: event.id,
        subjectLabel: event.title,
        details: { title: event.title },
    })
}
