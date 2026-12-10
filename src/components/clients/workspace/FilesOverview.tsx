'use client'

import FileTypeIcon from '@/components/clients/workspace/FileTypeIcon'
import { FolderIcon, LockedIcon } from '@/configs/icons.config'
import { fileNameOf, formatBytes } from '@/utils/clientFiles'
import { fromNow } from '@/utils/dates'
import { buildStatusLabel, type ClientBuild, type ClientFile } from '@/@types/clientFiles/ClientWorkspace'

/** The anchor of a folder's section further down the tab */
export const folderAnchor = (build: ClientBuild | null) => (build ? `build-${build.tag}` : 'project-files')

const RECENT = 8

const TILE =
    'flex w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white p-3 text-left transition hover:border-primary hover:shadow-xs focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:border-gray-700 dark:bg-gray-800'

interface FilesOverviewProps {
    builds: ClientBuild[]
    /** Current (not deleted) files */
    files: ClientFile[]
    onOpen: (file: ClientFile) => void
}

/**
 * The top of "Builds & files": the latest uploads as tiles (click to open), then one folder per build and the
 * project's own files (click to jump to its list).
 */
export default function FilesOverview({ builds, files, onOpen }: FilesOverviewProps) {
    const recent = [...files].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, RECENT)
    const tagOf = (file: ClientFile) => builds.find((b) => b.id === file.buildId)?.tag ?? null
    const folders = [
        { key: 'project', build: null, name: 'Project files', files: files.filter((f) => !f.buildId) },
        ...builds.map((build) => ({
            key: build.id,
            build,
            name: `Build ${build.tag}`,
            files: files.filter((f) => f.buildId === build.id),
        })),
    ]

    const jumpTo = (build: ClientBuild | null) => {
        const section = document.getElementById(folderAnchor(build))
        section?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        section?.focus({ preventScroll: true })
    }

    return (
        <div className="space-y-6">
            {recent.length > 0 && (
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
            )}

            <section aria-labelledby="folders-heading">
                <h5 id="folders-heading" className="mb-3">
                    Folders
                </h5>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {folders.map((folder) => {
                        const size = folder.files.reduce((sum, f) => sum + f.sizeBytes, 0)
                        const frozen = !!folder.build && folder.build.status !== 'in_progress'
                        return (
                            <li key={folder.key}>
                                <button type="button" className={TILE} onClick={() => jumpTo(folder.build)}>
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center text-4xl text-warning">
                                        <FolderIcon aria-hidden />
                                    </span>
                                    <span className="min-w-0">
                                        <span className="flex items-center gap-1 font-semibold text-gray-900 dark:text-gray-100">
                                            <span className="truncate">{folder.name}</span>
                                            {frozen && (
                                                <LockedIcon
                                                    className="shrink-0 text-gray-400"
                                                    aria-label="Frozen (no more changes)"
                                                />
                                            )}
                                        </span>
                                        <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                            {folder.files.length} {folder.files.length === 1 ? 'file' : 'files'} ·{' '}
                                            {formatBytes(size)}
                                            {folder.build && ` · ${buildStatusLabel[folder.build.status]}`}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        )
                    })}
                </ul>
            </section>
        </div>
    )
}
