'use client'

import Table from '@/components/ui/Table'
import Tooltip from '@/components/ui/Tooltip'
import { FolderIcon, LockedIcon, WarningIcon } from '@/configs/icons.config'
import FileActionsMenu, { type ClientFileActions } from '@/components/clients/workspace/FileActionsMenu'
import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import UserAvatar from '@/components/shared/UserAvatar'
import { fileCountLabel, fileNameOf, formatBytes, type FileFolderSummary } from '@/utils/clientFiles'
import { formatDateTime, fromNow } from '@/utils/dates'
import classNames from '@/utils/classNames'
import type { ClientFile } from '@/@types/clientFiles/ClientWorkspace'

const { THead, TBody, Tr, Th, Td } = Table

interface ClientFileTableProps extends ClientFileActions {
    clientId: string
    /** The folders inside the one being browsed */
    folders: FileFolderSummary[]
    /** The files directly in it */
    files: ClientFile[]
    writable: boolean
    onOpenFolder: (folder: string) => void
}

/** The list view of one folder: its folders first (click to go inside), then its files with their details */
export default function ClientFileTable({
    clientId,
    folders,
    files,
    writable,
    onOpenFolder,
    ...actions
}: ClientFileTableProps) {
    return (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-700">
            <Table hoverable>
                <THead>
                    <Tr>
                        <Th>Name</Th>
                        <Th>Version</Th>
                        <Th>Size</Th>
                        <Th>Last modified</Th>
                        <Th>Updated by</Th>
                        <Th>
                            <span className="sr-only">Actions</span>
                        </Th>
                    </Tr>
                </THead>
                <TBody>
                    {folders.map((folder) => (
                        <Tr key={`folder:${folder.path}`}>
                            <Td className="min-w-64">
                                <button
                                    type="button"
                                    onClick={() => onOpenFolder(folder.path)}
                                    className="flex items-center gap-3 rounded-lg text-left font-semibold text-gray-900 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:text-gray-100"
                                >
                                    <FolderIcon aria-hidden className="shrink-0 text-3xl text-warning" />
                                    {folder.name}
                                </button>
                            </Td>
                            <Td className="text-gray-500 dark:text-gray-400">{fileCountLabel(folder.fileCount)}</Td>
                            <Td className="whitespace-nowrap">{formatBytes(folder.sizeBytes)}</Td>
                            <Td />
                            <Td />
                            <Td />
                        </Tr>
                    ))}
                    {files.map((file) => {
                        const deleted = !!file.deletedAt
                        return (
                            <Tr key={file.id} className={classNames(deleted && 'opacity-60')}>
                                <Td className="min-w-64">
                                    <span className="flex items-center gap-3">
                                        <FileTypeIcon path={file.path} size="sm" />
                                        {deleted ? (
                                            <span className="font-semibold line-through">{fileNameOf(file.path)}</span>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => actions.onOpen(file)}
                                                className="rounded text-left font-semibold text-gray-900 hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:text-gray-100"
                                                title={`Open ${file.path}`}
                                            >
                                                {fileNameOf(file.path)}
                                            </button>
                                        )}
                                        {file.isSync && (
                                            <Tooltip title="Sync material: editors and build agents only">
                                                <LockedIcon
                                                    className="shrink-0 text-warning"
                                                    aria-label="Sync material"
                                                />
                                            </Tooltip>
                                        )}
                                        {file.warnings.length > 0 && (
                                            <Tooltip title={file.warnings.join(' ')}>
                                                <WarningIcon className="shrink-0 text-warning" aria-label="Warnings" />
                                            </Tooltip>
                                        )}
                                        {deleted && <span className="text-xs text-gray-500">deleted</span>}
                                    </span>
                                </Td>
                                <Td>v{file.currentVersion}</Td>
                                <Td className="whitespace-nowrap">{formatBytes(file.sizeBytes)}</Td>
                                <Td className="whitespace-nowrap">
                                    <span title={formatDateTime(file.updatedAt)}>{fromNow(file.updatedAt)}</span>
                                </Td>
                                <Td className="whitespace-nowrap">
                                    {file.updatedByName ? (
                                        <span className="flex items-center gap-2">
                                            <UserAvatar
                                                userId={file.updatedByName}
                                                name={file.updatedByName}
                                                size={26}
                                            />
                                            {file.updatedByName}
                                        </span>
                                    ) : (
                                        <span className="text-gray-400">—</span>
                                    )}
                                </Td>
                                <Td className="text-right">
                                    <FileActionsMenu clientId={clientId} file={file} writable={writable} {...actions} />
                                </Td>
                            </Tr>
                        )
                    })}
                </TBody>
            </Table>
        </div>
    )
}
