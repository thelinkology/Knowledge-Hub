'use client'

import { useState } from 'react'
import Link from 'next/link'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import BucketMeter from './BucketMeter'
import { getClientPath } from '@/configs/app.config'
import { useSWRAllHours } from '@/services/time'
import { byAttention } from '@/utils/timeTracking'
import { tryGetErrorMessage } from '@/utils/errors'

/** This many clients show before "Show all" */
const TOP = 6

/** Every client's hours bucket (or the chosen client's), those over or running low first. All time, whatever the period */
export default function AllBucketsCard({ clientId }: { clientId?: string }) {
    const hours = useSWRAllHours()
    const [all, setAll] = useState(false)
    const clients = (hours.data ?? []).filter((c) => !clientId || c.clientId === clientId).sort(byAttention)
    const shown = all ? clients : clients.slice(0, TOP)

    return (
        <Card
            header={{
                content: (
                    <div>
                        <span>{clientId ? 'Hours bucket' : 'Hours buckets'}</span>
                        <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                            Hours bought against scoped hours logged, all time. Add hours on the client’s Time tab.
                        </p>
                    </div>
                ),
            }}
        >
            {hours.error && !hours.data ? (
                <ErrorState
                    title="Couldn’t load the buckets"
                    message={tryGetErrorMessage(hours.error)}
                    onRetry={() => void hours.mutate()}
                />
            ) : !hours.data ? (
                <Loading loading message="Loading the buckets…" />
            ) : clients.length === 0 ? (
                <p className="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
                    {clientId ? 'This client has no hours bucket or hours yet.' : 'No client has an hours bucket yet.'}
                </p>
            ) : (
                <>
                    <ul className="grid gap-x-10 gap-y-5 md:grid-cols-2">
                        {shown.map((client) => (
                            <li key={client.clientId} className="min-w-0">
                                <Link
                                    href={getClientPath(client.clientId, 'time')}
                                    className="mb-1 block truncate font-semibold text-gray-900 hover:text-primary hover:underline dark:text-gray-100"
                                >
                                    {client.clientName}
                                </Link>
                                <BucketMeter hours={client} />
                            </li>
                        ))}
                    </ul>
                    {clients.length > TOP && (
                        <Button size="xs" variant="plain" className="mt-4" onClick={() => setAll(!all)}>
                            {all ? `Show the first ${TOP}` : `Show all ${clients.length} clients`}
                        </Button>
                    )}
                </>
            )}
        </Card>
    )
}
