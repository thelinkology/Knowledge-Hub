'use client'

import Dialog from '@/components/ui/Dialog'
import Loading from '@/components/shared/Loading'
import ErrorState from '@/components/shared/ErrorState'
import MarkdownContent from '@/components/shared/MarkdownContent'
import { DownloadIcon } from '@/configs/icons.config'
import { getClientFileDownloadHref, useSWRClientFilePreview } from '@/services/clientFiles'
import { filePreviewKind, formatBytes } from '@/utils/clientFiles'
import { tryGetErrorMessage } from '@/utils/errors'
import type { ClientFile } from '@/@types/clientFiles/ClientWorkspace'

interface FilePreviewDialogProps {
    clientId: string
    file: ClientFile
    onClose: () => void
}

const FRAME = 'h-[70vh] w-full rounded-xl border border-gray-200 bg-white dark:border-gray-700'

/**
 * A file's current version, opened in place: Markdown rendered as readers see it, HTML pages (mock-ups,
 * documentation) in a sandboxed frame, other text as-is, and images. Anything else offers the download.
 */
export default function FilePreviewDialog({ clientId, file, onClose }: FilePreviewDialogProps) {
    const kind = filePreviewKind(file.path, file.contentKind, file.sizeBytes)
    const textual = kind === 'markdown' || kind === 'html' || kind === 'text'
    const preview = useSWRClientFilePreview(clientId, textual ? file.id : null)
    const downloadHref = getClientFileDownloadHref(clientId, file.id)

    const body = () => {
        if (kind === 'image') {
            return <img src={downloadHref} alt={file.path} className="mx-auto max-h-[70vh] max-w-full rounded-xl" />
        }
        if (!kind) {
            return (
                <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                    {file.contentKind === 'text'
                        ? `This file is too large to preview (${formatBytes(file.sizeBytes)}). Download it to open it.`
                        : 'This kind of file can’t be previewed. Download it to open it.'}
                </p>
            )
        }
        if (preview.error) {
            return <ErrorState message={tryGetErrorMessage(preview.error)} onRetry={() => void preview.mutate()} />
        }
        const data = preview.data
        return (
            <Loading loading={!data} message="Opening the file…">
                {data?.kind === 'html' ? (
                    // No allow-same-origin: the page's scripts run (mock-up navigation) but can't reach the hub
                    <iframe title={file.path} srcDoc={data.text} sandbox="allow-scripts" className={FRAME} />
                ) : data?.kind === 'markdown' ? (
                    <div className="max-h-[70vh] overflow-y-auto rounded-xl border border-gray-200 p-5 dark:border-gray-700">
                        <MarkdownContent internalLinks={false}>{data.text}</MarkdownContent>
                    </div>
                ) : data ? (
                    <pre className="max-h-[70vh] overflow-auto rounded-xl border border-gray-200 bg-gray-50 p-4 text-xs leading-relaxed whitespace-pre dark:border-gray-700 dark:bg-gray-800">
                        {data.text}
                    </pre>
                ) : null}
            </Loading>
        )
    }

    return (
        <Dialog isOpen onClose={onClose} onRequestClose={onClose} width={1200}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 pr-8">
                <div className="min-w-0">
                    <h5 className="truncate">
                        <code>{file.path}</code>
                    </h5>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        Version {file.currentVersion} · {formatBytes(file.sizeBytes)}
                    </p>
                </div>
                {/* A plain link: the route answers with a redirect to a short-lived download URL */}
                <a
                    href={downloadHref}
                    className="inline-flex h-9 items-center gap-1 rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold text-gray-600 hover:border-primary hover:text-primary dark:border-gray-700 dark:bg-gray-700 dark:text-gray-100 dark:hover:border-white"
                >
                    <DownloadIcon className="text-lg" aria-hidden /> Download
                </a>
            </div>
            {body()}
        </Dialog>
    )
}
