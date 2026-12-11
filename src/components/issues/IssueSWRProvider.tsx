'use client'

import { useEffect } from 'react'
import { useSWRIssue } from '@/services/issues'
import { useIssueStore } from '@/stores/IssueStores'
import useSyncResource from '@/utils/hooks/useSyncResource'
import type { ClientIssue } from '@/@types/issues/ClientIssue'
import type { ProviderProps } from '@/@types/common'

interface IssueSWRProviderProps extends ProviderProps {
    issueId: string
    /** The server's copy: shown at once and not fetched again on mount */
    issue?: ClientIssue
}

/** One issue → useIssueStore(issueId) */
export default function IssueSWRProvider({ issueId, issue, children }: IssueSWRProviderProps) {
    const swr = useSWRIssue(issueId, { fallbackData: issue })
    const setData = useIssueStore(issueId, (s) => s.setData)
    const setLoading = useIssueStore(issueId, (s) => s.setLoading)
    const setError = useIssueStore(issueId, (s) => s.setError)
    const setRefresh = useIssueStore(issueId, (s) => s.setRefresh)
    useSyncResource(swr, { setData, setLoading, setError, setRefresh })

    // Opened again: a copy kept from an earlier visit gives way to the server's newer one
    const { data, mutate } = swr
    useEffect(() => {
        if (issue && data && new Date(data.updatedAt).getTime() < new Date(issue.updatedAt).getTime()) {
            void mutate(issue, { revalidate: false })
        }
        // Only when the server sends a copy (each visit), not on every change of the cached one
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [issue])

    return <>{children}</>
}
