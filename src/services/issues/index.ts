import useSWR, { type SWRConfiguration } from 'swr'
import api, { ApiError } from '@/services/api'
import { SWR_ONCE_ONLY } from '@/configs/swr.config'
import { ensureActivityEntry } from '@/services/activity'
import { tryParseDate } from '@/utils/parse'
import { reuseSignedLink, type SignedLink } from '@/utils/promises'
import useServerFirstLoad from '@/utils/hooks/useServerFirstLoad'
import type { ActivityEntry } from '@/@types/activity/Activity'
import type { ClientOption } from '@/@types/clients/Client'
import {
    ISSUE_FILE_PREVIEW_SECONDS,
    type AddIssueCommentInput,
    type ClientIssue,
    type IssueAttachment,
    type IssueComment,
    type IssuePeople,
    type IssuesQuery,
    type PreparedIssueAttachment,
    type ReportIssueInput,
    type UpdateIssueInput,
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
/**
 * Screenshot preview links already shown on this page, by attachment: loading the comments again (on focus, after
 * a new comment) keeps a link while it has 10 minutes left, so the thumbnails aren't downloaded again
 */
const previewLinks = new Map<string, SignedLink>()
const PREVIEW_MS = ISSUE_FILE_PREVIEW_SECONDS * 1000
const PREVIEW_MARGIN_MS = 10 * 60 * 1000

const ensureComment = (c: IssueComment): IssueComment => {
    const now = Date.now()
    return {
        ...c,
        createdAt: tryParseDate(c.createdAt) as Date,
        attachments: c.attachments.map((a) => ({
            ...ensureAttachment(a),
            previewUrl: reuseSignedLink(previewLinks, a.id, a.previewUrl, now, PREVIEW_MS, PREVIEW_MARGIN_MS),
        })),
    }
}

export const issuesUrl = '/issues'
export const getIssuesUrl = ({ clientId, view, q }: Partial<IssuesQuery> = {}) => {
    const params = new URLSearchParams()
    if (clientId) params.set('clientId', clientId)
    if (view) params.set('view', view)
    if (q) params.set('q', q)
    return `${issuesUrl}?${params}`
}
export const getIssueUrl = (issueId: string) => `${issuesUrl}/${issueId}`
/** Every issue list's SWR key (any client, view or search): `mutate(isIssueListKey)` reloads them after a report */
export const isIssueListKey = (key: unknown) => typeof key === 'string' && key.startsWith(`${issuesUrl}?`)

/** The issue log: page-local list (the Issues page and the client's Issues tab read it directly) */
export const useSWRIssues = (query: Partial<IssuesQuery>, config?: SWRConfiguration<ClientIssue[]>) =>
    useSWR(
        getIssuesUrl(query),
        async () => (await api.fetchJson<ClientIssue[]>({ method: 'get', url: getIssuesUrl(query) })).map(ensureIssue),
        { keepPreviousData: true, ...useServerFirstLoad(getIssuesUrl(query), config) },
    )

export const apiGetIssue = async (issueId: string) =>
    ensureIssue(await api.fetchJson<ClientIssue>({ method: 'get', url: getIssueUrl(issueId) }))

/** One issue. With the server's copy as `fallbackData`, it isn't fetched again on mount (still on focus) */
export const useSWRIssue = (issueId: string, config?: SWRConfiguration<ClientIssue>) =>
    useSWR(getIssueUrl(issueId), () => apiGetIssue(issueId), {
        revalidateOnMount: config?.fallbackData === undefined,
        ...config,
    })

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

/** The issue's own older files (new ones come with comments): read once; the page updates it after a removal */
export const useSWRIssueAttachments = (issueId: string) =>
    useSWR(
        attachmentsUrl(issueId),
        async () =>
            (await api.fetchJson<IssueAttachment[]>({ method: 'get', url: attachmentsUrl(issueId) })).map(
                ensureAttachment,
            ),
        SWR_ONCE_ONLY,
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
    useSWR(
        peopleUrl(issueId),
        () => api.fetchJson<IssuePeople>({ method: 'get', url: peopleUrl(issueId) }),
        SWR_ONCE_ONLY,
    )

export const issueClientsUrl = `${issuesUrl}/clients`

/** The clients the person may report issues for */
export const useSWRIssueClients = (config?: SWRConfiguration<ClientOption[]>) =>
    useSWR(issueClientsUrl, () => api.fetchJson<ClientOption[]>({ method: 'get', url: issueClientsUrl }), {
        revalidateOnFocus: false,
        ...useServerFirstLoad(issueClientsUrl, config),
    })
