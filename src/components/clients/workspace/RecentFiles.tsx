'use client'

import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import { fileNameOf, formatBytes } from '@/utils/clientFiles'
import { fromNow } from '@/utils/dates'
import type { ClientBuild, ClientFile } from '@/@types/clientFiles/ClientWorkspace'

const RECENT = 8

const TILE =
    'flex w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white p-3 text-left transition hover:border-primary hover:shadow-xs focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:border-gray-700 dark:bg-gray-800'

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
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {recent.map((file) => {
                    const tag = tagOf(file)
                    return (
                        <li key={file.id}>
                            <button
                                type="button"
                                className={TILE}
                                onClick={() => onOpen(file)}
                                title={`Open ${file.path}`}
                            >
                                <FileTypeIcon path={file.path} />
                                <span className="min-w-0">
                                    <span className="block truncate font-semibold text-gray-900 dark:text-gray-100">
                                        {fileNameOf(file.path)}
                                    </span>
                                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                        {tag ? `Build ${tag}` : 'Project'} · {formatBytes(file.sizeBytes)} ·{' '}
                                        {fromNow(file.updatedAt)}
                                    </span>
                                </span>
                            </button>
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}
