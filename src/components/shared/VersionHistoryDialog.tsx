'use client'

import { useState, type ReactNode } from 'react'
import Dialog from '@/components/ui/Dialog'
import Button from '@/components/ui/Button'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import Loading from '@/components/shared/Loading'
import ErrorState from '@/components/shared/ErrorState'
import { RestoreIcon } from '@/configs/icons.config'
import { formatDateTime } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import classNames from '@/utils/classNames'

export interface VersionEntry {
    id: string
    version: number
    createdAt: Date
    savedByName: string | null
}

interface VersionHistoryDialogProps<T extends VersionEntry> {
    isOpen: boolean
    onClose: () => void
    title?: ReactNode
    versions: T[] | undefined
    loading: boolean
    error?: unknown
    onRetry: () => void
    currentVersion: number
    /** What the selected version holds */
    renderVersion: (version: T) => ReactNode
    /** A line under each version in the list (e.g. its note) */
    describe?: (version: T) => ReactNode
    /** Restores the version (as a new version); omit for read-only history */
    onRestore?: (version: T) => Promise<void>
    /** Why restoring is blocked right now (e.g. unsaved changes, a frozen build) */
    restoreBlockedReason?: string
}

/**
 * Every saved version of something versioned (instructions, decisions, files): pick one to see it, and
 * restore it as a new version. History is never rewritten.
 */
export default function VersionHistoryDialog<T extends VersionEntry>({
    isOpen,
    onClose,
    title = 'Version history',
    versions,
    loading,
    error,
    onRetry,
    currentVersion,
    renderVersion,
    describe,
    onRestore,
    restoreBlockedReason,
}: VersionHistoryDialogProps<T>) {
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [restoring, setRestoring] = useState(false)
    const list = versions ?? []
    const selected = list.find((v) => v.id === selectedId) ?? list[0]

    const restore = async () => {
        if (!selected || !onRestore) return
        setRestoring(true)
        try {
            await onRestore(selected)
            toastSuccess(`Version ${selected.version} restored as a new version.`)
            onClose()
        } catch (e) {
            toastError(`Couldn’t restore that version. ${tryGetErrorMessage(e)}`)
        } finally {
            setRestoring(false)
        }
    }

    return (
        <Dialog isOpen={isOpen} onClose={onClose} onRequestClose={onClose} width={1000}>
            <h5 className="mb-4">{title}</h5>
            {error ? (
                <ErrorState message={tryGetErrorMessage(error)} onRetry={onRetry} />
            ) : (
                <Loading loading={loading} message="Loading versions…">
                    <div className="grid gap-4 md:grid-cols-[240px_1fr]">
                        <ul className="max-h-[60vh] space-y-1 overflow-y-auto" aria-label="Versions">
                            {list.map((entry) => (
                                <li key={entry.id}>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedId(entry.id)}
                                        aria-pressed={selected?.id === entry.id}
                                        className={classNames(
                                            'w-full rounded-lg px-3 py-2 text-left text-sm',
                                            selected?.id === entry.id
                                                ? 'bg-primary-subtle text-primary'
                                                : 'hover:bg-gray-100 dark:hover:bg-gray-700',
                                        )}
                                    >
                                        <span className="block font-semibold">
                                            Version {entry.version}
                                            {entry.version === currentVersion && ' (current)'}
                                        </span>
                                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                                            {formatDateTime(entry.createdAt)}
                                            {entry.savedByName && ` · ${entry.savedByName}`}
                                        </span>
                                        {describe && (
                                            <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                                                {describe(entry)}
                                            </span>
                                        )}
                                    </button>
                                </li>
                            ))}
                        </ul>
                        <div className="max-h-[60vh] min-w-0 overflow-y-auto rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                            {selected ? (
                                renderVersion(selected)
                            ) : (
                                <p className="text-sm text-gray-500 dark:text-gray-400">No versions yet.</p>
                            )}
                        </div>
                    </div>
                </Loading>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                {onRestore && restoreBlockedReason && (
                    <span className="mr-auto text-xs text-warning">{restoreBlockedReason}</span>
                )}
                <Button onClick={onClose}>Close</Button>
                {onRestore && (
                    <Button
                        variant="solid"
                        icon={<RestoreIcon />}
                        disabled={!selected || selected.version === currentVersion || !!restoreBlockedReason}
                        loading={restoring}
                        onClick={() => void restore()}
                    >
                        Restore this version
                    </Button>
                )}
            </div>
        </Dialog>
    )
}
