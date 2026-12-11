import useSWR, { type SWRConfiguration } from 'swr'
import api from '@/services/api'
import useServerFirstLoad from '@/utils/hooks/useServerFirstLoad'
import type { TeamWorkload } from '@/@types/workload/Workload'

export const workloadUrl = '/workload'

export const apiGetWorkload = () => api.fetchJson<TeamWorkload>({ method: 'get', url: workloadUrl })

/** Every client's work by person (the Workload page) */
export const useSWRWorkload = (config?: SWRConfiguration<TeamWorkload>) =>
    useSWR(workloadUrl, apiGetWorkload, useServerFirstLoad(workloadUrl, config))
