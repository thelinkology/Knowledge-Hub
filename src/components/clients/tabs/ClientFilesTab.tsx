'use client'

import { useState, type ReactNode } from 'react'
import Button from '@/components/ui/Button'
import Checkbox from '@/components/ui/Checkbox'
import Tag from '@/components/ui/Tag'
import { toastClear, toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import Dropdown from '@/components/ui/Dropdown'
import Segment from '@/components/ui/Segment'
import Table from '@/components/ui/Table'
import Breadcrumbs, { type BreadcrumbItem } from '@/components/ui/Breadcrumbs'
import FolderTile from '@/components/shared/FolderTile'
import MoveToFolderDialog from '@/components/shared/MoveToFolderDialog'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import { ProductTag } from '@/components/shared/KnowledgeTags'
import BuildDialog from '@/components/clients/workspace/BuildDialog'
import FileBrowser, { type FileBrowserView } from '@/components/clients/workspace/FileBrowser'
import FileVersionsDialog from '@/components/clients/workspace/FileVersionsDialog'
import FilePreviewDialog from '@/components/clients/workspace/FilePreviewDialog'
import RecentFiles from '@/components/clients/workspace/RecentFiles'
import UploadFilesDialog, { type UploadTarget } from '@/components/clients/workspace/UploadFilesDialog'
import {
    AddIcon,
    DeleteIcon,
    EditIcon,
    FolderIcon,
    GridViewIcon,
    ListViewIcon,
    LockedIcon,
    MoreIcon,
    RestoreIcon,
    UploadIcon,
} from '@/configs/icons.config'
import {
    apiDeleteBuild,
    apiDeleteClientFile,
    apiMoveClientFile,
    apiUndeleteClientFile,
    useSWRClientFiles,
} from '@/services/clientFiles'
import {
    BUILD_FOLDERS,
    PROJECT_FOLDERS,
    checkFileFolder,
    fileCountLabel,
    fileFolderChoices,
    fileNameOf,
    formatBytes,
} from '@/utils/clientFiles'
import { folderName, folderTrail, parentFolderOf } from '@/utils/folders'
import { useProductsStore } from '@/stores/AppStores'
import { formatDate } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import useUrlChoice from '@/utils/hooks/useUrlChoice'
import {
    buildStatusLabel,
    buildStatusTagClass,
    type ClientBuild,
    type ClientFile,
} from '@/@types/clientFiles/ClientWorkspace'

const { THead, TBody, Tr, Th, Td } = Table

const VIEW_CHOICES: readonly FileBrowserView[] = ['grid', 'list']

interface ClientFilesTabProps {
    client: { id: string; name: string; productIds: string[] }
}

/**
 * The client page's "Builds & files" tab: the client's own folder. Project files (docs/, and sync/ for sync
 * material) and numbered builds (v01, v02 …) with scripts/, pbip/, docs/, tests/ and BUILD_MANIFEST.md.
 * Every file keeps its versions; delivered builds are frozen. Tiles or a list is kept in the URL (`?files=list`); a
 * deleted file's toast offers Undo.
 */
export default function ClientFilesTab({ client }: ClientFilesTabProps) {
    const { can } = useSession()
    const canManage = can('clients.manage')
    const products = useProductsStore((s) => s.data)
    const { data, error, isLoading, mutate } = useSWRClientFiles(client.id)
    const [showDeleted, setShowDeleted] = useState(false)
    const [upload, setUpload] = useState<UploadTarget | null>(null)
    const [editingBuild, setEditingBuild] = useState<ClientBuild | 'new' | null>(null)
    const [deletingBuild, setDeletingBuild] = useState<ClientBuild | null>(null)
    const [history, setHistory] = useState<ClientFile | null>(null)
    const [opened, setOpened] = useState<ClientFile | null>(null)
    const [moving, setMoving] = useState<ClientFile | null>(null)
    const [deletingFile, setDeletingFile] = useState<ClientFile | null>(null)
    const [busy, setBusy] = useState(false)
    // Where the browser is: null = the top (project files and builds as folders)
    const [place, setPlace] = useState<{ buildId: string | null; folder: string } | null>(null)
    const [view, setView] = useUrlChoice<FileBrowserView>('files', VIEW_CHOICES, 'grid')

    if (error && !data) {
        return (
            <ErrorState
                title="Couldn’t load the client’s files"
                message={`${tryGetErrorMessage(error)} Check your connection and try again.`}
                onRetry={() => void mutate()}
            />
        )
    }
    if (isLoading || !data) return <Loading loading message="Loading builds and files…" />

    const refresh = () => void mutate()
    const visible = data.files.filter((f) => showDeleted || !f.deletedAt)
    const filesOf = (buildId: string | null) => visible.filter((f) => f.buildId === buildId)
    const buildOf = (file: ClientFile) => data.builds.find((b) => b.id === file.buildId) ?? null
    const isWritable = (file: ClientFile) => canManage && (buildOf(file)?.status ?? 'in_progress') === 'in_progress'
    const deletedCount = data.files.filter((f) => f.deletedAt).length

    /** Runs `action` with progress, then toasts `success` (null: the caller toasts) or `failure` */
    const run = async (action: () => Promise<unknown>, success: ReactNode, failure: string) => {
        setBusy(true)
        try {
            await action()
            if (success) toastSuccess(success)
            refresh()
            return true
        } catch (e) {
            toastError(failure, e)
            return false
        } finally {
            setBusy(false)
        }
    }

    // Hidden, not removed: the toast's Undo brings it straight back
    const deleteFile = async (file: ClientFile) => {
        const deleted = await run(() => apiDeleteClientFile(client.id, file.id), null, 'The file couldn’t be deleted.')
        if (!deleted) return
        setDeletingFile(null)
        const shown = toastSuccess(
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{fileNameOf(file.path)} deleted.</span>
                <Button
                    size="xs"
                    icon={<RestoreIcon />}
                    onClick={() => {
                        void shown.then(toastClear)
                        void run(
                            () => apiUndeleteClientFile(client.id, file.id),
                            `Brought back ${file.path}.`,
                            'The file couldn’t be brought back. Show deleted files and try again.',
                        )
                    }}
                >
                    Undo
                </Button>
            </span>,
            { duration: 8000 },
        )
    }

    const actions = {
        onOpen: setOpened,
        onHistory: setHistory,
        onMove: setMoving,
        onNewVersion: (file: ClientFile) => setUpload({ buildId: file.buildId, path: file.path }),
        onDelete: setDeletingFile,
        onUndelete: (file: ClientFile) =>
            void run(
                () => apiUndeleteClientFile(client.id, file.id),
                `${file.path} is back.`,
                'The file couldn’t be brought back.',
            ),
    }

    // The build being browsed (null = project files); a place whose build was deleted falls back to the top
    const placeBuild = place?.buildId ? (data.builds.find((b) => b.id === place.buildId) ?? null) : null
    const at = place && (!place.buildId || placeBuild) ? place : null
    const placeWritable = canManage && (placeBuild?.status ?? 'in_progress') === 'in_progress'
    const summaryOf = (files: ClientFile[]) =>
        `${fileCountLabel(files.length)}${files.length ? ` · ${formatBytes(files.reduce((sum, f) => sum + f.sizeBytes, 0))}` : ''}`

    const crumbs: BreadcrumbItem[] = [
        { label: 'Builds & files', onSelect: () => setPlace(null) },
        ...(at
            ? [
                  {
                      label: placeBuild ? `Build ${placeBuild.tag}` : 'Project files',
                      onSelect: () => setPlace({ buildId: at.buildId, folder: '' }),
                  },
                  ...folderTrail(at.folder).map((path) => ({
                      label: folderName(path),
                      onSelect: () => setPlace({ buildId: at.buildId, folder: path }),
                  })),
              ]
            : []),
    ]

    const buildMenu = (build: ClientBuild) =>
        canManage && (
            <Dropdown
                placement="bottom-end"
                renderTitle={
                    <Button
                        size="xs"
                        variant="plain"
                        icon={<MoreIcon />}
                        aria-label={`Actions for build ${build.tag}`}
                        title="Actions"
                    />
                }
            >
                <Dropdown.Item eventKey="edit" onClick={() => setEditingBuild(build)}>
                    <span className="flex items-center gap-2">
                        <EditIcon aria-hidden className="text-lg" /> Edit build
                    </span>
                </Dropdown.Item>
                {build.status === 'in_progress' && (
                    <Dropdown.Item eventKey="delete" onClick={() => setDeletingBuild(build)}>
                        <span className="flex items-center gap-2">
                            <DeleteIcon aria-hidden className="text-lg" /> Delete build
                        </span>
                    </Dropdown.Item>
                )}
            </Dropdown>
        )

    const top = [
        {
            key: 'project',
            buildId: null,
            name: 'Project files',
            badge: null,
            files: filesOf(null),
            started: null,
            menu: null,
        },
        ...data.builds.map((build) => ({
            key: build.id,
            buildId: build.id as string | null,
            name: `Build ${build.tag}`,
            badge: (
                <Tag className={buildStatusTagClass[build.status]}>
                    {build.status !== 'in_progress' && <LockedIcon aria-hidden className="mr-1" />}
                    {buildStatusLabel[build.status]}
                </Tag>
            ),
            files: filesOf(build.id),
            started: build.createdAt,
            menu: buildMenu(build),
        })),
    ]

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Breadcrumbs items={crumbs} className="text-base font-semibold" />
                <span className="flex flex-wrap items-center gap-2">
                    {deletedCount > 0 && (
                        <Checkbox checked={showDeleted} onChange={(checked) => setShowDeleted(checked)}>
                            Show deleted ({deletedCount})
                        </Checkbox>
                    )}
                    <Segment
                        size="sm"
                        value={view}
                        onChange={(value) => {
                            if (value === 'grid' || value === 'list') setView(value)
                        }}
                        aria-label="View"
                    >
                        <Segment.Item value="grid" type="button" aria-label="Grid view" title="Grid view">
                            <GridViewIcon aria-hidden className="text-lg" />
                        </Segment.Item>
                        <Segment.Item value="list" type="button" aria-label="List view" title="List view">
                            <ListViewIcon aria-hidden className="text-lg" />
                        </Segment.Item>
                    </Segment>
                    {!at && canManage && (
                        <Button size="sm" icon={<AddIcon />} onClick={() => setEditingBuild('new')}>
                            New build
                        </Button>
                    )}
                    {(at ? placeWritable : canManage) && (
                        <Button
                            size="sm"
                            variant="solid"
                            icon={<UploadIcon />}
                            onClick={() =>
                                setUpload(
                                    at ? { buildId: at.buildId, folder: at.folder || undefined } : { buildId: null },
                                )
                            }
                        >
                            Upload
                        </Button>
                    )}
                </span>
            </div>

            {!at ? (
                <>
                    <RecentFiles
                        builds={data.builds}
                        files={data.files.filter((f) => !f.deletedAt)}
                        onOpen={setOpened}
                    />
                    <section aria-labelledby="file-folders-heading">
                        <h5 id="file-folders-heading" className="mb-3">
                            Folders
                        </h5>
                        {view === 'grid' ? (
                            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                                {top.map((entry) => (
                                    <li key={entry.key}>
                                        <FolderTile
                                            name={entry.name}
                                            badge={entry.badge}
                                            meta={summaryOf(entry.files)}
                                            onOpen={() => setPlace({ buildId: entry.buildId, folder: '' })}
                                            action={entry.menu}
                                        />
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-700">
                                <Table hoverable>
                                    <THead>
                                        <Tr>
                                            <Th>Name</Th>
                                            <Th>Status</Th>
                                            <Th>Files</Th>
                                            <Th>Started</Th>
                                            <Th>
                                                <span className="sr-only">Actions</span>
                                            </Th>
                                        </Tr>
                                    </THead>
                                    <TBody>
                                        {top.map((entry) => (
                                            <Tr key={entry.key}>
                                                <Td>
                                                    <button
                                                        type="button"
                                                        onClick={() => setPlace({ buildId: entry.buildId, folder: '' })}
                                                        className="flex items-center gap-3 rounded-lg text-left font-semibold text-gray-900 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:text-gray-100"
                                                    >
                                                        <FolderIcon
                                                            aria-hidden
                                                            className="shrink-0 text-3xl text-folder"
                                                        />
                                                        {entry.name}
                                                    </button>
                                                </Td>
                                                <Td>{entry.badge ?? <span className="text-gray-400">—</span>}</Td>
                                                <Td className="whitespace-nowrap">{summaryOf(entry.files)}</Td>
                                                <Td className="whitespace-nowrap">
                                                    {entry.started ? formatDate(entry.started) : '—'}
                                                </Td>
                                                <Td className="text-right">{entry.menu}</Td>
                                            </Tr>
                                        ))}
                                    </TBody>
                                </Table>
                            </div>
                        )}
                        {data.builds.length === 0 && (
                            <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
                                No builds yet. Each build is one numbered package (v01, v02 …) with its scripts, zipped
                                PBIP, docs, tests and BUILD_MANIFEST.md. Start one with New build when the first slice
                                is ready.
                            </p>
                        )}
                    </section>
                </>
            ) : (
                <>
                    {!at.folder &&
                        (placeBuild ? (
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <span className="flex flex-wrap items-center gap-2">
                                        <Tag className={buildStatusTagClass[placeBuild.status]}>
                                            {buildStatusLabel[placeBuild.status]}
                                        </Tag>
                                        {placeBuild.productId && (
                                            <ProductTag productId={placeBuild.productId} products={products} />
                                        )}
                                    </span>
                                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                                        {placeBuild.summary || 'No summary.'} Started {formatDate(placeBuild.createdAt)}
                                        {placeBuild.createdByName && ` by ${placeBuild.createdByName}`}.
                                        {placeBuild.status !== 'in_progress' && ' Delivered builds are frozen.'}
                                    </p>
                                </div>
                                {buildMenu(placeBuild)}
                            </div>
                        ) : (
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                {client.name}’s own folder: <code>docs/</code> for sync reports and documentation,{' '}
                                <code>sync/</code> for schema dumps, live definitions, the client’s PBIX and call
                                transcripts (editors and build agents only). Every upload is kept as a version.
                            </p>
                        ))}
                    <FileBrowser
                        clientId={client.id}
                        files={filesOf(at.buildId)}
                        folder={at.folder}
                        standardFolders={placeWritable ? (at.buildId ? BUILD_FOLDERS : PROJECT_FOLDERS) : []}
                        view={view}
                        writable={placeWritable}
                        onOpenFolder={(folder) => setPlace({ buildId: at.buildId, folder })}
                        {...actions}
                    />
                </>
            )}

            {upload && (
                <UploadFilesDialog
                    clientId={client.id}
                    builds={data.builds}
                    target={upload}
                    onClose={() => setUpload(null)}
                    onUploaded={refresh}
                />
            )}
            {editingBuild && (
                <BuildDialog
                    clientId={client.id}
                    clientProductIds={client.productIds}
                    builds={data.builds}
                    build={editingBuild === 'new' ? null : editingBuild}
                    onClose={() => setEditingBuild(null)}
                    onSaved={refresh}
                />
            )}
            {moving && (
                <MoveToFolderDialog
                    itemName={fileNameOf(moving.path)}
                    currentFolder={parentFolderOf(moving.path)}
                    folders={fileFolderChoices(
                        !!moving.buildId,
                        data.files.filter((f) => f.buildId === moving.buildId).map((f) => f.path),
                    )}
                    rootLabel={
                        moving.buildId ? `Top of build ${buildOf(moving)?.tag ?? ''}` : 'Top of the project folder'
                    }
                    check={(folder) => checkFileFolder(!!moving.buildId, folder)}
                    newFolderExample="call-notes"
                    onMove={async (folder) => {
                        const moved = await apiMoveClientFile(client.id, moving.id, folder)
                        toastSuccess(`Moved to ${moved.path}.`)
                        refresh()
                    }}
                    onClose={() => setMoving(null)}
                />
            )}
            {opened && <FilePreviewDialog clientId={client.id} file={opened} onClose={() => setOpened(null)} />}
            {history && (
                <FileVersionsDialog
                    clientId={client.id}
                    file={history}
                    writable={isWritable(history)}
                    onClose={() => setHistory(null)}
                    onRestored={refresh}
                />
            )}
            <ConfirmDialog
                isOpen={!!deletingBuild}
                onClose={() => setDeletingBuild(null)}
                type="danger"
                title={`Delete build ${deletingBuild?.tag ?? ''}?`}
                confirmText="Delete permanently"
                loading={busy}
                onConfirm={() =>
                    deletingBuild &&
                    void run(
                        () => apiDeleteBuild(client.id, deletingBuild.id),
                        `Build ${deletingBuild.tag} deleted.`,
                        'The build couldn’t be deleted.',
                    ).then((ok) => ok && setDeletingBuild(null))
                }
            >
                The build and every version of its files are deleted. This can’t be undone. Decisions that refer to it
                keep their text.
            </ConfirmDialog>
            <ConfirmDialog
                isOpen={!!deletingFile}
                onClose={() => setDeletingFile(null)}
                type="warning"
                title={`Delete ${deletingFile?.path ?? ''}?`}
                confirmText="Delete"
                loading={busy}
                onConfirm={() => deletingFile && void deleteFile(deletingFile)}
            >
                <p>The file is hidden but its versions are kept, so you can bring it back.</p>
                {deletingFile?.isSync && (
                    <div className="mt-4">
                        <p className="mb-2">
                            Sync material such as a browser trace should be removed for good once its cause is recorded.
                        </p>
                        <Button
                            size="sm"
                            variant="default"
                            icon={<DeleteIcon />}
                            loading={busy}
                            onClick={() =>
                                void run(
                                    () => apiDeleteClientFile(client.id, deletingFile.id, true),
                                    `${deletingFile.path} and all its versions were removed for good.`,
                                    'The file couldn’t be removed.',
                                ).then((ok) => ok && setDeletingFile(null))
                            }
                        >
                            Remove every version for good
                        </Button>
                    </div>
                )}
            </ConfirmDialog>
        </div>
    )
}
