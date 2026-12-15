import type { Metadata } from 'next'
import dayjs from 'dayjs'
import TimeSWRProvider from '@/components/time/TimeSWRProvider'
import TimeClientPage from '@/components/time/TimeClientPage'
import { getTimer, getTimeTasks, getTimeWeek } from '@/server/actions/time'
import { requirePagePermission } from '@/server/actions/auth'
import { TimeWeekQuerySchema } from '@/@types/time/TimeEntry'

export const metadata: Metadata = { title: 'Time tracking' }

interface TimePageProps {
    searchParams: Promise<{ week?: string | string[] }>
}

/** The signed-in person's timesheet and timer, and the team's hours (the team only) */
export default async function TimePage({ searchParams }: TimePageProps) {
    const user = await requirePagePermission('time.track')
    const serverToday = dayjs().format('YYYY-MM-DD')
    const asked = TimeWeekQuerySchema.safeParse({ start: (await searchParams).week })
    const [week, tasks, timer] = await Promise.all([
        getTimeWeek(user, asked.success ? asked.data.start : serverToday),
        getTimeTasks(),
        getTimer(user),
    ])
    return (
        <TimeSWRProvider week={week} tasks={tasks} timer={timer}>
            <TimeClientPage serverToday={serverToday} />
        </TimeSWRProvider>
    )
}
