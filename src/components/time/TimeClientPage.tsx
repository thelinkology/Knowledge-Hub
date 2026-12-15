'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Tabs from '@/components/ui/Tabs'
import PageHeader from '@/components/shared/PageHeader'
import AllBucketsCard from './AllBucketsCard'
import ApprovalsView from './ApprovalsView'
import HoursReport from './HoursReport'
import TimesheetView from './TimesheetView'
import TrackerView from './TrackerView'
import { Elapsed } from './TimerBar'
import { ActivityIcon, ApproveIcon, CalendarIcon, TimerIcon } from '@/configs/icons.config'
import { homePath } from '@/configs/app.config'
import { useSWRTimer, useSWRTimesheets } from '@/services/time'
import { mondayOf } from '@/utils/gantt'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import { useMutedCanvas } from '@/utils/hooks/usePageCanvas'
import useSession from '@/utils/hooks/useSession'
import useToday from '@/utils/hooks/useToday'
import useUrlChoice, { writeSearchParams } from '@/utils/hooks/useUrlChoice'
import type { TimeTask } from '@/@types/time/TimeEntry'

const VIEWS = ['timesheet', 'tracker', 'reports', 'approvals'] as const
type View = (typeof VIEWS)[number]

interface TimeClientPageProps {
    /** The server's date, for the first render (useToday) */
    serverToday: string
}

/**
 * Time tracking (Workspace › Time tracking): your week as a timesheet, the timer with your entries one by one, and
 * the team's hours as a report; approvers also get the timesheets to approve. The view and the week are in the address.
 */
export default function TimeClientPage({ serverToday }: TimeClientPageProps) {
    useMutedCanvas()
    usePageBreadcrumbs([{ label: 'Home', href: homePath }, { label: 'Time tracking' }])
    const today = useToday(serverToday)
    const { can } = useSession()
    const canApprove = can('time.approve')
    const [asked, setView] = useUrlChoice<View>('view', VIEWS, 'timesheet')
    const view = asked === 'approvals' && !canApprove ? 'timesheet' : asked
    const waiting = useSWRTimesheets(canApprove ? 'pending' : null).data?.total
    const searchParams = useSearchParams()
    const timer = useSWRTimer()
    /** Tasks added to a week's timesheet that have no hours yet, by week */
    const [extra, setExtra] = useState<Record<string, TimeTask[]>>({})

    const week = searchParams.get('week')
    const thisWeek = mondayOf(today)
    const start =
        week && /^\d{4}-\d{2}-\d{2}$/.test(week) && !Number.isNaN(Date.parse(week)) ? mondayOf(week) : thisWeek
    const setWeek = (next: string) => writeSearchParams({ week: next }, { week: thisWeek })

    return (
        <>
            <PageHeader
                eyebrow="Workspace"
                title="Time tracking"
                description="Log your hours on clients’ tasks, and see where the team’s time and each client’s hours bucket go."
            />
            <div className="mb-6">
                <Tabs value={view} onChange={(value) => setView(value as View)}>
                    <Tabs.TabList aria-label="Time tracking views">
                        <Tabs.TabNav value="timesheet" icon={<CalendarIcon />} className="whitespace-nowrap">
                            Timesheet
                        </Tabs.TabNav>
                        <Tabs.TabNav value="tracker" icon={<TimerIcon />} className="whitespace-nowrap">
                            Time tracker
                            {timer.data && view !== 'tracker' && (
                                <span className="ml-2 rounded-full bg-error-subtle px-2 py-0.5 text-xs font-semibold text-error tabular-nums">
                                    <span className="sr-only">Timer running: </span>
                                    <Elapsed since={timer.data.startedAt} />
                                </span>
                            )}
                        </Tabs.TabNav>
                        <Tabs.TabNav value="reports" icon={<ActivityIcon />} className="whitespace-nowrap">
                            Reports
                        </Tabs.TabNav>
                        {canApprove && (
                            <Tabs.TabNav value="approvals" icon={<ApproveIcon />} className="whitespace-nowrap">
                                Approvals
                                {!!waiting && (
                                    <span className="ml-2 rounded-full bg-gold-subtle px-2 py-0.5 text-xs font-semibold text-gold tabular-nums">
                                        {waiting}
                                        <span className="sr-only"> waiting</span>
                                    </span>
                                )}
                            </Tabs.TabNav>
                        )}
                    </Tabs.TabList>
                </Tabs>
            </div>
            <div role="tabpanel">
                {view === 'timesheet' && (
                    <TimesheetView
                        start={start}
                        today={today}
                        onWeekChange={setWeek}
                        extra={extra[start] ?? []}
                        onExtraChange={(change) =>
                            setExtra((weeks) => ({ ...weeks, [start]: change(weeks[start] ?? []) }))
                        }
                        onShowEntries={() => setView('tracker')}
                    />
                )}
                {view === 'tracker' && <TrackerView start={start} today={today} onWeekChange={setWeek} />}
                {view === 'approvals' && <ApprovalsView />}
                {view === 'reports' && (
                    <HoursReport today={today}>{(clientId) => <AllBucketsCard clientId={clientId} />}</HoursReport>
                )}
            </div>
        </>
    )
}
