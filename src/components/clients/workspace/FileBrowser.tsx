'use client'

import Tooltip from '@/components/ui/Tooltip'
import FolderTile from '@/components/shared/FolderTile'
import { LockedIcon, WarningIcon } from '@/configs/icons.config'
import ClientFileTable from '@/components/clients/workspace/ClientFileTable'
import FileActionsMenu, { type ClientFileActions } from '@/components/clients/workspace/FileActionsMenu'
import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import { fileCountLabel, fileNameOf, foldersInside, formatBytes } from '@/utils/clientFiles'
import { parentFolderOf } from '@/utils/folders'
import { fromNow } from '@/utils/dates'
import classNames from '@/utils/classNames'
import type { ClientFile } from '@/@types/clientFiles/ClientWorkspace'

export type FileBrowserView = 'grid' | 'list'

interface FileBrowserProps extends ClientFileActions {
    clientId: string
    /** Every file of the build (or the project folder) being browsed */
    files: ClientFile[]
    /** The folder being browsed, `''` = the top */
    folder: string
    /** Folders shown at the top even when empty (a build's or the project's standard folders) */
    standardFolders: readonly string[]
    view: FileBrowserView
    writable: boolean
    onOpenFolder: (folder: string) => void
}

/**
 * One folder of a client's build or project files, as a file manager shows it: its folders (click to go
 * inside), then its files, as tiles (grid) or a table (list). Clicking a file opens it; "…" has the rest.
 */
export default function FileBrowser({
    clientId,
    files,
    folder,
    standardFolders,
    view,
    writable,
    onOpenFolder,
    ...actions
}: FileBrowserProps) {
    const folders = foldersInside(files, folder, folder ? [] : standardFolders)
    const here = files.filter((f) => parentFolderOf(f.path) === folder)

    if (!folders.length && !here.length) {
        return (
            <p className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
                {writable
                    ? 'This folder is empty. Upload files here, or move files in with “Move to folder”.'
                    : 'This folder is empty.'}
            </p>
        )
    }

    if (view === 'list') {
        return (
            <ClientFileTable
                clientId={clientId}
                folders={folders}
                files={here}
                writable={writable}
                onOpenFolder={onOpenFolder}
                {...actions}
            />
        )
    }

    return (
        <div className="space-y-6">
            {folders.length > 0 && (
                <section aria-label="Folders">
                    <h6 className="mb-3">Folders</h6>
                    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {folders.map((sub) => (
                            <li key={sub.path}>
                                <FolderTile
                                    name={sub.name}
                                    meta={
                                        sub.fileCount
                                            ? `${fileCountLabel(sub.fileCount)} · ${formatBytes(sub.sizeBytes)}`
                                            : 'Empty'
                                    }
                                    onOpen={() => onOpenFolder(sub.path)}
                                />
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            {here.length > 0 && (
                <section aria-label="Files">
                    <h6 className="mb-3">Files</h6>
                    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {here.map((file) => {
                            const deleted = !!file.deletedAt
                            return (
                                <li key={file.id}>
                                    <div
                                        className={classNames(
                                            'flex h-full items-center rounded-2xl border border-gray-200 bg-white transition hover:border-primary hover:shadow-xs dark:border-gray-700 dark:bg-gray-800',
                                            deleted && 'opacity-60',
                                        )}
                                    >
                                        <button
                                            type="button"
                                            disabled={deleted}
                                            onClick={() => actions.onOpen(file)}
                                            title={deleted ? `${file.path} (deleted)` : `Open ${file.path}`}
                                            className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-4 text-left focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-default"
                                        >
                                            <FileTypeIcon path={file.path} />
                                            <span className="min-w-0">
                                                <span
                                                    className={classNames(
                                                        'block truncate font-semibold text-gray-900 dark:text-gray-100',
                                                        deleted && 'line-through',
                                                    )}
                                                >
                                                    {fileNameOf(file.path)}
                                                </span>
                                                <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                                    {deleted
                                                        ? 'Deleted'
                                                        : `${formatBytes(file.sizeBytes)} · v${file.currentVersion} · ${fromNow(file.updatedAt)}`}
                                                </span>
                                            </span>
                                        </button>
                                        <span className="flex shrink-0 items-center gap-1 pr-3">
                                            {file.isSync && (
                                                <Tooltip title="Sync material: editors and build agents only">
                                                    <LockedIcon className="text-warning" aria-label="Sync material" />
                                                </Tooltip>
                                            )}
                                            {file.warnings.length > 0 && (
                                                <Tooltip title={file.warnings.join(' ')}>
                                                    <WarningIcon className="text-warning" aria-label="Warnings" />
                                                </Tooltip>
                                            )}
                                            <FileActionsMenu
                                                clientId={clientId}
                                                file={file}
                                                writable={writable}
                                                {...actions}
                                            />
                                        </span>
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                </section>
            )}
        </div>
    )
}
