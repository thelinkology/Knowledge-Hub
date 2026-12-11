'use client'

import { useSWRIssue } from '@/services/issues'
import { useIssueStore } from '@/stores/IssueStores'
import useSyncResource from '@/utils/hooks/useSyncResource'
import type { ClientIssue } from '@/@types/issues/ClientIssue'
import type { ProviderProps } from '@/@types/common'

interface IssueSWRProviderProps extends ProviderProps {
    issueId: string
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
    return <>{children}</>
}
