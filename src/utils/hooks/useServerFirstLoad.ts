'use client'

import { useEffect } from 'react'
import { useSWRConfig, type SWRConfiguration } from 'swr'

/**
 * Options for an SWR hook whose first load the page fetched on the server: `fallbackData`, or `fallback[key]` from
 * the SWRConfig of a page's *SWRProvider. While this browser has nothing cached for the key, the server's copy shows
 * at once and isn't fetched again; it is then cached, so focus, reconnect, `refresh()` and coming back to the key
 * revalidate as configured. A copy cached on an earlier visit wins and refreshes on mount as before (a page restored
 * from the router cache can carry an older server copy).
 */
export default function useServerFirstLoad<T>(
    key: string | null,
    config?: SWRConfiguration<T>,
): SWRConfiguration<T> | undefined {
    const { cache, fallback, mutate } = useSWRConfig()
    const serverCopy: T | undefined = config?.fallbackData ?? (key ? fallback?.[key] : undefined)
    const fresh = !!key && serverCopy !== undefined && cache.get(key)?.data === undefined
    useEffect(() => {
        if (fresh && cache.get(key)?.data === undefined) void mutate(key, serverCopy, { revalidate: false })
    }, [fresh, key, serverCopy, cache, mutate])
    return fresh ? { ...config, revalidateIfStale: false } : config
}
