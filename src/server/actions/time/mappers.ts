import 'server-only'
import { taskCode } from '@/utils/taskBoard'
import type { TimeEntry, TimesheetStatus, TimeTask } from '@/@types/time/TimeEntry'

export const ENTRY_SELECT =
    'id, client_id, user_id, person_name, spent_on, minutes, note, scoped, updated_at, client:clients(name), task:client_tasks!time_entries_task_fkey(id, number, title), person:profiles!time_entries_user_id_fkey(display_name), timesheet:timesheets!time_entries_timesheet_id_fkey(status)'

export interface EntryRow {
    id: string
    client_id: string
    user_id: string | null
    person_name: string
    spent_on: string
    minutes: number
    note: string
    scoped: boolean
    updated_at: string
    client: { name: string } | null
    task: { id: string; number: number; title: string }
    person: { display_name: string } | null
    timesheet: { status: TimesheetStatus } | null
}

export const mapTimeTask = (row: {
    id: string
    number: number
    title: string
    client_id: string
    client_name?: string
}): TimeTask => ({
    id: row.id,
    code: taskCode(row.number),
    title: row.title,
    clientId: row.client_id,
    clientName: row.client_name ?? '',
})

export const mapEntry = (row: EntryRow): TimeEntry => ({
    id: row.id,
    task: mapTimeTask({ ...row.task, client_id: row.client_id, client_name: row.client?.name }),
    personId: row.user_id,
    // Their name now; once the account is gone, the name they logged it under
    personName: row.person?.display_name ?? row.person_name,
    spentOn: row.spent_on,
    minutes: row.minutes,
    note: row.note,
    scoped: row.scoped,
    approval: row.timesheet?.status ?? null,
    updatedAt: new Date(row.updated_at),
})
