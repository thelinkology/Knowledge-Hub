import useSWR from 'swr'
import useSWRInfinite from 'swr/infinite'
import api from '@/services/api'
import { tryParseDate } from '@/utils/parse'
import type { ActivityArea, ActivityEntry, ActivityPage } from '@/@types/activity/Activity'

export const ensureActivityEntry = (e: ActivityEntry): ActivityEntry => ({
    ...e,
    createdAt: tryParseDate(e.createdAt) as Date,
})

const activityUrl = (clientId: string, areas: ActivityArea[], mentioned: boolean, before: string | null) => {
    const params = new URLSearchParams()
    if (areas.length) params.set('areas', areas.join(','))
    if (mentioned) params.set('mentioned', 'true')
    if (before) params.set('before', before)
    return `/clients/${clientId}/activity?${params}`
}

/** The client's activity, newest first, loaded a page at a time ("Show older" asks for the next page) */
export const useSWRClientActivity = (clientId: string, areas: ActivityArea[], mentioned: boolean) =>
    useSWRInfinite(
        (index, previous: ActivityPage | null) => {
            if (previous && !previous.nextBefore) return null
            return activityUrl(clientId, areas, mentioned, index === 0 ? null : (previous?.nextBefore ?? null))
        },
        async (url: string) => {
            const page = await api.fetchJson<ActivityPage>({ method: 'get', url })
            return { ...page, entries: page.entries.map(ensureActivityEntry) }
        },
        { revalidateFirstPage: true },
    )

const myUpdatesUrl = '/me/activity'

/** Home's "Updates for you": the latest activity that concerns the signed-in person (page-local: the card reads it) */
export const useSWRMyUpdates = () =>
    useSWR(myUpdatesUrl, async () =>
        (await api.fetchJson<ActivityEntry[]>({ method: 'get', url: myUpdatesUrl })).map(ensureActivityEntry),
    )
