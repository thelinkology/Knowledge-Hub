'use client'

import Card from '@/components/ui/Card'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ActivityTimeline from '@/components/activity/ActivityTimeline'
import { useSWRMyUpdates } from '@/services/activity'
import useSession from '@/utils/hooks/useSession'
import { tryGetErrorMessage } from '@/utils/errors'

/**
 * Home's "Updates for you": the latest activity that mentions the person or is about an issue they reported or
 * are assigned to (the server decides what they may see: a client's people only what is shared with them)
 */
export default function HomeUpdatesCard({ className }: { className?: string }) {
    const { can } = useSession()
    const updates = useSWRMyUpdates()

    return (
        <Card className={className} header={{ content: <h2 className="text-base font-semibold">Updates for you</h2> }}>
            {updates.error && !updates.data ? (
                <ErrorState
                    title="Couldn’t load your updates"
                    message={`${tryGetErrorMessage(updates.error)} Check your connection and try again.`}
                    onRetry={() => void updates.mutate()}
                />
            ) : !updates.data ? (
                <Loading loading message="Loading your updates…" />
            ) : updates.data.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    Nothing new: when someone mentions you or updates an issue you reported or work on, it shows up
                    here.
                </p>
            ) : (
                <ActivityTimeline
                    entries={updates.data}
                    audience={can('clients.manage') ? 'team' : 'client'}
                    byDay
                    stacked
                />
            )}
        </Card>
    )
}
