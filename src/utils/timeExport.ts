import { slugify } from '@/utils/slugs'
import { taskStatusLabel } from '@/@types/tasks/ClientTask'
import type { Sheet } from '@/utils/spreadsheet'
import {
    timesheetStatusLabel,
    type ClientHours,
    type TimeEntry,
    type TimeExportFormat,
    type TimeReport,
    type TimeReportQuery,
} from '@/@types/time/TimeEntry'

/*
 * The hours report as tables: every entry (the CSV, and the workbook's last sheet), and the workbook's summaries by
 * client (with what is left of each bucket), by task and by person.
 */

/** Four decimals, so a column of 1:50s still adds up to its total (Excel shows two) */
const exactHours = (minutes: number) => Math.round((minutes / 60) * 10_000) / 10_000

const scopedText = (scoped: boolean) => (scoped ? 'Yes' : 'No')

/** Every entry, one row each */
export const entriesSheet = (entries: readonly TimeEntry[]): Sheet => ({
    name: 'Entries',
    columns: [
        { header: 'Date', type: 'date', width: 12 },
        { header: 'Client', width: 26 },
        { header: 'Task', width: 9 },
        { header: 'Task name', width: 40 },
        { header: 'Person', width: 22 },
        { header: 'Description', width: 44 },
        { header: 'Scoped', width: 9 },
        { header: 'Approval', width: 18 },
        { header: 'Hours', type: 'hours', width: 10 },
    ],
    rows: entries.map((e) => [
        e.spentOn,
        e.task.clientName,
        e.task.code,
        e.task.title,
        e.personName,
        e.note,
        scopedText(e.scoped),
        e.approval ? timesheetStatusLabel[e.approval] : 'Not submitted',
        exactHours(e.minutes),
    ]),
})

/** The workbook: By client, By task, By person, Entries. `hours` = the buckets (all time) of the clients reported */
export function timeSheets(
    report: TimeReport,
    hours: readonly ClientHours[],
    entries: readonly TimeEntry[],
): [Sheet, Sheet, Sheet, Sheet] {
    const inPeriod = new Map(report.byClient.map((c) => [c.id, c]))
    return [
        {
            name: 'By client',
            columns: [
                { header: 'Client', width: 28 },
                { header: 'Scoped hours', type: 'hours', width: 14 },
                { header: 'Not scoped hours', type: 'hours', width: 17 },
                { header: 'Total hours', type: 'hours', width: 13 },
                { header: 'Bucket (all time)', type: 'hours', width: 18 },
                { header: 'Used (all time)', type: 'hours', width: 17 },
                { header: 'Remaining', type: 'hours', width: 12 },
                { header: 'Used %', type: 'percent', width: 9 },
            ],
            rows: hours.map((h) => {
                const { scoped, other } = inPeriod.get(h.clientId) ?? { scoped: 0, other: 0 }
                return [
                    h.clientName,
                    exactHours(scoped),
                    exactHours(other),
                    exactHours(scoped + other),
                    // No bucket: blank, not zero hours left
                    h.bucketMinutes ? exactHours(h.bucketMinutes) : null,
                    exactHours(h.scopedMinutes),
                    h.bucketMinutes ? exactHours(h.bucketMinutes - h.scopedMinutes) : null,
                    h.bucketMinutes ? h.scopedMinutes / h.bucketMinutes : null,
                ]
            }),
        },
        {
            name: 'By task',
            columns: [
                { header: 'Client', width: 28 },
                { header: 'Task', width: 9 },
                { header: 'Task name', width: 44 },
                { header: 'Status', width: 13 },
                { header: 'Scoped hours', type: 'hours', width: 14 },
                { header: 'Not scoped hours', type: 'hours', width: 17 },
                { header: 'Total hours', type: 'hours', width: 13 },
            ],
            rows: report.byTask.map((t) => [
                t.clientName,
                t.code,
                t.title,
                taskStatusLabel[t.status],
                exactHours(t.scoped),
                exactHours(t.other),
                exactHours(t.scoped + t.other),
            ]),
        },
        {
            name: 'By person',
            columns: [
                { header: 'Person', width: 28 },
                { header: 'Scoped hours', type: 'hours', width: 14 },
                { header: 'Not scoped hours', type: 'hours', width: 17 },
                { header: 'Total hours', type: 'hours', width: 13 },
            ],
            rows: report.byPerson.map((p) => [
                p.name,
                exactHours(p.scoped),
                exactHours(p.other),
                exactHours(p.scoped + p.other),
            ]),
        },
        entriesSheet(entries),
    ]
}

/** "hours-contoso-2026-12-01-to-2026-12-31.xlsx", "hours-all-clients-all-time.csv" */
export function timeExportName(
    { from, to }: Pick<TimeReportQuery, 'from' | 'to'>,
    clientName: string | null,
    format: TimeExportFormat,
): string {
    const who = clientName ? slugify(clientName) || 'client' : 'all-clients'
    const when = from && to ? `${from}-to-${to}` : from ? `from-${from}` : to ? `to-${to}` : 'all-time'
    return `hours-${who}-${when}.${format}`
}
