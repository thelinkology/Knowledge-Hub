'use client'

import { SWRConfig } from 'swr'
import { getTimeWeekUrl, timerUrl, timeTasksUrl } from '@/services/time'
import type { RunningTimer, TimeTaskOption, TimeWeek } from '@/@types/time/TimeEntry'
import type { ProviderProps } from '@/@types/common'

interface TimeSWRProviderProps extends ProviderProps {
    /** Server-rendered first load: the week asked for, the tasks to pick from and the running timer */
    week: TimeWeek
    tasks: TimeTaskOption[]
    timer: RunningTimer | null
}

/** The Time tracking page's views read their own SWR hooks: the server's first load is their fallback */
export default function TimeSWRProvider({ week, tasks, timer, children }: TimeSWRProviderProps) {
    return (
        <SWRConfig
            value={{ fallback: { [getTimeWeekUrl(week.start)]: week, [timeTasksUrl]: tasks, [timerUrl]: timer } }}
        >
            {children}
        </SWRConfig>
    )
}
