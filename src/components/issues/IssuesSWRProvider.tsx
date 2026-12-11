'use client'

import { useMemo } from 'react'
import { SWRConfig } from 'swr'
import { getIssuesUrl, issueClientsUrl } from '@/services/issues'
import type { ClientIssue } from '@/@types/issues/ClientIssue'
import type { ClientOption } from '@/@types/clients/Client'
import type { ProviderProps } from '@/@types/common'

interface IssuesSWRProviderProps extends ProviderProps {
    /** Server-rendered first load: the open issues, unfiltered (IssueList's starting view) */
    issues?: ClientIssue[]
    /** The clients the person may report issues for (decides whether the client filter shows) */
    clients?: ClientOption[]
}

/** The issue log reads its lists itself (page-local): the server's first load is their SWR fallback, by key */
export default function IssuesSWRProvider({ issues, clients, children }: IssuesSWRProviderProps) {
    const fallback = useMemo(
        () => ({
            ...(issues && { [getIssuesUrl({ view: 'open' })]: issues }),
            ...(clients && { [issueClientsUrl]: clients }),
        }),
        [issues, clients],
    )
    return <SWRConfig value={{ fallback }}>{children}</SWRConfig>
}
