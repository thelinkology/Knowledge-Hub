'use client'

import {
    useEffect,
    useId,
    useRef,
    useState,
    type ChangeEvent,
    type ClipboardEvent,
    type DragEvent,
    type KeyboardEvent,
} from 'react'
import dayjs from 'dayjs'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import UserAvatar from '@/components/shared/UserAvatar'
import MentionText from '@/components/shared/MentionText'
import MentionTextarea from '@/components/shared/MentionTextarea'
import { AttachmentIcon, CloseIcon, DeleteIcon, DownloadIcon, SubmitIcon } from '@/configs/icons.config'
import { filePreviewKind, formatBytes } from '@/utils/clientFiles'
import { formatDate, formatDateTime } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import { isAdminRole } from '@/@types/auth/Roles'
import classNames from '@/utils/classNames'
import useSession from '@/utils/hooks/useSession'
import type { MentionPerson } from '@/utils/mentions'

/** A file sent with a comment; `href` downloads it (and shows an image when there is no `previewUrl`) */
export interface ThreadFile {
    id: string
    fileName: string
    sizeBytes: number
    href: string
    /** A direct link that shows an image (thumbnail and large view); `href` is used if it fails */
    previewUrl?: string | null
}

export interface ThreadComment {
    id: string
    authorId: string | null
    authorName: string | null
    /** May be empty when the comment is only files */
    body: string
    createdAt: Date
    files?: ThreadFile[]
}

interface CommentThreadProps {
    /** undefined while loading */
    comments: ThreadComment[] | undefined
    error?: unknown
    onRetry: () => void
    canComment: boolean
    /** Who may be @mentioned (their mentions show in bold, and are suggested while typing) */
    people: readonly MentionPerson[]
    /** Sends a comment (and its files, when `files` is set); throws to keep the draft */
    onSend: (body: string, files: File[]) => Promise<void>
    onRemove: (comment: ThreadComment) => Promise<void>
    /** A heading over the thread ("Comments (3)"); none when the thread sits under its own tab */
    heading?: string
    /** Comments may carry files: pasted screenshots, dropped or picked files */
    files?: { maxFiles: number; maxBytes: number }
}

interface PendingFile {
    key: string
    file: File
    /** An object URL for an image's preview */
    preview: string | null
}

const isImage = (name: string) => filePreviewKind(name, 'binary', 0) === 'image'

/** A pasted screenshot arrives as "image.png": give it a name that says when it was taken */
function namePasted(file: File, index: number) {
    if (file.name && file.name !== 'image.png') return file
    const extension = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'
    const stamp = dayjs().format('YYYY-MM-DD-HHmmss')
    return new File([file], `screenshot-${stamp}${index ? `-${index + 1}` : ''}.${extension}`, { type: file.type })
}

/**
 * A comment thread, oldest first: author, date, the text with @mentions in bold, any screenshots and files, and a
 * box for the next one (Ctrl+Enter sends; "@" suggests people). With `files`, a screenshot can be pasted straight
 * into the box, dropped on it or picked; images show as previews. Comments are removed by their author or an
 * administrator. Used by task cards and issues.
 */
export default function CommentThread({
    comments,
    error,
    onRetry,
    canComment,
    people,
    onSend,
    onRemove,
    heading,
    files,
}: CommentThreadProps) {
    const id = useId()
    const { user } = useSession()
    const picker = useRef<HTMLInputElement | null>(null)
    const [draft, setDraft] = useState('')
    const [pending, setPending] = useState<PendingFile[]>([])
    const [dragging, setDragging] = useState(false)
    const [sending, setSending] = useState(false)
    const [viewing, setViewing] = useState<ThreadFile | null>(null)
    const [removing, setRemoving] = useState<ThreadComment | null>(null)
    const [busy, setBusy] = useState(false)

    // Previews are object URLs: let them go when the thread goes
    const previews = useRef<PendingFile[]>([])
    useEffect(() => {
        previews.current = pending
    }, [pending])
    useEffect(() => () => previews.current.forEach((p) => p.preview && URL.revokeObjectURL(p.preview)), [])

    const addFiles = (added: File[]) => {
        if (!files || !added.length) return
        const room = files.maxFiles - pending.length
        if (added.length > room) toastError(`A comment can carry ${files.maxFiles} files at most.`)
        const accepted: PendingFile[] = []
        added.slice(0, Math.max(room, 0)).forEach((raw, index) => {
            const file = namePasted(raw, index)
            if (file.size > files.maxBytes) {
                toastError(`${file.name} is too big. The limit is ${formatBytes(files.maxBytes)}.`)
                return
            }
            if (!file.size) {
                toastError(`${file.name} is empty.`)
                return
            }
            accepted.push({
                key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
                file,
                preview: isImage(file.name) ? URL.createObjectURL(file) : null,
            })
        })
        setPending((current) => [...current, ...accepted])
    }

    const dropPending = (key: string) =>
        setPending((current) => {
            const gone = current.find((p) => p.key === key)
            if (gone?.preview) URL.revokeObjectURL(gone.preview)
            return current.filter((p) => p.key !== key)
        })

    const canSend = (!!draft.trim() || pending.length > 0) && !sending

    const send = async () => {
        if (!canSend) return
        setSending(true)
        try {
            await onSend(
                draft,
                pending.map((p) => p.file),
            )
            pending.forEach((p) => p.preview && URL.revokeObjectURL(p.preview))
            setPending([])
            setDraft('')
        } catch (failure) {
            toastError('The comment couldn’t be added.', failure)
        } finally {
            setSending(false)
        }
    }

    const remove = async (comment: ThreadComment) => {
        setBusy(true)
        try {
            await onRemove(comment)
            toastSuccess('Comment removed.')
            setRemoving(null)
        } catch (failure) {
            toastError('The comment couldn’t be removed.', failure)
        } finally {
            setBusy(false)
        }
    }

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            void send()
        }
    }

    const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
        const pasted = [...event.clipboardData.files]
        if (!files || !pasted.length) return
        // Cells copied from a spreadsheet also carry a picture of them: paste the text, not the picture
        if (event.clipboardData.types.includes('text/plain')) return
        event.preventDefault()
        addFiles(pasted)
    }

    const dragProps = files
        ? {
              onDragOver: (event: DragEvent) => {
                  if (!event.dataTransfer.types.includes('Files')) return
                  event.preventDefault()
                  setDragging(true)
              },
              onDragLeave: () => setDragging(false),
              onDrop: (event: DragEvent) => {
                  if (!event.dataTransfer.files.length) return
                  event.preventDefault()
                  setDragging(false)
                  addFiles([...event.dataTransfer.files])
              },
          }
        : {}

    return (
        <section aria-labelledby={heading ? `${id}-heading` : undefined} aria-label={heading ? undefined : 'Comments'}>
            {heading && (
                <h6 id={`${id}-heading`} className="mb-3 border-b border-gray-200 pb-2 dark:border-gray-700">
                    {heading}
                    {comments?.length ? ` (${comments.length})` : ''}
                </h6>
            )}
            {error && !comments ? (
                <ErrorState message={tryGetErrorMessage(error)} onRetry={onRetry} />
            ) : (
                <Loading loading={!comments} message="Loading comments…">
                    <ul className="mb-4 space-y-5">
                        {comments?.map((comment) => (
                            <li key={comment.id} className="group flex gap-3">
                                <UserAvatar
                                    userId={comment.authorId ?? comment.id}
                                    name={comment.authorName ?? '?'}
                                    size={34}
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm">
                                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                                            {comment.authorName ?? 'Former user'}
                                        </span>
                                        <span className="text-gray-400"> | </span>
                                        <span
                                            className="text-gray-500 dark:text-gray-400"
                                            title={formatDateTime(comment.createdAt)}
                                        >
                                            {formatDate(comment.createdAt)}
                                        </span>
                                    </p>
                                    {comment.body && (
                                        <MentionText
                                            text={comment.body}
                                            people={people}
                                            className="mt-1 text-gray-600 dark:text-gray-300"
                                        />
                                    )}
                                    {!!comment.files?.length && <SentFiles files={comment.files} onView={setViewing} />}
                                </div>
                                {canComment && (comment.authorId === user?.id || isAdminRole(user?.role)) && (
                                    <Button
                                        size="xs"
                                        variant="plain"
                                        icon={<DeleteIcon />}
                                        aria-label="Remove this comment"
                                        title="Remove"
                                        className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                                        onClick={() => setRemoving(comment)}
                                    />
                                )}
                            </li>
                        ))}
                        {comments?.length === 0 && (
                            <li className="text-sm text-gray-500 dark:text-gray-400">No comments yet.</li>
                        )}
                    </ul>
                </Loading>
            )}
            {canComment && (
                <div className="flex gap-3">
                    {user && <UserAvatar userId={user.id} name={user.name} size={34} />}
                    <div
                        className={classNames(
                            'flex-1 rounded-xl border border-gray-200 bg-gray-50 transition focus-within:border-primary focus-within:bg-white dark:border-gray-700 dark:bg-gray-900 dark:focus-within:border-primary dark:focus-within:bg-gray-900',
                            dragging && 'border-dashed border-primary bg-primary-subtle',
                        )}
                        {...dragProps}
                    >
                        <label htmlFor={`${id}-new`} className="sr-only">
                            Write a comment
                        </label>
                        <MentionTextarea
                            id={`${id}-new`}
                            rows={3}
                            maxLength={5000}
                            value={draft}
                            onChange={setDraft}
                            onKeyDown={onKeyDown}
                            onPaste={onPaste}
                            people={people}
                            placeholder={
                                files
                                    ? 'Write a comment… Type @ to mention someone, paste a screenshot. (Ctrl+Enter sends)'
                                    : 'Write a comment… Type @ to mention someone. (Ctrl+Enter sends)'
                            }
                            className="block w-full resize-y bg-transparent p-3 text-sm outline-none"
                        />
                        {pending.length > 0 && (
                            <ul className="flex flex-wrap gap-2 px-3 pb-1" aria-label="Files to send">
                                {pending.map((p) => (
                                    <li key={p.key} className="relative">
                                        {p.preview ? (
                                            <img
                                                src={p.preview}
                                                alt={p.file.name}
                                                className="h-20 w-28 rounded-lg border border-gray-200 object-cover dark:border-gray-700"
                                            />
                                        ) : (
                                            <span className="flex h-20 w-40 flex-col justify-center gap-0.5 rounded-lg border border-gray-200 bg-white px-3 text-xs dark:border-gray-700 dark:bg-gray-900">
                                                <span className="truncate font-semibold">{p.file.name}</span>
                                                <span className="text-gray-500">{formatBytes(p.file.size)}</span>
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            aria-label={`Don’t send ${p.file.name}`}
                                            title="Remove"
                                            disabled={sending}
                                            onClick={() => dropPending(p.key)}
                                            className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-gray-900 text-sm text-white shadow hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-primary dark:bg-gray-100 dark:text-gray-900"
                                        >
                                            <CloseIcon aria-hidden />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="flex items-center justify-between gap-2 px-2 pb-2">
                            {files ? (
                                <>
                                    <input
                                        ref={picker}
                                        type="file"
                                        multiple
                                        className="sr-only"
                                        tabIndex={-1}
                                        aria-hidden
                                        onChange={(event: ChangeEvent<HTMLInputElement>) => {
                                            addFiles([...(event.target.files ?? [])])
                                            event.target.value = ''
                                        }}
                                    />
                                    <Button
                                        size="xs"
                                        variant="plain"
                                        icon={<AttachmentIcon />}
                                        disabled={sending || pending.length >= files.maxFiles}
                                        onClick={() => picker.current?.click()}
                                    >
                                        Attach
                                    </Button>
                                </>
                            ) : (
                                <span />
                            )}
                            <Button
                                size="xs"
                                variant="plain"
                                icon={<SubmitIcon />}
                                iconAlignment="end"
                                loading={sending}
                                disabled={!canSend}
                                onClick={() => void send()}
                                className="text-primary"
                            >
                                Send
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            <Dialog
                isOpen={!!viewing}
                onClose={() => setViewing(null)}
                onRequestClose={() => setViewing(null)}
                width={1100}
            >
                {viewing && (
                    <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-3 pr-8">
                            <h5 className="truncate">{viewing.fileName}</h5>
                            <a
                                href={viewing.href}
                                className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline"
                            >
                                <DownloadIcon aria-hidden /> Download
                            </a>
                        </div>
                        <FileImage
                            file={viewing}
                            className="mx-auto max-h-[75vh] max-w-full rounded-xl object-contain"
                        />
                    </div>
                )}
            </Dialog>
            <ConfirmDialog
                isOpen={!!removing}
                onClose={() => setRemoving(null)}
                type="danger"
                title="Remove this comment?"
                confirmText="Remove"
                loading={busy}
                onConfirm={() => removing && void remove(removing)}
            >
                {removing?.files?.length
                    ? `The comment and its ${removing.files.length === 1 ? 'file are' : `${removing.files.length} files are`} deleted for good, for everyone who can see it.`
                    : 'The comment is deleted for good, for everyone who can see it.'}
            </ConfirmDialog>
        </section>
    )
}

/** A sent comment's files: images as thumbnails that open large, other files as a download chip */
function SentFiles({ files, onView }: { files: ThreadFile[]; onView: (file: ThreadFile) => void }) {
    return (
        <ul className="mt-2 flex flex-wrap gap-2">
            {files.map((file) =>
                isImage(file.fileName) ? (
                    <li key={file.id}>
                        <button
                            type="button"
                            onClick={() => onView(file)}
                            aria-label={`Open ${file.fileName}`}
                            className="block overflow-hidden rounded-lg border border-gray-200 transition hover:border-primary focus-visible:outline-2 focus-visible:outline-primary dark:border-gray-700"
                        >
                            <FileImage
                                file={file}
                                loading="lazy"
                                className="h-32 max-w-[16rem] bg-gray-50 object-contain dark:bg-gray-800"
                            />
                        </button>
                    </li>
                ) : (
                    <li key={file.id}>
                        <a
                            href={file.href}
                            className="flex max-w-xs items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm hover:border-primary dark:border-gray-700"
                        >
                            <AttachmentIcon aria-hidden className="shrink-0 text-gray-400" />
                            <span className="min-w-0">
                                <span className="block truncate font-semibold text-gray-900 dark:text-gray-100">
                                    {file.fileName}
                                </span>
                                <span className="block text-xs text-gray-500">{formatBytes(file.sizeBytes)}</span>
                            </span>
                        </a>
                    </li>
                ),
            )}
        </ul>
    )
}

/** An image file, from its preview link when it has one (falling back to the download link if that fails) */
function FileImage({ file, className, loading }: { file: ThreadFile; className: string; loading?: 'lazy' }) {
    const [failed, setFailed] = useState<string | null>(null)
    const src = file.previewUrl && failed !== file.previewUrl ? file.previewUrl : file.href
    return (
        <img
            src={src}
            alt={file.fileName}
            loading={loading}
            onError={() => {
                if (src !== file.href) setFailed(src)
            }}
            className={className}
        />
    )
}
