import type { Metadata } from 'next'
import WorkloadSWRProvider from '@/components/workload/WorkloadSWRProvider'
import WorkloadClientPage from '@/components/workload/WorkloadClientPage'
import { getTeamWorkload } from '@/server/actions/workload'
import { requirePagePermission } from '@/server/actions/auth'

export const metadata: Metadata = { title: 'Team workload' }

/** Every client's tasks and issues, by the person they're assigned to (the team only) */
export default async function WorkloadPage() {
    await requirePagePermission('clients.read')
    const workload = await getTeamWorkload()
    return (
        <WorkloadSWRProvider workload={workload}>
            <WorkloadClientPage />
        </WorkloadSWRProvider>
    )
}
