'use client'

import { useCallback, useMemo } from 'react'
import { useSWRConfig } from 'swr'
import useSession from '@/utils/hooks/useSession'
import { apiDeleteTimeEntry, apiSaveTimeEntry, isTimeKey, isTimeWeekKey } from '@/services/time'
import { placeEntry } from '@/utils/timeTracking'
import type { SaveTimeEntryInput, TimeEntry, TimeWeek } from '@/@types/time/TimeEntry'

/**
 * Saving and deleting time entries: the person's own weeks on screen change at once from the server's answer, and
 * everything that adds hours up (reports, entries, buckets) loads again. The calls throw; callers tell the person.
 */
export default function useTimeChanges() {
    const { mutate } = useSWRConfig()
    const { user } = useSession()

    const refreshTotals = useCallback(() => void mutate((key) => isTimeKey(key) && !isTimeWeekKey(key)), [mutate])

    /** An entry was added or changed (also by stopping the timer) */
    const placed = useCallback(
        (entry: TimeEntry) => {
            if (entry.personId === user?.id) {
                void mutate(isTimeWeekKey, (week?: TimeWeek) => week && placeEntry(week, entry), { revalidate: false })
            }
            refreshTotals()
        },
        [mutate, refreshTotals, user?.id],
    )

    const save = useCallback(
        async (entryId: string | null, input: SaveTimeEntryInput) => {
            const entry = await apiSaveTimeEntry(entryId, input)
            placed(entry)
            return entry
        },
        [placed],
    )

    const remove = useCallback(
        async (entryId: string) => {
            await apiDeleteTimeEntry(entryId)
            void mutate(
                isTimeWeekKey,
                (week?: TimeWeek) => week && { ...week, entries: week.entries.filter((e) => e.id !== entryId) },
                { revalidate: false },
            )
            refreshTotals()
        },
        [mutate, refreshTotals],
    )

    return useMemo(() => ({ save, remove, placed }), [save, remove, placed])
}
