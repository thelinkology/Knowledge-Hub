'use client'

import { useId, useState } from 'react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Switcher from '@/components/ui/Switcher'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ActivityTimeline from '@/components/activity/ActivityTimeline'
import { ActivityIcon, FilterIcon } from '@/configs/icons.config'
import { useSWRClientActivity } from '@/services/activity'
import { tryGetErrorMessage } from '@/utils/errors'
import classNames from '@/utils/classNames'
import { ACTIVITY_AREAS, activityAreaLabel, type ActivityArea } from '@/@types/activity/Activity'

interface ClientActivityTabProps {
    clientId: string
}

/**
 * The client page's "Activity" tab: everything that happened on the client, newest first, by day. "Show
 * mentioned only" keeps the comments that @mentioned you and the work assigned to you; the filter keeps
 * some areas (tasks, issues, files …).
 */
export default function ClientActivityTab({ clientId }: ClientActivityTabProps) {
    const id = useId()
    const [mentioned, setMentioned] = useState(false)
    const [areas, setAreas] = useState<ActivityArea[]>([])
    const [filtering, setFiltering] = useState(false)
    const activity = useSWRClientActivity(clientId, areas, mentioned)

    const pages = activity.data ?? []
    const entries = pages.flatMap((page) => page.entries)
    const hasMore = !!pages.at(-1)?.nextBefore
    const loadingMore = activity.isValidating && activity.size > pages.length
    const filtered = mentioned || areas.length > 0

    const toggleArea = (area: ActivityArea) =>
        setAreas((current) => (current.includes(area) ? current.filter((a) => a !== area) : [...current, area]))

    return (
        <Card
            header={{
                className: 'gap-3 max-sm:flex-col max-sm:items-start',
                content: (
                    <div>
                        <h4>Activity log</h4>
                        <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                            What the team and the client did, newest first. Issue activity is also shown to the client.
                        </p>
                    </div>
                ),
                extra: (
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                            <label htmlFor={`${id}-mentioned`} className="text-sm font-semibold">
                                Show mentioned only
                            </label>
                            <Switcher
                                id={`${id}-mentioned`}
                                checked={mentioned}
                                onChange={(checked) => setMentioned(checked)}
                            />
                        </div>
                        <Button
                            size="sm"
                            shape="circle"
                            variant={filtering || areas.length ? 'solid' : 'plain'}
                            className={
                                filtering || areas.length
                                    ? undefined
                                    : 'bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600'
                            }
                            icon={<FilterIcon />}
                            aria-expanded={filtering}
                            aria-controls={`${id}-areas`}
                            aria-label={areas.length ? `Filter (${areas.length} on)` : 'Filter'}
                            title="Filter by area"
                            onClick={() => setFiltering(!filtering)}
                        />
                    </div>
                ),
            }}
        >
            {(filtering || areas.length > 0) && (
                <div
                    id={`${id}-areas`}
                    role="group"
                    aria-label="Show only"
                    className="mb-6 flex flex-wrap items-center gap-2"
                >
                    <span className="mr-1 text-sm text-gray-500 dark:text-gray-400">Show only:</span>
                    {ACTIVITY_AREAS.map((area) => {
                        const on = areas.includes(area)
                        return (
                            <button
                                key={area}
                                type="button"
                                aria-pressed={on}
                                onClick={() => toggleArea(area)}
                                className={classNames(
                                    'rounded-full border px-3 py-1 text-sm font-semibold transition',
                                    on
                                        ? 'border-primary bg-primary-subtle text-primary'
                                        : 'border-gray-200 text-gray-600 hover:border-primary hover:text-primary dark:border-gray-700 dark:text-gray-300',
                                )}
                            >
                                {activityAreaLabel[area]}
                            </button>
                        )
                    })}
                    {areas.length > 0 && (
                        <Button size="xs" variant="plain" onClick={() => setAreas([])}>
                            Clear
                        </Button>
                    )}
                </div>
            )}

            {activity.error && !activity.data ? (
                <ErrorState
                    title="Couldn’t load the activity"
                    message={`${tryGetErrorMessage(activity.error)} Check your connection and try again.`}
                    onRetry={() => void activity.mutate()}
                />
            ) : !activity.data ? (
                <Loading loading message="Loading the activity…" />
            ) : entries.length === 0 ? (
                <EmptyState
                    icon={<ActivityIcon />}
                    title={filtered ? 'Nothing matches' : 'Nothing has happened yet'}
                    description={
                        mentioned
                            ? 'No one has mentioned you or assigned you work on this client yet.'
                            : filtered
                              ? 'Try other areas, or clear the filter.'
                              : 'Changes to tasks, issues, files, decisions and the calendar appear here as they happen.'
                    }
                    action={
                        filtered ? (
                            <Button
                                size="sm"
                                onClick={() => {
                                    setMentioned(false)
                                    setAreas([])
                                }}
                            >
                                Show everything
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <div className={classNames('max-w-3xl', activity.isValidating && !loadingMore && 'opacity-80')}>
                    <ActivityTimeline entries={entries} audience="team" byDay />
                    {hasMore && (
                        <div className="mt-6">
                            <Button
                                size="sm"
                                loading={loadingMore}
                                onClick={() => void activity.setSize(activity.size + 1)}
                            >
                                Show older activity
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </Card>
    )
}
