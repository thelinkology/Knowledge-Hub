import dayjs from 'dayjs'
import type { ActivityEntry } from '@/@types/activity/Activity'

/** The first 280 characters of a comment, on one line, for the activity log */
export function commentExcerpt(body: string, max = 280) {
    const text = body.replace(/\s+/g, ' ').trim()
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

export interface ActivityDay {
    /** YYYY-MM-DD (local) */
    day: string
    /** "Today", "Yesterday", "Sunday, 6 December" (the year only when it isn't this year) */
    label: string
    entries: ActivityEntry[]
}

/** Entries (newest first) grouped by the local day they happened */
export function groupActivityByDay(entries: readonly ActivityEntry[], now: Date = new Date()): ActivityDay[] {
    const today = dayjs(now).format('YYYY-MM-DD')
    const yesterday = dayjs(now).subtract(1, 'day').format('YYYY-MM-DD')
    const groups: ActivityDay[] = []
    for (const entry of entries) {
        const at = dayjs(entry.createdAt)
        const day = at.format('YYYY-MM-DD')
        let group = groups.at(-1)
        if (!group || group.day !== day) {
            const label =
                day === today
                    ? 'Today'
                    : day === yesterday
                      ? 'Yesterday'
                      : at.format(at.year() === dayjs(now).year() ? 'dddd, D MMMM' : 'dddd, D MMMM YYYY')
            group = { day, label, entries: [] }
            groups.push(group)
        }
        group.entries.push(entry)
    }
    return groups
}
