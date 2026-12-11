'use client'

import { SWRConfig } from 'swr'
import { workloadUrl } from '@/services/workload'
import type { TeamWorkload } from '@/@types/workload/Workload'
import type { ProviderProps } from '@/@types/common'

interface WorkloadSWRProviderProps extends ProviderProps {
    /** Server-rendered first load */
    workload?: TeamWorkload
}

/** The Workload page reads useSWRWorkload itself (page-local): the server's first load is its SWR fallback */
export default function WorkloadSWRProvider({ workload, children }: WorkloadSWRProviderProps) {
    return <SWRConfig value={{ fallback: workload ? { [workloadUrl]: workload } : {} }}>{children}</SWRConfig>
}
