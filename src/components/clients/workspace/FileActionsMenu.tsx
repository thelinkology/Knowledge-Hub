'use client'

import type { ReactNode } from 'react'
import Button from '@/components/ui/Button'
import Dropdown from '@/components/ui/Dropdown'
import {
    DeleteIcon,
    DownloadIcon,
    HistoryIcon,
    MoreIcon,
    MoveRightIcon,
    PreviewIcon,
    RestoreIcon,
    UploadIcon,
} from '@/configs/icons.config'
import { getClientFileDownloadHref } from '@/services/clientFiles'
import { fileNameOf } from '@/utils/clientFiles'
import type { ClientFile } from '@/@types/clientFiles/ClientWorkspace'

/** What can be done to a client file; the browser (grid or list) passes these through */
export interface ClientFileActions {
    /** Opens the file in the preview dialog */
    onOpen: (file: ClientFile) => void
    onHistory: (file: ClientFile) => void
    /** Moves the file to another folder of its build or the project */
    onMove: (file: ClientFile) => void
    onNewVersion: (file: ClientFile) => void
    onDelete: (file: ClientFile) => void
    onUndelete: (file: ClientFile) => void
}

interface FileActionsMenuProps extends ClientFileActions {
    clientId: string
    file: ClientFile
    /** Whether the file can change (project level, or a build in progress) and the person may change it */
    writable: boolean
}

/** A file's "…" menu: open, download, versions, and (when it can change) new version, move, delete */
export default function FileActionsMenu({
    clientId,
    file,
    writable,
    onOpen,
    onHistory,
    onMove,
    onNewVersion,
    onDelete,
    onUndelete,
}: FileActionsMenuProps) {
    const deleted = !!file.deletedAt
    const name = fileNameOf(file.path)
    const item = (icon: ReactNode, label: string) => (
        <span className="flex items-center gap-2">
            <span aria-hidden className="text-lg">
                {icon}
            </span>
            {label}
        </span>
    )

    return (
        <Dropdown
            placement="bottom-end"
            renderTitle={
                <Button
                    size="xs"
                    variant="plain"
                    icon={<MoreIcon />}
                    aria-label={`Actions for ${name}`}
                    title="Actions"
                />
            }
        >
            {!deleted && (
                <Dropdown.Item eventKey="open" onClick={() => onOpen(file)}>
                    {item(<PreviewIcon />, 'Open')}
                </Dropdown.Item>
            )}
            {!deleted && (
                <Dropdown.Item
                    eventKey="download"
                    onClick={() => window.location.assign(getClientFileDownloadHref(clientId, file.id))}
                >
                    {item(<DownloadIcon />, 'Download')}
                </Dropdown.Item>
            )}
            <Dropdown.Item eventKey="versions" onClick={() => onHistory(file)}>
                {item(<HistoryIcon />, 'Versions')}
            </Dropdown.Item>
            {writable && !deleted && (
                <Dropdown.Item eventKey="new-version" onClick={() => onNewVersion(file)}>
                    {item(<UploadIcon />, 'Upload a new version')}
                </Dropdown.Item>
            )}
            {writable && !deleted && (
                <Dropdown.Item eventKey="move" onClick={() => onMove(file)}>
                    {item(<MoveRightIcon />, 'Move to folder')}
                </Dropdown.Item>
            )}
            {writable && !deleted && (
                <Dropdown.Item eventKey="delete" onClick={() => onDelete(file)}>
                    {item(<DeleteIcon />, 'Delete')}
                </Dropdown.Item>
            )}
            {writable && deleted && (
                <Dropdown.Item eventKey="undelete" onClick={() => onUndelete(file)}>
                    {item(<RestoreIcon />, 'Bring back')}
                </Dropdown.Item>
            )}
        </Dropdown>
    )
}
