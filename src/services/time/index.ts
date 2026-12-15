import useSWR, { type SWRConfiguration } from 'swr'
import api from '@/services/api'
import useServerFirstLoad from '@/utils/hooks/useServerFirstLoad'
import { tryParseDate } from '@/utils/parse'
import type { Collection } from '@/@types/common'
import type {
    ClientHours,
    ClientHoursDetail,
    DecideTimesheetInput,
    RunningTimer,
    SaveHourBucketInput,
    SaveTimeEntryInput,
    TeamTimesheet,
    TimeEntry,
    TimeExportFormat,
    TimeReport,
    TimeReportQuery,
    TimerInput,
    Timesheet,
    TimesheetDetail,
    TimesheetStatus,
    TimeTaskOption,
    TimeWeek,
} from '@/@types/time/TimeEntry'

const ensureEntry = (e: TimeEntry): TimeEntry => ({ ...e, updatedAt: tryParseDate(e.updatedAt) as Date })
const ensureTimesheet = <T extends Timesheet>(t: T): T => ({
    ...t,
    submittedAt: tryParseDate(t.submittedAt) as Date,
    decidedAt: tryParseDate(t.decidedAt) ?? null,
})
const ensureWeek = (w: TimeWeek): TimeWeek => ({
    ...w,
    entries: w.entries.map(ensureEntry),
    timesheet: w.timesheet && ensureTimesheet(w.timesheet),
})
const ensureTimer = (t: RunningTimer | null): RunningTimer | null =>
    t && { ...t, startedAt: tryParseDate(t.startedAt) as Date }

// ── The person's own hours ──

export const timeTasksUrl = '/time/tasks'
export const timerUrl = '/time/timer'
const entriesUrl = '/time/entries'
/** `start` is the week's Monday */
export const getTimeWeekUrl = (start: string) => `/time/week?start=${start}`

export const apiGetTimeWeek = async (start: string) =>
    ensureWeek(await api.fetchJson<TimeWeek>({ method: 'get', url: getTimeWeekUrl(start) }))

/** The signed-in person's week (the timesheet and the time tracker share it) */
export const useSWRTimeWeek = (start: string, config?: SWRConfiguration<TimeWeek>) =>
    useSWR(
        getTimeWeekUrl(start),
        () => apiGetTimeWeek(start),
        useServerFirstLoad(getTimeWeekUrl(start), { keepPreviousData: false, ...config }),
    )

/** The main tasks hours can be logged on */
export const useSWRTimeTasks = (config?: SWRConfiguration<TimeTaskOption[]>) =>
    useSWR(
        timeTasksUrl,
        () => api.fetchJson<TimeTaskOption[]>({ method: 'get', url: timeTasksUrl }),
        useServerFirstLoad(timeTasksUrl, config),
    )

/** The signed-in person's running timer (null = none) */
export const useSWRTimer = (config?: SWRConfiguration<RunningTimer | null>) =>
    useSWR(
        timerUrl,
        async () => ensureTimer(await api.fetchJson<RunningTimer | null>({ method: 'get', url: timerUrl })),
        useServerFirstLoad(timerUrl, config),
    )

export const apiSaveTimeEntry = async (entryId: string | null, input: SaveTimeEntryInput) =>
    ensureEntry(
        await api.fetchJson<TimeEntry>(
            entryId
                ? { method: 'put', url: `${entriesUrl}/${entryId}`, data: input }
                : { method: 'post', url: entriesUrl, data: input },
        ),
    )

export const apiDeleteTimeEntry = (entryId: string) =>
    api.fetchJson<void>({ method: 'delete', url: `${entriesUrl}/${entryId}` })

/** Starts the timer, or (running) changes what it is for */
export const apiSaveTimer = async (input: TimerInput, running: boolean) =>
    ensureTimer(
        await api.fetchJson<RunningTimer>({ method: running ? 'put' : 'post', url: timerUrl, data: input }),
    ) as RunningTimer

/** Stops the timer and logs it on `spentOn` (the person's own date) */
export const apiStopTimer = async (spentOn: string) =>
    ensureEntry(await api.fetchJson<TimeEntry>({ method: 'post', url: `${timerUrl}/stop`, data: { spentOn } }))

export const apiDiscardTimer = () => api.fetchJson<void>({ method: 'delete', url: timerUrl })

// ── Approvals ──

const timesheetsUrl = '/time/timesheets'

/** Submits the signed-in person's week (its Monday) for approval */
export const apiSubmitTimesheet = async (start: string) =>
    ensureTimesheet(await api.fetchJson<Timesheet>({ method: 'post', url: timesheetsUrl, data: { start } }))

export const apiWithdrawTimesheet = (start: string) =>
    api.fetchJson<void>({ method: 'delete', url: `${timesheetsUrl}?start=${start}` })

/** The team's submitted weeks with a status (null = don't load: the person isn't an approver) */
export const useSWRTimesheets = (status: TimesheetStatus | null, page = 1) =>
    useSWR(status && `${timesheetsUrl}?${queryString({ status, page })}`, async (url: string) => {
        const { records, total } = await api.fetchJson<Collection<TeamTimesheet>>({ method: 'get', url })
        return { records: records.map(ensureTimesheet), total }
    })

/** A submitted week and the hours in it */
export const useSWRTimesheet = (timesheetId: string) =>
    useSWR(`${timesheetsUrl}/${timesheetId}`, async (url: string) => {
        const { timesheet, entries } = await api.fetchJson<TimesheetDetail>({ method: 'get', url })
        return { timesheet: ensureTimesheet(timesheet), entries: entries.map(ensureEntry) }
    })

export const apiDecideTimesheet = async (timesheetId: string, input: DecideTimesheetInput) =>
    ensureTimesheet(
        await api.fetchJson<TeamTimesheet>({ method: 'put', url: `${timesheetsUrl}/${timesheetId}`, data: input }),
    )

// ── Reports ──

const queryString = (query: Record<string, string | number | undefined>) =>
    new URLSearchParams(
        Object.entries(query).flatMap(([key, value]) =>
            value === undefined || value === '' ? [] : [[key, `${value}`]],
        ),
    ).toString()

const reportUrl = (query: TimeReportQuery) => `/time/report?${queryString(query)}`
const entriesPageUrl = (query: TimeReportQuery, page: number) => `${entriesUrl}?${queryString({ ...query, page })}`
export const allHoursUrl = '/time/hours'
const clientHoursUrl = (clientId: string) => `/clients/${clientId}/hours`

/** The file itself: a plain link the browser downloads */
export const getTimeExportHref = (query: TimeReportQuery, format: TimeExportFormat) =>
    `/api/time/export?${queryString({ ...query, format })}`

/** The dashboard's figures; the last ones stay on screen while new filters load */
export const useSWRTimeReport = (query: TimeReportQuery) =>
    useSWR(reportUrl(query), (url: string) => api.fetchJson<TimeReport>({ method: 'get', url }), {
        keepPreviousData: true,
    })

export const useSWRTimeEntries = (query: TimeReportQuery, page: number) =>
    useSWR(
        entriesPageUrl(query, page),
        async (url: string) => {
            const { records, total } = await api.fetchJson<Collection<TimeEntry>>({ method: 'get', url })
            return { records: records.map(ensureEntry), total }
        },
        { keepPreviousData: true },
    )

/** Every client's hours bucket */
export const useSWRAllHours = () =>
    useSWR(allHoursUrl, () => api.fetchJson<ClientHours[]>({ method: 'get', url: allHoursUrl }))

/** One client's hours bucket and its lines */
export const useSWRClientHours = (clientId: string) =>
    useSWR(clientHoursUrl(clientId), () =>
        api.fetchJson<ClientHoursDetail>({ method: 'get', url: clientHoursUrl(clientId) }),
    )

/** The signed-in person's weeks */
export const isTimeWeekKey = (key: unknown) => typeof key === 'string' && key.startsWith('/time/week?')

/** Everything hours are shown in: refresh it all with `mutate(isTimeKey)` after a change */
export const isTimeKey = (key: unknown) =>
    typeof key === 'string' &&
    (/^\/time\/(week|report|entries|hours|timesheets)/.test(key) || /^\/clients\/[^/]+\/hours$/.test(key))

export const apiSaveHourBucket = (clientId: string, bucketId: string | null, input: SaveHourBucketInput) =>
    api.fetchJson<ClientHoursDetail>(
        bucketId
            ? { method: 'put', url: `${clientHoursUrl(clientId)}/buckets/${bucketId}`, data: input }
            : { method: 'post', url: `${clientHoursUrl(clientId)}/buckets`, data: input },
    )

export const apiDeleteHourBucket = (clientId: string, bucketId: string) =>
    api.fetchJson<ClientHoursDetail>({ method: 'delete', url: `${clientHoursUrl(clientId)}/buckets/${bucketId}` })
