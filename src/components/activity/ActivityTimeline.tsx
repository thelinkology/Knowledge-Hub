import Timeline from '@/components/ui/Timeline'
import ActivityItem, { ActivityMedia } from './ActivityItem'
import { groupActivityByDay } from '@/utils/activity'
import type { ActivityEntry } from '@/@types/activity/Activity'

interface ActivityTimelineProps {
    entries: ActivityEntry[]
    audience: 'team' | 'client'
    /** Group under day headings (the client's activity log); the issue panel shows one list */
    byDay?: boolean
    /** The narrow panel beside an issue: the time goes under the name */
    stacked?: boolean
}

/** Activity entries on a timeline (newest first), optionally under day headings */
export default function ActivityTimeline({ entries, audience, byDay, stacked }: ActivityTimelineProps) {
    const list = (items: ActivityEntry[]) => (
        <Timeline>
            {items.map((entry) => (
                <Timeline.Item key={entry.id} media={<ActivityMedia entry={entry} />}>
                    <ActivityItem entry={entry} audience={audience} stacked={stacked} />
                </Timeline.Item>
            ))}
        </Timeline>
    )
    if (!byDay) return list(entries)
    return (
        <div className="space-y-8">
            {groupActivityByDay(entries).map((group) => (
                <section key={group.day} aria-label={group.label}>
                    <h3 className="mb-4 text-xs font-semibold tracking-wider text-gray-500 uppercase dark:text-gray-400">
                        {group.label}
                    </h3>
                    {list(group.entries)}
                </section>
            ))}
        </div>
    )
}
