'use client'

import { useEffect, useRef, useState } from 'react'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import Loading from '@/components/shared/Loading'
import ErrorState from '@/components/shared/ErrorState'
import MarkdownContent from '@/components/shared/MarkdownContent'
import { DownloadIcon, ExitFullScreenIcon, FullScreenIcon } from '@/configs/icons.config'
import { getClientFileDownloadHref, useSWRClientFilePreview } from '@/services/clientFiles'
import { filePreviewKind, formatBytes } from '@/utils/clientFiles'
import { tryGetErrorMessage } from '@/utils/errors'
import classNames from '@/utils/classNames'
import type { ClientFile } from '@/@types/clientFiles/ClientWorkspace'

interface FilePreviewDialogProps {
    clientId: string
    file: ClientFile
    onClose: () => void
}

/**
 * A file's current version, opened in place: Markdown rendered as readers see it, HTML pages (mock-ups,
 * documentation) in a sandboxed frame, other text as-is, and images. Anything else offers the download.
 */
export default function FilePreviewDialog({ clientId, file, onClose }: FilePreviewDialogProps) {
    const kind = filePreviewKind(file.path, file.contentKind, file.sizeBytes)
    const textual = kind === 'markdown' || kind === 'html' || kind === 'text'
    const preview = useSWRClientFilePreview(clientId, textual ? file.id : null)
    const downloadHref = getClientFileDownloadHref(clientId, file.id)
    // Full screen is the browser's own (Escape leaves it); the preview panel fills the screen
    const panel = useRef<HTMLDivElement>(null)
    const [fullScreen, setFullScreen] = useState(false)
    const canFullScreen = typeof document !== 'undefined' && document.fullscreenEnabled
    useEffect(() => {
        const sync = () => setFullScreen(document.fullscreenElement === panel.current)
        document.addEventListener('fullscreenchange', sync)
        return () => document.removeEventListener('fullscreenchange', sync)
    }, [])
    const toggleFullScreen = () =>
        void (document.fullscreenElement ? document.exitFullscreen() : panel.current?.requestFullscreen())
    const height = fullScreen ? 'h-full' : 'h-[70vh]'

    const body = () => {
        if (kind === 'image') {
            return (
                <img
                    src={downloadHref}
                    alt={file.path}
                    className={classNames(
                        'mx-auto max-w-full rounded-xl object-contain',
                        fullScreen ? 'h-full' : 'max-h-[70vh]',
                    )}
                />
            )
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
                    <iframe
                        title={file.path}
                        srcDoc={data.text}
                        sandbox="allow-scripts"
                        className={classNames(
                            'w-full rounded-xl border border-gray-200 bg-white dark:border-gray-700',
                            height,
                        )}
                    />
                ) : data?.kind === 'markdown' ? (
                    <div
                        className={classNames(
                            'overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900',
                            height,
                        )}
                    >
                        <MarkdownContent internalLinks={false}>{data.text}</MarkdownContent>
                    </div>
                ) : data ? (
                    <pre
                        className={classNames(
                            'overflow-auto rounded-xl border border-gray-200 bg-gray-50 p-4 text-xs leading-relaxed whitespace-pre dark:border-gray-700 dark:bg-gray-800',
                            height,
                        )}
                    >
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
                <span className="flex items-center gap-2">
                    {canFullScreen && (
                        <Button size="sm" icon={<FullScreenIcon />} onClick={toggleFullScreen}>
                            Full screen
                        </Button>
                    )}
                    {/* A plain link: the route answers with a redirect to a short-lived download URL */}
                    <a
                        href={downloadHref}
                        className="inline-flex h-9 items-center gap-1 rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold text-gray-600 hover:border-primary hover:text-primary dark:border-gray-700 dark:bg-gray-700 dark:text-gray-100 dark:hover:border-white"
                    >
                        <DownloadIcon className="text-lg" aria-hidden /> Download
                    </a>
                </span>
            </div>
            <div
                ref={panel}
                className={classNames(fullScreen && 'flex h-screen flex-col gap-3 bg-white p-4 dark:bg-gray-900')}
            >
                {fullScreen && (
                    <div className="flex items-center justify-between gap-3">
                        <code className="truncate text-sm">{file.path}</code>
                        <Button size="sm" icon={<ExitFullScreenIcon />} onClick={toggleFullScreen}>
                            Exit full screen (Esc)
                        </Button>
                    </div>
                )}
                <div className={classNames(fullScreen && 'min-h-0 flex-1')}>{body()}</div>
            </div>
        </Dialog>
    )
}
