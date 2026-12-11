import useSWR, { type SWRConfiguration } from 'swr'
import api, { ApiError } from '@/services/api'
import { ensureActivityEntry } from '@/services/activity'
import { tryParseDate } from '@/utils/parse'
import type { ActivityEntry } from '@/@types/activity/Activity'
import type { ClientOption } from '@/@types/clients/Client'
import type {
    AddIssueCommentInput,
    ClientIssue,
    IssueAttachment,
    IssueComment,
    IssuePeople,
    IssuesQuery,
    PreparedIssueAttachment,
    ReportIssueInput,
    UpdateIssueInput,
} from '@/@types/issues/ClientIssue'

const ensureIssue = (i: ClientIssue): ClientIssue => ({
    ...i,
    createdAt: tryParseDate(i.createdAt) as Date,
    updatedAt: tryParseDate(i.updatedAt) as Date,
    resolvedAt: i.resolvedAt ? (tryParseDate(i.resolvedAt) as Date) : null,
})
const ensureAttachment = (a: IssueAttachment): IssueAttachment => ({
    ...a,
    createdAt: tryParseDate(a.createdAt) as Date,
})
const ensureComment = (c: IssueComment): IssueComment => ({
    ...c,
    createdAt: tryParseDate(c.createdAt) as Date,
    attachments: c.attachments.map(ensureAttachment),
})

export const issuesUrl = '/issues'
export const getIssuesUrl = ({ clientId, view, q }: Partial<IssuesQuery> = {}) => {
    const params = new URLSearchParams()
    if (clientId) params.set('clientId', clientId)
    if (view) params.set('view', view)
    if (q) params.set('q', q)
    return `${issuesUrl}?${params}`
}
export const getIssueUrl = (issueId: string) => `${issuesUrl}/${issueId}`

/** The issue log: page-local list (the Issues page and the client's Issues tab read it directly) */
export const useSWRIssues = (query: Partial<IssuesQuery>, config?: SWRConfiguration<ClientIssue[]>) =>
    useSWR(
        getIssuesUrl(query),
        async () => (await api.fetchJson<ClientIssue[]>({ method: 'get', url: getIssuesUrl(query) })).map(ensureIssue),
        { keepPreviousData: true, ...config },
    )

export const apiGetIssue = async (issueId: string) =>
    ensureIssue(await api.fetchJson<ClientIssue>({ method: 'get', url: getIssueUrl(issueId) }))

export const useSWRIssue = (issueId: string, config?: SWRConfiguration<ClientIssue>) =>
    useSWR(getIssueUrl(issueId), () => apiGetIssue(issueId), config)

export const apiReportIssue = async (input: ReportIssueInput) =>
    ensureIssue(await api.fetchJson<ClientIssue>({ method: 'post', url: issuesUrl, data: input }))

export const apiUpdateIssue = async (issueId: string, input: UpdateIssueInput) =>
    ensureIssue(await api.fetchJson<ClientIssue>({ method: 'put', url: getIssueUrl(issueId), data: input }))

export const apiDeleteIssue = (issueId: string) => api.fetchJson<void>({ method: 'delete', url: getIssueUrl(issueId) })

// ── Comments ──

const commentsUrl = (issueId: string) => `${getIssueUrl(issueId)}/comments`

export const useSWRIssueComments = (issueId: string) =>
    useSWR(commentsUrl(issueId), async () =>
        (await api.fetchJson<IssueComment[]>({ method: 'get', url: commentsUrl(issueId) })).map(ensureComment),
    )

export const apiAddIssueComment = async (issueId: string, input: AddIssueCommentInput) =>
    ensureComment(await api.fetchJson<IssueComment>({ method: 'post', url: commentsUrl(issueId), data: input }))

export const apiDeleteIssueComment = (issueId: string, commentId: string) =>
    api.fetchJson<void>({ method: 'delete', url: `${commentsUrl(issueId)}/${commentId}` })

// ── Attachments ──

const attachmentsUrl = (issueId: string) => `${getIssueUrl(issueId)}/attachments`

export const useSWRIssueAttachments = (issueId: string) =>
    useSWR(attachmentsUrl(issueId), async () =>
        (await api.fetchJson<IssueAttachment[]>({ method: 'get', url: attachmentsUrl(issueId) })).map(ensureAttachment),
    )

/**
 * Prepare (the server picks the path) → PUT the bytes to the signed URL → confirm (the server checks them).
 * `forComment`: the file is for a comment about to be sent (pass the returned id with the comment).
 */
export async function uploadIssueAttachment(
    issueId: string,
    file: File,
    { forComment = false }: { forComment?: boolean } = {},
): Promise<IssueAttachment> {
    const prepared = await api.fetchJson<PreparedIssueAttachment>({
        method: 'post',
        url: `${attachmentsUrl(issueId)}/prepare`,
        data: { fileName: file.name, sizeBytes: file.size },
    })
    const response = await fetch(prepared.uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': 'application/octet-stream', 'x-upsert': 'false' },
        body: file,
    })
    if (!response.ok) {
        throw new ApiError(
            'The file didn’t upload. Check your connection and try again.',
            response.status,
            'UPLOAD_FAILED',
            null,
        )
    }
    return ensureAttachment(
        await api.fetchJson<IssueAttachment>({
            method: 'post',
            url: attachmentsUrl(issueId),
            data: { fileName: file.name, storagePath: prepared.storagePath, forComment },
        }),
    )
}

/** Opening it downloads the attachment (the server redirects to a short-lived link) */
export const getIssueAttachmentDownloadHref = (issueId: string, attachmentId: string) =>
    `/api${attachmentsUrl(issueId)}/${attachmentId}/download`

export const apiDeleteIssueAttachment = (issueId: string, attachmentId: string) =>
    api.fetchJson<void>({ method: 'delete', url: `${attachmentsUrl(issueId)}/${attachmentId}` })

// ── Activity and people ──

const activityUrl = (issueId: string) => `${getIssueUrl(issueId)}/activity`

export const useSWRIssueActivity = (issueId: string) =>
    useSWR(activityUrl(issueId), async () =>
        (await api.fetchJson<ActivityEntry[]>({ method: 'get', url: activityUrl(issueId) })).map(ensureActivityEntry),
    )

const peopleUrl = (issueId: string) => `${getIssueUrl(issueId)}/people`

/** Who may be @mentioned on the issue */
export const useSWRIssuePeople = (issueId: string) =>
    useSWR(peopleUrl(issueId), () => api.fetchJson<IssuePeople>({ method: 'get', url: peopleUrl(issueId) }), {
        revalidateOnFocus: false,
    })

const issueClientsUrl = `${issuesUrl}/clients`

/** The clients the person may report issues for */
export const useSWRIssueClients = () =>
    useSWR(issueClientsUrl, () => api.fetchJson<ClientOption[]>({ method: 'get', url: issueClientsUrl }), {
        revalidateOnFocus: false,
    })
