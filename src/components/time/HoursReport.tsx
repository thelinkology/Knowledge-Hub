'use client'

import { useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import Card from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import StatTile from '@/components/shared/StatTile'
import EntriesTable from './EntriesTable'
import ExportHours from './ExportHours'
import { HoursBars, HoursLegend, HoursOverTime } from './HoursCharts'
import navigationIcon, { CheckIcon, DurationIcon, PeopleIcon } from '@/configs/icons.config'
import { getClientPath } from '@/configs/app.config'
import { useSWRClients, useSWRPeople } from '@/services/clients'
import { useSWRTimeReport } from '@/services/time'
import useSession from '@/utils/hooks/useSession'
import useUrlChoice, { writeSearchParams } from '@/utils/hooks/useUrlChoice'
import {
    hoursBins,
    hoursLabel,
    periodRange,
    REPORT_PERIODS,
    reportPeriodLabel,
    type DayRange,
    type ReportPeriod,
} from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import classNames from '@/utils/classNames'
import type { Option } from '@/@types/common'
import type { TimeReportQuery } from '@/@types/time/TimeEntry'

const PERIOD_OPTIONS = REPORT_PERIODS.map((value) => ({ value, label: reportPeriodLabel[value] }))
const DEFAULT_PERIOD: ReportPeriod = 'this-month'

const isDay = (value: string | null): value is string =>
    !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value)

interface HoursReportProps {
    today: string
    /** One client's dashboard (their page); without it, every client's with a client filter */
    clientId?: string
    /** Between the tiles and the charts (the buckets), told which client is chosen */
    children?: (clientId: string | undefined) => ReactNode
}

/**
 * The hours dashboard: a period, a client and a person (in the address, so a view can be shared), the totals, hours
 * over time, by client, task and person, every entry, and the same as Excel or CSV.
 */
export default function HoursReport({ today, clientId: fixedClientId, children }: HoursReportProps) {
    const { can } = useSession()
    const searchParams = useSearchParams()
    const [period, setPeriod] = useUrlChoice<ReportPeriod>('period', REPORT_PERIODS, DEFAULT_PERIOD)
    const [client, setClient] = useUrlChoice<string>('client', null, '')
    const [person, setPerson] = useUrlChoice<string>('person', null, '')
    const clients = useSWRClients()
    const people = useSWRPeople(can('clients.manage'))

    const clientId = fixedClientId ?? (isId(client) ? client : undefined)
    const personId = isId(person) ? person : undefined
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    const range = useMemo<DayRange>(
        () =>
            period === 'custom'
                ? { from: isDay(from) ? from : undefined, to: isDay(to) ? to : undefined }
                : periodRange(period, today),
        [period, from, to, today],
    )
    const query = useMemo<TimeReportQuery>(
        () => ({ ...range, ...(clientId && { clientId }), ...(personId && { personId }) }),
        [range, clientId, personId],
    )
    const report = useSWRTimeReport(query)
    const data = report.data

    const bins = useMemo(() => (data ? hoursBins(data.byDay, range) : []), [data, range])
    const clientOptions: Option[] = [
        { value: '', label: 'All clients' },
        ...(clients.data ?? []).map((c) => ({ value: c.id, label: c.name })),
    ]
    const personOptions: Option[] = [
        { value: '', label: 'Everyone' },
        ...(people.data ?? []).map((p) => ({ value: p.id, label: p.name })),
    ]

    const choosePeriod = (next: ReportPeriod) => {
        // Custom dates start from the period that was showing
        if (next === 'custom') writeSearchParams({ period: next, from: range.from ?? '', to: range.to ?? '' })
        else {
            writeSearchParams({ from: null, to: null })
            setPeriod(next)
        }
    }

    const total = data ? data.scopedMinutes + data.otherMinutes : 0
    const share = (minutes: number) => (total ? `${Math.round((minutes / total) * 100)}% of the total` : undefined)

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="flex flex-1 flex-wrap items-center gap-3">
                    <div className="w-full sm:w-44">
                        <Select
                            size="sm"
                            aria-label="Period"
                            isSearchable={false}
                            options={PERIOD_OPTIONS}
                            value={PERIOD_OPTIONS.find((o) => o.value === period)}
                            onChange={(option) => option && choosePeriod(option.value)}
                        />
                    </div>
                    {period === 'custom' &&
                        (['from', 'to'] as const).map((end) => (
                            <div key={end} className="w-full sm:w-48">
                                <Input
                                    size="sm"
                                    type="date"
                                    aria-label={end === 'from' ? 'From' : 'To'}
                                    prefix={
                                        <span className="text-xs text-gray-500">{end === 'from' ? 'From' : 'To'}</span>
                                    }
                                    value={range[end] ?? ''}
                                    min={end === 'to' ? range.from : undefined}
                                    max={end === 'from' ? range.to : undefined}
                                    onChange={(e) => writeSearchParams({ [end]: e.target.value || null })}
                                />
                            </div>
                        ))}
                    {!fixedClientId && (
                        <div className="w-full sm:w-56">
                            <Select
                                size="sm"
                                aria-label="Client"
                                isLoading={clients.isLoading && !clients.data}
                                options={clientOptions}
                                value={clientOptions.find((o) => o.value === (clientId ?? '')) ?? clientOptions[0]}
                                onChange={(option) => setClient(option?.value ?? '')}
                            />
                        </div>
                    )}
                    <div className="w-full sm:w-48">
                        <Select
                            size="sm"
                            aria-label="Person"
                            isLoading={people.isLoading && !people.data}
                            options={personOptions}
                            value={personOptions.find((o) => o.value === (personId ?? '')) ?? personOptions[0]}
                            onChange={(option) => setPerson(option?.value ?? '')}
                        />
                    </div>
                </div>
                <ExportHours query={query} disabled={!data?.entries} />
            </div>

            {report.error && !data ? (
                <ErrorState
                    title="Couldn’t load the hours"
                    message={`${tryGetErrorMessage(report.error)} Check your connection and try again.`}
                    onRetry={() => void report.mutate()}
                />
            ) : !data ? (
                <Loading loading message="Adding up the hours…" />
            ) : (
                <div
                    className={classNames('flex flex-col gap-6 transition-opacity', report.isLoading && 'opacity-60')}
                    aria-busy={report.isLoading}
                >
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <StatTile
                            label="Total hours"
                            value={hoursLabel(total)}
                            hint={`${data.entries.toLocaleString()} ${data.entries === 1 ? 'entry' : 'entries'}`}
                            icon={navigationIcon.time}
                            tone="blue"
                        />
                        <StatTile
                            label="Scoped"
                            value={hoursLabel(data.scopedMinutes)}
                            hint={share(data.scopedMinutes)}
                            icon={<CheckIcon />}
                            tone="green"
                        />
                        <StatTile
                            label="Not scoped"
                            value={hoursLabel(data.otherMinutes)}
                            hint={share(data.otherMinutes)}
                            icon={<DurationIcon />}
                            tone="amber"
                        />
                        <StatTile
                            label="People"
                            value={data.byPerson.length.toLocaleString()}
                            hint={`on ${data.byTask.length} ${data.byTask.length === 1 ? 'task' : 'tasks'}`}
                            icon={<PeopleIcon />}
                            tone="violet"
                        />
                    </div>

                    {children?.(clientId)}

                    {data.entries === 0 ? (
                        <Card>
                            <EmptyState
                                icon={navigationIcon.time}
                                title="No hours in this period"
                                description="Pick another period or clear the filters. Hours appear here as the team logs them."
                            />
                        </Card>
                    ) : (
                        <>
                            <Card header={{ content: 'Hours over time' }}>
                                <HoursOverTime bins={bins} />
                            </Card>
                            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
                                <div className="flex flex-col gap-6">
                                    {!clientId && (
                                        <Card header={{ content: 'By client', extra: <HoursLegend /> }}>
                                            <HoursBars
                                                what="clients"
                                                rows={data.byClient.map((c) => ({
                                                    ...c,
                                                    key: c.id,
                                                    href: getClientPath(c.id, 'time'),
                                                }))}
                                            />
                                        </Card>
                                    )}
                                    <Card header={{ content: 'By person', extra: <HoursLegend /> }}>
                                        <HoursBars
                                            what="people"
                                            rows={data.byPerson.map((p) => ({ ...p, key: p.id ?? `gone-${p.name}` }))}
                                        />
                                    </Card>
                                </div>
                                <Card header={{ content: 'By task', extra: <HoursLegend /> }}>
                                    <HoursBars
                                        what="tasks"
                                        rows={data.byTask.map((t) => ({
                                            key: t.id,
                                            name: t.title,
                                            detail: clientId ? t.code : `${t.code} · ${t.clientName}`,
                                            scoped: t.scoped,
                                            other: t.other,
                                        }))}
                                    />
                                </Card>
                            </div>
                            {/* Other filters start at the first page */}
                            <EntriesTable key={JSON.stringify(query)} query={query} hideClient={!!clientId} />
                        </>
                    )}
                </div>
            )}
        </div>
    )
}
