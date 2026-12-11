'use client'

import { useCallback } from 'react'
import { useSWRRoleSummaries, useSWRUsers } from '@/services/users'
import { useRoleSummariesStore, useUsersStore } from '@/stores/AdminStores'
import useSyncResource from '@/utils/hooks/useSyncResource'
import type { ProviderProps } from '@/@types/common'

/**
 * Users matching the store's search / role / status / page → useUsersStore, and the role cards →
 * useRoleSummariesStore. Every account change refreshes the users, so that refresh also recounts the roles.
 */
export default function UsersSWRProvider({ children }: ProviderProps) {
    const query = useUsersStore((s) => s.query)
    const swr = useSWRUsers({
        q: query.q || undefined,
        role: query.role ?? undefined,
        status: query.status ?? undefined,
        page: query.page,
    })
    const roles = useSWRRoleSummaries()

    const setData = useUsersStore((s) => s.setData)
    const setLoading = useUsersStore((s) => s.setLoading)
    const setError = useUsersStore((s) => s.setError)
    const setUsersRefresh = useUsersStore((s) => s.setRefresh)
    const recountRoles = roles.mutate
    const setRefresh = useCallback(
        (refresh: () => Promise<unknown>) =>
            setUsersRefresh(async () => {
                const [users] = await Promise.all([refresh(), recountRoles()])
                return users
            }),
        [setUsersRefresh, recountRoles],
    )
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })

    useSyncResource(roles, {
        setData: useRoleSummariesStore((s) => s.setData),
        setLoading: useRoleSummariesStore((s) => s.setLoading),
        setError: useRoleSummariesStore((s) => s.setError),
        setRefresh: useRoleSummariesStore((s) => s.setRefresh),
    })
    return <>{children}</>
}
