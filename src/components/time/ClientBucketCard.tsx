'use client'

import { useState } from 'react'
import { useSWRConfig } from 'swr'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import { toastError } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import BucketMeter from './BucketMeter'
import HourBucketDialog from './HourBucketDialog'
import { AddIcon, DeleteIcon, DurationIcon, EditIcon } from '@/configs/icons.config'
import { allHoursUrl, apiDeleteHourBucket, useSWRClientHours } from '@/services/time'
import useSession from '@/utils/hooks/useSession'
import { formatDate } from '@/utils/dates'
import { hoursLabel } from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'
import type { ClientHoursDetail, HourBucket } from '@/@types/time/TimeEntry'

interface ClientBucketCardProps {
    clientId: string
    today: string
}

/** The client's hours bucket: what is left of it, and the hours bought, a line per purchase */
export default function ClientBucketCard({ clientId, today }: ClientBucketCardProps) {
    const { can } = useSession()
    const canManage = can('clients.manage')
    const { mutate } = useSWRConfig()
    const detail = useSWRClientHours(clientId)
    /** The line being edited; null = adding hours */
    const [editing, setEditing] = useState<{ bucket: HourBucket | null } | null>(null)
    const [deleting, setDeleting] = useState<HourBucket | null>(null)
    const [busy, setBusy] = useState(false)

    const show = (next: ClientHoursDetail) => {
        void detail.mutate(next, { revalidate: false })
        void mutate(allHoursUrl)
    }

    const confirmDelete = async () => {
        if (!deleting) return
        setBusy(true)
        try {
            show(await apiDeleteHourBucket(clientId, deleting.id))
            setDeleting(null)
        } catch (error) {
            toastError('The hours couldn’t be removed.', error)
        } finally {
            setBusy(false)
        }
    }

    const { data } = detail
    const addButton = canManage && (
        <Button size="sm" icon={<AddIcon />} onClick={() => setEditing({ bucket: null })}>
            Add hours
        </Button>
    )

    return (
        <Card
            header={{
                content: (
                    <div>
                        <span>Hours bucket</span>
                        <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                            The hours this client bought, against all scoped hours logged so far.
                        </p>
                    </div>
                ),
                extra: !!data?.buckets.length && addButton,
            }}
        >
            {detail.error && !data ? (
                <ErrorState
                    title="Couldn’t load the hours bucket"
                    message={`${tryGetErrorMessage(detail.error)} Check your connection and try again.`}
                    onRetry={() => void detail.mutate()}
                />
            ) : !data ? (
                <Loading loading message="Loading the hours bucket…" />
            ) : data.buckets.length === 0 ? (
                <EmptyState
                    compact
                    icon={<DurationIcon />}
                    title="No hours bucket yet"
                    description={
                        data.hours.scopedMinutes
                            ? `${hoursLabel(data.hours.scopedMinutes)} of scoped time is already logged. Add the hours the client bought to see what is left.`
                            : 'Add the hours the client bought, and every scoped hour logged on their tasks counts against them.'
                    }
                    action={addButton}
                />
            ) : (
                <>
                    <BucketMeter hours={data.hours} size="md" />
                    <ul className="mt-5 divide-y divide-gray-100 border-t border-gray-100 dark:divide-gray-700 dark:border-gray-700">
                        {data.buckets.map((bucket) => (
                            <li key={bucket.id} className="flex items-center gap-4 py-3">
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-semibold text-gray-900 dark:text-gray-100">
                                        {bucket.name}
                                    </p>
                                    <p className="text-sm text-gray-500 dark:text-gray-400">
                                        {formatDate(bucket.startsOn)}
                                        {bucket.createdByName && ` · added by ${bucket.createdByName}`}
                                        {bucket.note && ` · ${bucket.note}`}
                                    </p>
                                </div>
                                <span className="shrink-0 font-bold text-gray-900 tabular-nums dark:text-gray-100">
                                    {hoursLabel(bucket.minutes)}
                                </span>
                                {canManage && (
                                    <span className="flex shrink-0">
                                        <Button
                                            size="xs"
                                            variant="plain"
                                            icon={<EditIcon />}
                                            aria-label={`Edit ${bucket.name}`}
                                            title="Edit"
                                            onClick={() => setEditing({ bucket })}
                                        />
                                        <Button
                                            size="xs"
                                            variant="plain"
                                            icon={<DeleteIcon />}
                                            aria-label={`Remove ${bucket.name}`}
                                            title="Remove"
                                            onClick={() => setDeleting(bucket)}
                                        />
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}

            {editing && (
                <HourBucketDialog
                    clientId={clientId}
                    bucket={editing.bucket}
                    today={today}
                    first={!data?.buckets.length}
                    onClose={() => setEditing(null)}
                    onSaved={show}
                />
            )}
            <ConfirmDialog
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                type="danger"
                title={`Remove “${deleting?.name}”?`}
                confirmText="Remove the hours"
                loading={busy}
                onConfirm={() => void confirmDelete()}
            >
                {deleting &&
                    `${hoursLabel(deleting.minutes)} come off the client’s bucket. The hours the team logged stay.`}
            </ConfirmDialog>
        </Card>
    )
}
