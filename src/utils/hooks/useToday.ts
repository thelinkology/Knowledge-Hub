'use client'

import { useSyncExternalStore } from 'react'
import dayjs from 'dayjs'

const localToday = () => dayjs().format('YYYY-MM-DD')

/** Looks again when the tab is shown (it may have been open since yesterday) */
const subscribe = (onChange: () => void) => {
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
}

/**
 * The person's own date (YYYY-MM-DD). The server doesn't know their time zone: on the server, and in the first
 * render after it, this is `serverToday` (the server's date, passed down by the page), so both render the same.
 */
export default function useToday(serverToday?: string): string {
    return useSyncExternalStore(subscribe, localToday, () => serverToday ?? localToday())
}
