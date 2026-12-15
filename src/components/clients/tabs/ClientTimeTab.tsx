'use client'

import ClientBucketCard from '@/components/time/ClientBucketCard'
import HoursReport from '@/components/time/HoursReport'
import useToday from '@/utils/hooks/useToday'

interface ClientTimeTabProps {
    clientId: string
}

/** The client page's "Time" tab: their hours bucket, then the hours dashboard for this client */
export default function ClientTimeTab({ clientId }: ClientTimeTabProps) {
    const today = useToday()
    return (
        <div className="flex flex-col gap-6">
            <ClientBucketCard clientId={clientId} today={today} />
            <HoursReport today={today} clientId={clientId} />
        </div>
    )
}
