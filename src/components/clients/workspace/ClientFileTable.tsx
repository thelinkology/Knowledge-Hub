'use client'

import Table from '@/components/ui/Table'
import Button from '@/components/ui/Button'
import Tooltip from '@/components/ui/Tooltip'
import {
    DeleteIcon,
    DownloadIcon,
    HistoryIcon,
    LockedIcon,
    RestoreIcon,
    UploadIcon,
    WarningIcon,
} from '@/configs/icons.config'
import { getClientFileDownloadHref } from '@/services/clientFiles'
import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import UserAvatar from '@/components/shared/UserAvatar'
import { fileNameOf, formatBytes } from '@/utils/clientFiles'
import { formatDateTime, fromNow } from '@/utils/dates'
import classNames from '@/utils/classNames'
import type { ClientFile } from '@/@types/clientFiles/ClientWorkspace'

const { THead, TBody, Tr, Th, Td } = Table

interface ClientFileTableProps {
    clientId: string
    files: ClientFile[]
    /** Whether files can change (project level, or a build in progress) and the person may change them */
    writable: boolean
    /** Opens the file in the preview dialog */
    onOpen: (file: ClientFile) => void
    onHistory: (file: ClientFile) => void
    onNewVersion: (file: ClientFile) => void
    onDelete: (file: ClientFile) => void
    onUndelete: (file: ClientFile) => void
}

/** The files of one build (or the project), by path: version, size, last upload, actions */
export default function ClientFileTable({
    clientId,
    files,
    writable,
    onOpen,
    onHistory,
    onNewVersion,
    onDelete,
    onUndelete,
}: ClientFileTableProps) {
    if (!files.length) {
        return <p className="px-5 py-4 text-sm text-gray-500 dark:text-gray-400">No files yet.</p>
    }
    return (
        <div className="overflow-x-auto">
            <Table hoverable>
                <THead>
                    <Tr>
                        <Th>File</Th>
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
                    {files.map((file) => {
                        const deleted = !!file.deletedAt
                        return (
                            <Tr key={file.id} className={classNames(deleted && 'opacity-60')}>
                                <Td className="min-w-64">
                                    <span className="flex items-center gap-3">
                                        <FileTypeIcon path={file.path} size="sm" />
                                        <span className="min-w-0">
                                            <span className="flex items-center gap-2">
                                                {deleted ? (
                                                    <span className="font-semibold line-through">
                                                        {fileNameOf(file.path)}
                                                    </span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpen(file)}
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
                                                        <WarningIcon
                                                            className="shrink-0 text-warning"
                                                            aria-label="Warnings"
                                                        />
                                                    </Tooltip>
                                                )}
                                                {deleted && <span className="text-xs text-gray-500">deleted</span>}
                                            </span>
                                            {file.path.includes('/') && (
                                                <code className="block text-xs text-gray-500 dark:text-gray-400">
                                                    {file.path.slice(0, file.path.lastIndexOf('/') + 1)}
                                                </code>
                                            )}
                                        </span>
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
                                <Td>
                                    <span className="flex justify-end gap-1">
                                        {!deleted && (
                                            <a
                                                href={getClientFileDownloadHref(clientId, file.id)}
                                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700"
                                                aria-label={`Download ${file.path}`}
                                                title="Download"
                                            >
                                                <DownloadIcon />
                                            </a>
                                        )}
                                        <Button
                                            size="xs"
                                            variant="plain"
                                            icon={<HistoryIcon />}
                                            aria-label={`Versions of ${file.path}`}
                                            title="Versions"
                                            onClick={() => onHistory(file)}
                                        />
                                        {writable && !deleted && (
                                            <>
                                                <Button
                                                    size="xs"
                                                    variant="plain"
                                                    icon={<UploadIcon />}
                                                    aria-label={`Upload a new version of ${file.path}`}
                                                    title="Upload a new version"
                                                    onClick={() => onNewVersion(file)}
                                                />
                                                <Button
                                                    size="xs"
                                                    variant="plain"
                                                    icon={<DeleteIcon />}
                                                    aria-label={`Delete ${file.path}`}
                                                    title="Delete"
                                                    onClick={() => onDelete(file)}
                                                />
                                            </>
                                        )}
                                        {writable && deleted && (
                                            <Button
                                                size="xs"
                                                variant="plain"
                                                icon={<RestoreIcon />}
                                                aria-label={`Bring back ${file.path}`}
                                                title="Bring back"
                                                onClick={() => onUndelete(file)}
                                            />
                                        )}
                                    </span>
                                </Td>
                            </Tr>
                        )
                    })}
                </TBody>
            </Table>
        </div>
    )
}
