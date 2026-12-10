'use client'

import Tooltip from '@/components/ui/Tooltip'
import FolderTile, { BrowserTile } from '@/components/shared/FolderTile'
import { LockedIcon, WarningIcon } from '@/configs/icons.config'
import ClientFileTable from '@/components/clients/workspace/ClientFileTable'
import FileActionsMenu, { type ClientFileActions } from '@/components/clients/workspace/FileActionsMenu'
import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import { fileCountLabel, fileNameOf, foldersInside, formatBytes } from '@/utils/clientFiles'
import { parentFolderOf } from '@/utils/folders'
import { fromNow } from '@/utils/dates'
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
                                    <BrowserTile
                                        icon={<FileTypeIcon path={file.path} />}
                                        name={fileNameOf(file.path)}
                                        title={deleted ? `${file.path} (deleted)` : `Open ${file.path}`}
                                        disabled={deleted}
                                        meta={
                                            deleted
                                                ? 'Deleted'
                                                : `${formatBytes(file.sizeBytes)} · v${file.currentVersion} · ${fromNow(file.updatedAt)}`
                                        }
                                        onOpen={() => actions.onOpen(file)}
                                        action={
                                            <>
                                                {file.isSync && (
                                                    <Tooltip title="Sync material: editors and build agents only">
                                                        <LockedIcon
                                                            className="text-warning"
                                                            aria-label="Sync material"
                                                        />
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
                                            </>
                                        }
                                    />
                                </li>
                            )
                        })}
                    </ul>
                </section>
            )}
        </div>
    )
}
