import type { Metadata } from 'next'
import WorkloadClientPage from '@/components/workload/WorkloadClientPage'
import { requirePagePermission } from '@/server/actions/auth'

export const metadata: Metadata = { title: 'Team workload' }

/** Every client's tasks and issues, by the person they're assigned to (the team only) */
export default async function WorkloadPage() {
    await requirePagePermission('clients.read')
    return <WorkloadClientPage />
}
