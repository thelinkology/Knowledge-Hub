import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrap } from '@/server/data/supabase/errors'
import { readAll } from '@/server/data/supabase/readAll'
import { getClientHours } from './hours'
import { ENTRY_SELECT, mapEntry, type EntryRow } from './mappers'
import { taskCode } from '@/utils/taskBoard'
import { toCsv, toXlsx } from '@/utils/spreadsheet'
import { entriesSheet, timeExportName, timeSheets } from '@/utils/timeExport'
import { TIME_ENTRIES_PAGE_SIZE } from '@/constants/app.constant'
import type { Collection } from '@/@types/common'
import type { TaskStatus } from '@/@types/tasks/ClientTask'
import type {
    TimeEntriesQuery,
    TimeEntry,
    TimeExportQuery,
    TimeReport,
    TimeReportQuery,
    TimeSplit,
} from '@/@types/time/TimeEntry'

/*
 * The team's hours for a period, a client and a person: the dashboard's figures (summed in SQL by time_report), the
 * entries behind them, and both as a file. Callers have checked `clients.read`: the team sees everyone's hours, like
 * the Workload page.
 */

/** time_report's answer (jsonb) */
type ReportRow = Omit<TimeReport, 'byTask'> & {
    byTask: (TimeSplit & {
        id: string
        number: number
        title: string
        status: TaskStatus
        clientId: string
        clientName: string
    })[]
}

export async function getTimeReport(query: TimeReportQuery): Promise<TimeReport> {
    const data = unwrap(
        await supabaseAdmin().rpc('time_report', {
            // null, not undefined: an undefined argument is left out of the call and the function isn't found
            p_from: (query.from ?? null) as string,
            p_to: (query.to ?? null) as string,
            p_client_id: (query.clientId ?? null) as string,
            p_user_id: (query.personId ?? null) as string,
        }),
        'load the hours report',
    ) as unknown as ReportRow
    return { ...data, byTask: data.byTask.map(({ number, ...task }) => ({ ...task, code: taskCode(number) })) }
}

/** The entries a report covers, the latest first */
const entriesOf = ({ from, to, clientId, personId }: TimeReportQuery, count?: 'exact') => {
    let query = supabaseAdmin().from('time_entries').select(ENTRY_SELECT, { count })
    if (from) query = query.gte('spent_on', from)
    if (to) query = query.lte('spent_on', to)
    if (clientId) query = query.eq('client_id', clientId)
    if (personId) query = query.eq('user_id', personId)
    return query.order('spent_on', { ascending: false }).order('created_at', { ascending: false }).order('id')
}

export async function getTimeEntries({ page, ...filters }: TimeEntriesQuery): Promise<Collection<TimeEntry>> {
    const first = (page - 1) * TIME_ENTRIES_PAGE_SIZE
    const result = await entriesOf(filters, 'exact').range(first, first + TIME_ENTRIES_PAGE_SIZE - 1)
    // A page past the end (entries were removed meanwhile) is empty, not an error
    if (result.error?.code === 'PGRST103') return { records: [], total: first }
    const rows = unwrap(result, 'load the time entries')
    return { records: rows.map((row) => mapEntry(row as unknown as EntryRow)), total: result.count ?? rows.length }
}

const MIME = {
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv; charset=utf-8',
} as const

/** The report as a file: every entry (csv), or a workbook with the summaries too (xlsx) */
export async function exportTime({ format, ...query }: TimeExportQuery) {
    const [rows, hours] = await Promise.all([
        readAll((from, to) => entriesOf(query).range(from, to), 'load the time entries'),
        getClientHours(query.clientId),
    ])
    const entries = rows.map((row) => mapEntry(row as unknown as EntryRow))
    const name = timeExportName(query, query.clientId ? (hours[0]?.clientName ?? null) : null, format)
    if (format === 'csv') return { name, type: MIME.csv, body: toCsv(entriesSheet(entries)) }
    const report = await getTimeReport(query)
    // The clients with hours in the period, or the one asked for
    const reported = new Set(query.clientId ? [query.clientId] : report.byClient.map((c) => c.id))
    return {
        name,
        type: MIME.xlsx,
        body: toXlsx(
            timeSheets(
                report,
                hours.filter((h) => reported.has(h.clientId)),
                entries,
            ),
        ),
    }
}
