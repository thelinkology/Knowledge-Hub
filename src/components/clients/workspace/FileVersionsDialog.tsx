'use client'

import VersionHistoryDialog from '@/components/shared/VersionHistoryDialog'
import { DownloadIcon } from '@/configs/icons.config'
import {
    apiRestoreClientFileVersion,
    getClientFileDownloadHref,
    useSWRClientFileVersions,
} from '@/services/clientFiles'
import { formatBytes } from '@/utils/clientFiles'
import type { ClientFile } from '@/@types/clientFiles/ClientWorkspace'

interface FileVersionsDialogProps {
    clientId: string
    file: ClientFile
    /** Restoring is offered only while the file can change (project level, or a build in progress) */
    writable: boolean
    onClose: () => void
    onRestored: () => void
}

/** Every version of a file: download any of them, or make one current again (as a new version) */
export default function FileVersionsDialog({ clientId, file, writable, onClose, onRestored }: FileVersionsDialogProps) {
    const versions = useSWRClientFileVersions(clientId, file.id)
    const entries = versions.data?.map((v) => ({ ...v, savedByName: v.uploadedByName }))

    return (
        <VersionHistoryDialog
            isOpen
            onClose={onClose}
            title={`Versions of ${file.path}`}
            versions={entries}
            loading={versions.isLoading}
            error={versions.error}
            onRetry={() => void versions.mutate()}
            currentVersion={file.currentVersion}
            describe={(v) => (v.restoredFrom ? `Restored version ${v.restoredFrom}` : v.note)}
            renderVersion={(v) => (
                <div className="space-y-3 text-sm">
                    <dl className="grid grid-cols-[120px_1fr] gap-y-2">
                        <dt className="text-gray-500 dark:text-gray-400">Size</dt>
                        <dd>{formatBytes(v.sizeBytes)}</dd>
                        <dt className="text-gray-500 dark:text-gray-400">Kind</dt>
                        <dd>{v.contentKind}</dd>
                        <dt className="text-gray-500 dark:text-gray-400">SHA-256</dt>
                        <dd>
                            <code className="break-all text-xs">{v.sha256}</code>
                        </dd>
                        {v.note && (
                            <>
                                <dt className="text-gray-500 dark:text-gray-400">Note</dt>
                                <dd>{v.note}</dd>
                            </>
                        )}
                    </dl>
                    {v.warnings.map((warning) => (
                        <p key={warning} className="text-warning">
                            {warning}
                        </p>
                    ))}
                    <a
                        href={getClientFileDownloadHref(clientId, file.id, v.version)}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                        <DownloadIcon aria-hidden /> Download version {v.version}
                    </a>
                </div>
            )}
            onRestore={
                writable
                    ? async (v) => {
                          await apiRestoreClientFileVersion(clientId, file.id, v.id)
                          void versions.mutate()
                          onRestored()
                      }
                    : undefined
            }
        />
    )
}
