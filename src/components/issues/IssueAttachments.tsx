'use client'

import { useState } from 'react'
import Button from '@/components/ui/Button'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import { DeleteIcon, DownloadIcon } from '@/configs/icons.config'
import { apiDeleteIssueAttachment, getIssueAttachmentDownloadHref, useSWRIssueAttachments } from '@/services/issues'
import { formatBytes } from '@/utils/clientFiles'
import { formatDate } from '@/utils/dates'
import useSession from '@/utils/hooks/useSession'
import type { IssueAttachment } from '@/@types/issues/ClientIssue'

interface IssueAttachmentsProps {
    issueId: string
    /** After a file is removed (the count, and the activity) */
    onChanged: () => void
}

/**
 * Files attached to the issue itself rather than to a comment (from before comments carried files). New
 * screenshots and files go in comments, so this shows nothing unless the issue has some. Whoever attached a file,
 * or the team, removes it.
 */
export default function IssueAttachments({ issueId, onChanged }: IssueAttachmentsProps) {
    const { user, can } = useSession()
    const attachments = useSWRIssueAttachments(issueId)
    const [removing, setRemoving] = useState<IssueAttachment | null>(null)
    const [busy, setBusy] = useState(false)

    if (!attachments.data?.length) return null

    const remove = async (attachment: IssueAttachment) => {
        setBusy(true)
        try {
            await apiDeleteIssueAttachment(issueId, attachment.id)
            await attachments.mutate((current) => current?.filter((a) => a.id !== attachment.id), {
                revalidate: false,
            })
            toastSuccess(`${attachment.fileName} removed.`)
            onChanged()
        } catch (error) {
            toastError(`${attachment.fileName} couldn’t be removed.`, error)
        } finally {
            setBusy(false)
            setRemoving(null)
        }
    }

    return (
        <section className="mt-6" aria-label="Files">
            <h6 className="mb-2">Files</h6>
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {attachments.data.map((attachment) => (
                    <li key={attachment.id} className="flex items-center gap-3 py-2.5">
                        <FileTypeIcon path={attachment.fileName} size="sm" />
                        <div className="min-w-0 flex-1">
                            <a
                                href={getIssueAttachmentDownloadHref(issueId, attachment.id)}
                                className="block truncate text-sm font-semibold text-gray-900 hover:text-primary hover:underline dark:text-gray-100"
                            >
                                {attachment.fileName}
                            </a>
                            <p className="text-xs text-gray-500">
                                {formatBytes(attachment.sizeBytes)} · {attachment.uploadedByName ?? 'Former user'} ·{' '}
                                {formatDate(attachment.createdAt)}
                            </p>
                        </div>
                        <Button
                            size="xs"
                            variant="plain"
                            icon={<DownloadIcon />}
                            aria-label={`Download ${attachment.fileName}`}
                            title="Download"
                            onClick={() =>
                                window.location.assign(getIssueAttachmentDownloadHref(issueId, attachment.id))
                            }
                        />
                        {(attachment.uploadedById === user?.id || can('clients.manage')) && (
                            <Button
                                size="xs"
                                variant="plain"
                                icon={<DeleteIcon />}
                                aria-label={`Remove ${attachment.fileName}`}
                                title="Remove"
                                onClick={() => setRemoving(attachment)}
                            />
                        )}
                    </li>
                ))}
            </ul>
            <ConfirmDialog
                isOpen={!!removing}
                onClose={() => setRemoving(null)}
                type="danger"
                title={`Remove ${removing?.fileName ?? 'this file'}?`}
                confirmText="Remove"
                loading={busy}
                onConfirm={() => removing && void remove(removing)}
            >
                The file is deleted for good, for the team and the client.
            </ConfirmDialog>
        </section>
    )
}
