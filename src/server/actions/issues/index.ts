import 'server-only'
import { randomUUID } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import {
    createClientFileUploadUrl,
    downloadClientFile,
    getClientFileDownloadUrl,
    removeClientFiles,
} from '@/server/data/supabase/storage'
import { recordAudit } from '@/server/actions/audit'
import { getSubjectActivity, recordActivity } from '@/server/actions/activity'
import { findClient } from '@/server/actions/clients'
import { ConflictError, DataError, ForbiddenError, NotFoundError } from '@/@types/errors'
import { hasPermission } from '@/@types/auth/Roles'
import {
    MAX_ISSUE_ATTACHMENT_BYTES,
    OPEN_ISSUE_STATUSES,
    TEAM_ONLY_ISSUE_FIELDS,
    type AddIssueCommentInput,
    type ClientIssue,
    type ConfirmIssueAttachmentInput,
    type IssueAttachment,
    type IssueComment,
    type IssueLabel,
    type IssuePeople,
    type IssuePriority,
    type IssuesQuery,
    type IssueStatus,
    type PreparedIssueAttachment,
    type PrepareIssueAttachmentInput,
    type ReportIssueInput,
    type UpdateIssueInput,
} from '@/@types/issues/ClientIssue'
import { issueCode } from '@/utils/issues'
import { isUuid } from '@/utils/ids'
import { inClientScope } from '@/utils/clientScope'
import { findMentions } from '@/utils/mentions'
import { commentExcerpt } from '@/utils/activity'
import { inspectUpload, toSafeSegment } from '@/utils/clientFiles'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ActivityEntry } from '@/@types/activity/Activity'
import type { ClientOption } from '@/@types/clients/Client'

/*
 * The client issue log (migration 20261211000100), shared with the client. Anyone with `issues.use` reads
 * and reports issues of the clients they may read (editors: every client; viewers: their own, see
 * SessionUser.clientIds); an issue outside that is "not found". The team (clients.manage) triages: status,
 * priority, assignees, due date; the reporter may correct their own issue. Every change is in the client's
 * activity log, shared with the client.
 */

const SELECT =
    'id, client_id, number, title, description, status, priority, labels, due_on, resolved_at, created_at, updated_at, reported_by, client:clients(name), reporter:profiles!client_issues_reported_by_fkey(display_name), assignees:client_issue_assignees(user_id, profile:profiles(display_name)), comments:client_issue_comments(count), attachments:client_issue_attachments(count)'

interface IssueRow {
    id: string
    client_id: string
    number: number
    title: string
    description: string
    status: IssueStatus
    priority: IssuePriority
    labels: string[]
    due_on: string | null
    resolved_at: string | null
    created_at: string
    updated_at: string
    reported_by: string | null
    client: { name: string } | null
    reporter: { display_name: string } | null
    assignees: { user_id: string; profile: { display_name: string } | null }[]
    comments: { count: number }[]
    attachments: { count: number }[]
}

const mapIssue = (row: IssueRow): ClientIssue => ({
    id: row.id,
    clientId: row.client_id,
    clientName: row.client?.name ?? '',
    number: row.number,
    code: issueCode(row.number),
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    labels: row.labels as IssueLabel[],
    dueOn: row.due_on,
    reporter: row.reported_by ? { id: row.reported_by, name: row.reporter?.display_name ?? 'Former user' } : null,
    assignees: row.assignees
        .map((a) => ({ id: a.user_id, name: a.profile?.display_name ?? 'Unknown' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    commentCount: row.comments[0]?.count ?? 0,
    attachmentCount: row.attachments[0]?.count ?? 0,
    resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
})

const isTeam = (user: SessionUser) => hasPermission(user.role, 'clients.manage')

const notFound = () =>
    new NotFoundError('That issue doesn’t exist, or isn’t one you can see. Reload the issue log.', 'ISSUE_NOT_FOUND')

/** The issue, if the person may read its client's issues (otherwise: not found) */
async function loadIssue(user: SessionUser, issueId: string): Promise<ClientIssue> {
    const row = unwrapMaybe(
        await supabaseAdmin().from('client_issues').select(SELECT).eq('id', issueId).maybeSingle(),
        'load the issue',
    )
    if (!row || !inClientScope(user.clientIds, (row as IssueRow).client_id)) throw notFound()
    return mapIssue(row as unknown as IssueRow)
}

/** Escapes a search term for an ilike pattern inside a PostgREST or() filter */
const likeTerm = (q: string) => q.replace(/[%_,()\\*]/g, ' ').trim()

/** The issues the person may read: one client's (clientId) or all of theirs, open / resolved / all, newest first */
export async function getIssues(user: SessionUser, query: IssuesQuery): Promise<ClientIssue[]> {
    if (query.clientId && !inClientScope(user.clientIds, query.clientId)) return []
    if (user.clientIds !== null && !user.clientIds.length) return []

    let request = supabaseAdmin().from('client_issues').select(SELECT).order('updated_at', { ascending: false })
    if (query.clientId) request = request.eq('client_id', query.clientId)
    else if (user.clientIds !== null) request = request.in('client_id', [...user.clientIds])
    if (query.view === 'open') request = request.in('status', [...OPEN_ISSUE_STATUSES])
    if (query.view === 'resolved') request = request.in('status', ['resolved', 'closed'])
    if (query.q) {
        const number = query.q.match(/^(?:iss-?)?0*(\d{1,6})$/i)?.[1]
        const term = likeTerm(query.q)
        if (number) request = request.or(`number.eq.${number},title.ilike.%${term}%`)
        else if (term) request = request.ilike('title', `%${term}%`)
    }
    return unwrap(await request.limit(500), 'load the issues').map((row) => mapIssue(row as unknown as IssueRow))
}

export async function getIssue(user: SessionUser, issueId: string): Promise<ClientIssue> {
    return loadIssue(user, issueId)
}

/** Assignees must be people who work on clients (editors and administrators) */
async function assertTeamMembers(ids: string[]) {
    const wanted = [...new Set(ids)]
    if (!wanted.length) return wanted
    const found = unwrap(
        await supabaseAdmin().from('profiles').select('id').in('id', wanted).in('role', ['editor', 'admin']),
        'find the people',
    )
    if (found.length !== wanted.length) {
        throw new DataError('Assign issues to editors or administrators only.', 'INVALID_ASSIGNEE')
    }
    return wanted
}

async function saveIssue(
    user: SessionUser,
    clientId: string,
    issueId: string | null,
    fields: Record<string, unknown>,
    assigneeIds: string[] | null,
) {
    const { data, error } = await supabaseAdmin().rpc('save_client_issue', {
        p_client_id: clientId,
        // null, not undefined: an undefined argument is left out of the call and the function isn't found
        p_issue_id: issueId as string,
        p_fields: fields as never,
        p_assignee_ids: assigneeIds as string[],
        p_saved_by: user.id,
    })
    if (error) throw toAppError(error, 'save the issue')
    return data as string
}

/** Reports an issue for a client the person may read; it takes the client's next number */
export async function reportIssue(user: SessionUser, input: ReportIssueInput): Promise<ClientIssue> {
    if (!inClientScope(user.clientIds, input.clientId) || !(await findClient(input.clientId))) {
        throw new DataError('Pick one of your clients.', 'CLIENT_NOT_FOUND')
    }
    const id = await saveIssue(
        user,
        input.clientId,
        null,
        { title: input.title, description: input.description, labels: input.labels, priority: input.priority },
        [],
    )
    const issue = await loadIssue(user, id)
    await recordActivity(user, {
        clientId: issue.clientId,
        area: 'issue',
        action: 'reported',
        subjectId: issue.id,
        subjectLabel: issue.code,
        details: { title: issue.title, labels: issue.labels },
        sharedWithClient: true,
    })
    return issue
}

/**
 * Saves a change. The team may change everything; the reporter only title, description, labels and
 * priority; anyone else nothing.
 */
export async function updateIssue(user: SessionUser, issueId: string, input: UpdateIssueInput): Promise<ClientIssue> {
    const before = await loadIssue(user, issueId)
    const team = isTeam(user)
    if (!team) {
        if (before.reporter?.id !== user.id) {
            throw new ForbiddenError(
                'Only the person who reported an issue, or the team, can change it.',
                'NOT_REPORTER',
            )
        }
        if (TEAM_ONLY_ISSUE_FIELDS.some((field) => input[field] !== undefined)) {
            throw new ForbiddenError('The team sets the status, due date and who works on an issue.', 'TEAM_ONLY')
        }
    }
    const assigneeIds = input.assigneeIds ? await assertTeamMembers(input.assigneeIds) : null
    const fields: Record<string, unknown> = {}
    for (const key of ['title', 'description', 'labels', 'priority', 'status'] as const) {
        if (input[key] !== undefined) fields[key] = input[key]
    }
    if (input.dueOn !== undefined) fields.dueOn = input.dueOn
    await saveIssue(user, before.clientId, issueId, fields, assigneeIds)
    const after = await loadIssue(user, issueId)

    const base = { clientId: after.clientId, area: 'issue' as const, subjectId: after.id, subjectLabel: after.code }
    const shared = { ...base, sharedWithClient: true }
    if (after.status !== before.status) {
        await recordActivity(user, {
            ...shared,
            action: 'status_changed',
            details: { from: before.status, to: after.status },
        })
    }
    const addedLabels = after.labels.filter((l) => !before.labels.includes(l))
    if (addedLabels.length)
        await recordActivity(user, { ...shared, action: 'labels_added', details: { labels: addedLabels } })
    const newAssignees = after.assignees.filter((a) => !before.assignees.some((b) => b.id === a.id))
    if (newAssignees.length) {
        await recordActivity(user, {
            ...shared,
            action: 'assigned',
            details: { names: newAssignees.map((a) => a.name) },
            mentions: newAssignees.map((a) => a.id),
        })
    }
    const edited =
        after.title !== before.title ||
        after.description !== before.description ||
        after.priority !== before.priority ||
        after.dueOn !== before.dueOn ||
        before.labels.some((l) => !after.labels.includes(l))
    if (edited) await recordActivity(user, { ...shared, action: 'changed', details: { title: after.title } })
    return after
}

/** Deletes an issue with its comments and attachments for good (the team; audited) */
export async function deleteIssue(user: SessionUser, issueId: string) {
    const issue = await loadIssue(user, issueId)
    const files = unwrap(
        await supabaseAdmin().from('client_issue_attachments').select('storage_path').eq('issue_id', issueId),
        'find the attachments',
    )
    check(await supabaseAdmin().from('client_issues').delete().eq('id', issueId), 'delete the issue')
    if (files.length) await removeClientFiles(files.map((f) => f.storage_path))
    await recordAudit(user, 'client_issue.deleted', 'client', issue.clientId, { issue: issue.code, title: issue.title })
    await recordActivity(user, {
        clientId: issue.clientId,
        area: 'issue',
        action: 'deleted',
        subjectId: issue.id,
        subjectLabel: issue.code,
        details: { title: issue.title },
    })
}

/** The clients the person may report issues for (editors: every client; viewers: their own), by name */
export async function getIssueClients(user: SessionUser): Promise<ClientOption[]> {
    if (user.clientIds !== null && !user.clientIds.length) return []
    let request = supabaseAdmin().from('clients').select('id, name').order('name').limit(1000)
    if (user.clientIds !== null) request = request.in('id', [...user.clientIds])
    return unwrap(await request, 'load your clients')
}

// ── People ────────────────────────────────────────────────────────────────────────────────────────

/** Who may be @mentioned on an issue: the team, and the client's own people */
export async function getIssuePeople(user: SessionUser, issueId: string): Promise<IssuePeople> {
    const issue = await loadIssue(user, issueId)
    return peopleOfClient(issue.clientId)
}

async function peopleOfClient(clientId: string): Promise<IssuePeople> {
    const db = supabaseAdmin()
    const [team, members] = await Promise.all([
        db.from('profiles').select('id, display_name').in('role', ['editor', 'admin']).order('display_name').limit(500),
        db
            .from('client_members')
            .select('user_id, profile:profiles(display_name, role)')
            .eq('client_id', clientId)
            .limit(500),
    ])
    return {
        team: unwrap(team, 'load the team').map((p) => ({ id: p.id, name: p.display_name })),
        client: unwrap(members, 'load the client’s people')
            .map((m) => m as unknown as { user_id: string; profile: { display_name: string; role: string } | null })
            .filter((m) => m.profile?.role === 'viewer')
            .map((m) => ({ id: m.user_id, name: m.profile!.display_name }))
            .sort((a, b) => a.name.localeCompare(b.name)),
    }
}

// ── Comments ──────────────────────────────────────────────────────────────────────────────────────

interface CommentRow {
    id: string
    author_id: string | null
    body: string
    created_at: string
    author: { display_name: string } | null
    attachments: AttachmentRow[]
}

const COMMENT_SELECT =
    'id, author_id, body, created_at, author:profiles(display_name), attachments:client_issue_attachments(id, file_name, size_bytes, uploaded_by, created_at, uploader:profiles(display_name))'

const mapComment = (row: CommentRow): IssueComment => ({
    id: row.id,
    authorId: row.author_id,
    authorName: row.author?.display_name ?? null,
    body: row.body,
    createdAt: new Date(row.created_at),
    attachments: row.attachments.map(mapAttachment).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
})

export async function getIssueComments(user: SessionUser, issueId: string): Promise<IssueComment[]> {
    await loadIssue(user, issueId)
    return unwrap(
        await supabaseAdmin()
            .from('client_issue_comments')
            .select(COMMENT_SELECT)
            .eq('issue_id', issueId)
            .order('created_at')
            .limit(500),
        'load the comments',
    ).map((row) => mapComment(row as unknown as CommentRow))
}

export async function addIssueComment(
    user: SessionUser,
    issueId: string,
    input: AddIssueCommentInput,
): Promise<IssueComment> {
    const issue = await loadIssue(user, issueId)
    // The comment and its files (already uploaded and checked) in one transaction
    const commentId = unwrap(
        await supabaseAdmin().rpc('add_client_issue_comment', {
            p_issue_id: issueId,
            p_author_id: user.id,
            p_body: input.body,
            p_attachment_ids: input.attachmentIds,
        }),
        'add the comment',
    )
    const row = unwrap(
        await supabaseAdmin().from('client_issue_comments').select(COMMENT_SELECT).eq('id', commentId).single(),
        'load the comment',
    )
    const files = input.attachmentIds.length
    const people = await peopleOfClient(issue.clientId)
    await recordActivity(user, {
        clientId: issue.clientId,
        area: 'issue',
        action: 'commented',
        subjectId: issue.id,
        subjectLabel: issue.code,
        details: {
            excerpt: input.body ? commentExcerpt(input.body) : undefined,
            files: files || undefined,
            title: issue.title,
        },
        mentions: findMentions(input.body, [...people.team, ...people.client]).filter((id) => id !== user.id),
        sharedWithClient: true,
    })
    return mapComment(row as unknown as CommentRow)
}

/** A comment is removed by its author, or by an administrator */
export async function deleteIssueComment(user: SessionUser, issueId: string, commentId: string) {
    await loadIssue(user, issueId)
    const comment = unwrapMaybe(
        await supabaseAdmin()
            .from('client_issue_comments')
            .select('id, author_id')
            .eq('id', commentId)
            .eq('issue_id', issueId)
            .maybeSingle(),
        'find the comment',
    )
    if (!comment) throw new NotFoundError('That comment doesn’t exist any more.', 'COMMENT_NOT_FOUND')
    if (comment.author_id !== user.id && user.role !== 'admin') {
        throw new ForbiddenError('Only the person who wrote a comment can remove it.', 'NOT_COMMENT_AUTHOR')
    }
    const files = unwrap(
        await supabaseAdmin().from('client_issue_attachments').select('storage_path').eq('comment_id', commentId),
        'find the comment’s files',
    )
    // The rows go with the comment (cascade); the stored files are removed here
    check(await supabaseAdmin().from('client_issue_comments').delete().eq('id', commentId), 'remove the comment')
    if (files.length) await removeClientFiles(files.map((f) => f.storage_path))
}

// ── Attachments ───────────────────────────────────────────────────────────────────────────────────

interface AttachmentRow {
    id: string
    file_name: string
    size_bytes: number
    uploaded_by: string | null
    created_at: string
    uploader: { display_name: string } | null
}

const ATTACHMENT_SELECT = 'id, file_name, size_bytes, uploaded_by, created_at, uploader:profiles(display_name)'

const mapAttachment = (row: AttachmentRow): IssueAttachment => ({
    id: row.id,
    fileName: row.file_name,
    sizeBytes: row.size_bytes,
    uploadedById: row.uploaded_by,
    uploadedByName: row.uploader?.display_name ?? null,
    createdAt: new Date(row.created_at),
})

/** <client>/issues/<issue>/<object id>-<safe name>: the one place an issue's files go */
const attachmentPath = (issue: ClientIssue, objectId: string, fileName: string) =>
    `${issue.clientId}/issues/${issue.id}/${objectId}-${toSafeSegment(fileName)}`

/** The issue's own files (those sent in a comment come with the comment) */
export async function getIssueAttachments(user: SessionUser, issueId: string): Promise<IssueAttachment[]> {
    await loadIssue(user, issueId)
    return unwrap(
        await supabaseAdmin()
            .from('client_issue_attachments')
            .select(ATTACHMENT_SELECT)
            .eq('issue_id', issueId)
            .is('comment_id', null)
            .order('created_at')
            .limit(200),
        'load the attachments',
    ).map((row) => mapAttachment(row as unknown as AttachmentRow))
}

/** Step 1: a one-time upload link for a path the server chooses */
export async function prepareIssueAttachment(
    user: SessionUser,
    issueId: string,
    input: PrepareIssueAttachmentInput,
): Promise<PreparedIssueAttachment> {
    const issue = await loadIssue(user, issueId)
    const storagePath = attachmentPath(issue, randomUUID(), input.fileName)
    return { storagePath, uploadUrl: await createClientFileUploadUrl(storagePath) }
}

/**
 * Step 2: reads the stored bytes back and checks them (no secrets in text or zipped text, no browser
 * traces) before keeping the attachment. A refused upload is removed.
 */
export async function confirmIssueAttachment(
    user: SessionUser,
    issueId: string,
    input: ConfirmIssueAttachmentInput,
): Promise<IssueAttachment> {
    const issue = await loadIssue(user, issueId)
    const [prefix, suffix] = attachmentPath(issue, '\0', input.fileName).split('\0')
    const objectId =
        input.storagePath.startsWith(prefix) && input.storagePath.endsWith(suffix)
            ? input.storagePath.slice(prefix.length, input.storagePath.length - suffix.length)
            : ''
    if (!isUuid(objectId)) throw new DataError('That upload isn’t for this issue.', 'INVALID_FILE')
    const reused = unwrapMaybe(
        await supabaseAdmin()
            .from('client_issue_attachments')
            .select('id')
            .eq('storage_path', input.storagePath)
            .maybeSingle(),
        'check the upload',
    )
    if (reused) throw new ConflictError('That upload was already saved.', 'UPLOAD_SAVED')

    const bytes = await downloadClientFile(input.storagePath)
    if (!bytes) throw new DataError('The upload didn’t arrive. Please try again.', 'UPLOAD_MISSING')
    const reject = async (reason: string) => {
        await removeClientFiles([input.storagePath])
        return new DataError(reason, 'FILE_REFUSED')
    }
    if (!bytes.length) throw await reject('That file is empty.')
    if (bytes.length > MAX_ISSUE_ATTACHMENT_BYTES) throw await reject('That file is too big. The limit is 25 MB.')
    const inspection = inspectUpload(input.fileName, bytes, {
        inSync: false,
        inflate: (data) => new Uint8Array(inflateRawSync(data)),
    })
    if (!inspection.ok) throw await reject(`${input.fileName} wasn’t attached. ${inspection.reasons.join(' ')}`)
    if (/\.har$/i.test(input.fileName)) {
        throw await reject(
            'Browser traces (HAR files) hold sign-in tokens, so they can’t be attached. Send a screenshot instead.',
        )
    }

    const { data, error } = await supabaseAdmin()
        .from('client_issue_attachments')
        .insert({
            issue_id: issueId,
            storage_path: input.storagePath,
            file_name: input.fileName,
            size_bytes: bytes.length,
            content_kind: inspection.contentKind,
            uploaded_by: user.id,
        })
        .select(ATTACHMENT_SELECT)
        .single()
    if (error) {
        await removeClientFiles([input.storagePath])
        throw toAppError(error, 'attach the file')
    }
    if (!input.forComment)
        await recordActivity(user, {
            clientId: issue.clientId,
            area: 'issue',
            action: 'attached',
            subjectId: issue.id,
            subjectLabel: issue.code,
            details: { name: input.fileName, title: issue.title },
            sharedWithClient: true,
        })
    return mapAttachment(data as unknown as AttachmentRow)
}

async function loadAttachment(issueId: string, attachmentId: string) {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_issue_attachments')
            .select('id, storage_path, file_name, uploaded_by')
            .eq('id', attachmentId)
            .eq('issue_id', issueId)
            .maybeSingle(),
        'find the attachment',
    )
    if (!row) throw new NotFoundError('That attachment doesn’t exist any more.', 'ATTACHMENT_NOT_FOUND')
    return row
}

/** A short-lived link that downloads the attachment */
export async function getIssueAttachmentDownload(user: SessionUser, issueId: string, attachmentId: string) {
    await loadIssue(user, issueId)
    const attachment = await loadAttachment(issueId, attachmentId)
    return {
        url: await getClientFileDownloadUrl(attachment.storage_path, attachment.file_name),
        fileName: attachment.file_name,
    }
}

/** Removed by whoever attached it, or the team */
export async function deleteIssueAttachment(user: SessionUser, issueId: string, attachmentId: string) {
    await loadIssue(user, issueId)
    const attachment = await loadAttachment(issueId, attachmentId)
    if (attachment.uploaded_by !== user.id && !isTeam(user)) {
        throw new ForbiddenError('Only the person who attached a file, or the team, can remove it.', 'NOT_UPLOADER')
    }
    check(await supabaseAdmin().from('client_issue_attachments').delete().eq('id', attachmentId), 'remove the file')
    await removeClientFiles([attachment.storage_path])
}

// ── Activity ──────────────────────────────────────────────────────────────────────────────────────

/** The issue's history (everything about an issue is shared with the client) */
export async function getIssueActivity(user: SessionUser, issueId: string): Promise<ActivityEntry[]> {
    const issue = await loadIssue(user, issueId)
    return getSubjectActivity(user, issue.clientId, issue.id, true)
}
