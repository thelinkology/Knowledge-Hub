'use client'

import { BrowserTile } from '@/components/shared/FolderTile'
import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import { fileNameOf, formatBytes } from '@/utils/clientFiles'
import { fromNow } from '@/utils/dates'
import type { ClientBuild, ClientFile } from '@/@types/clientFiles/ClientWorkspace'

const RECENT = 8

interface RecentFilesProps {
    builds: ClientBuild[]
    /** Current (not deleted) files */
    files: ClientFile[]
    onOpen: (file: ClientFile) => void
}

/** The top of "Builds & files": the latest uploads as tiles (click to open one) */
export default function RecentFiles({ builds, files, onOpen }: RecentFilesProps) {
    const recent = [...files].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, RECENT)
    const tagOf = (file: ClientFile) => builds.find((b) => b.id === file.buildId)?.tag ?? null

    if (!recent.length) return null
    return (
        <section aria-labelledby="recent-files-heading">
            <h5 id="recent-files-heading" className="mb-3">
                Recently added
            </h5>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {recent.map((file) => {
                    const tag = tagOf(file)
                    return (
                        <li key={file.id}>
                            <BrowserTile
                                icon={<FileTypeIcon path={file.path} />}
                                name={fileNameOf(file.path)}
                                title={`Open ${file.path}`}
                                meta={`${tag ? `Build ${tag}` : 'Project'} · ${formatBytes(file.sizeBytes)} · ${fromNow(file.updatedAt)}`}
                                onOpen={() => onOpen(file)}
                            />
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}
