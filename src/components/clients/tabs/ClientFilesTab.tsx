'use client'

import { useState } from 'react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Checkbox from '@/components/ui/Checkbox'
import Tag from '@/components/ui/Tag'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import { ProductTag } from '@/components/shared/KnowledgeTags'
import BuildDialog from '@/components/clients/workspace/BuildDialog'
import ClientFileTable from '@/components/clients/workspace/ClientFileTable'
import FileVersionsDialog from '@/components/clients/workspace/FileVersionsDialog'
import FilePreviewDialog from '@/components/clients/workspace/FilePreviewDialog'
import FilesOverview, { folderAnchor } from '@/components/clients/workspace/FilesOverview'
import UploadFilesDialog, { type UploadTarget } from '@/components/clients/workspace/UploadFilesDialog'
import navigationIcon, { AddIcon, DeleteIcon, EditIcon, UploadIcon } from '@/configs/icons.config'
import { apiDeleteBuild, apiDeleteClientFile, apiUndeleteClientFile, useSWRClientFiles } from '@/services/clientFiles'
import { useProductsStore } from '@/stores/AppStores'
import { formatDate } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import {
    buildStatusLabel,
    buildStatusTagClass,
    type ClientBuild,
    type ClientFile,
} from '@/@types/clientFiles/ClientWorkspace'

interface ClientFilesTabProps {
    client: { id: string; name: string; productIds: string[] }
}

/**
 * The client page's "Builds & files" tab: the client's own folder. Project files (docs/, and sync/ for sync
 * material) and numbered builds (v01, v02 …) with scripts/, pbip/, docs/, tests/ and BUILD_MANIFEST.md.
 * Every file keeps its versions; delivered builds are frozen.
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
    const [deletingFile, setDeletingFile] = useState<ClientFile | null>(null)
    const [busy, setBusy] = useState(false)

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

    const run = async (action: () => Promise<unknown>, success: string, failure: string) => {
        setBusy(true)
        try {
            await action()
            toastSuccess(success)
            refresh()
            return true
        } catch (e) {
            toastError(failure, e)
            return false
        } finally {
            setBusy(false)
        }
    }

    const tableProps = {
        clientId: client.id,
        onOpen: setOpened,
        onHistory: setHistory,
        onNewVersion: (file: ClientFile) => setUpload({ buildId: file.buildId, path: file.path }),
        onDelete: setDeletingFile,
        onUndelete: (file: ClientFile) =>
            void run(
                () => apiUndeleteClientFile(client.id, file.id),
                `${file.path} is back.`,
                'The file couldn’t be brought back.',
            ),
    }

    return (
        <div className="space-y-6">
            <FilesOverview builds={data.builds} files={data.files.filter((f) => !f.deletedAt)} onOpen={setOpened} />

            <Card
                id={folderAnchor(null)}
                tabIndex={-1}
                className="scroll-mt-24 outline-none"
                bodyClass="p-0"
                header={{
                    content: (
                        <div>
                            <span>Project files</span>
                            <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                                {client.name}’s own folder: <code>docs/</code> for sync reports and documentation,{' '}
                                <code>sync/</code> for schema dumps, live definitions, the client’s PBIX and call
                                transcripts (editors and build agents only). Every upload is kept as a version.
                            </p>
                        </div>
                    ),
                    extra: (
                        <span className="flex flex-wrap items-center gap-2">
                            {deletedCount > 0 && (
                                <Checkbox checked={showDeleted} onChange={(checked) => setShowDeleted(checked)}>
                                    Show deleted ({deletedCount})
                                </Checkbox>
                            )}
                            {canManage && (
                                <Button size="sm" icon={<UploadIcon />} onClick={() => setUpload({ buildId: null })}>
                                    Upload
                                </Button>
                            )}
                        </span>
                    ),
                }}
            >
                <ClientFileTable {...tableProps} files={filesOf(null)} writable={canManage} />
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-2">
                <h5>Builds</h5>
                {canManage && (
                    <Button size="sm" variant="solid" icon={<AddIcon />} onClick={() => setEditingBuild('new')}>
                        New build
                    </Button>
                )}
            </div>

            {data.builds.length === 0 ? (
                <EmptyState
                    icon={navigationIcon.folder}
                    title="No builds yet"
                    description="Each build is one numbered package (v01, v02 …) with its scripts, zipped PBIP, docs, tests and BUILD_MANIFEST.md. Start one when the first slice is ready."
                    action={
                        canManage && (
                            <Button size="sm" icon={<AddIcon />} onClick={() => setEditingBuild('new')}>
                                New build
                            </Button>
                        )
                    }
                />
            ) : (
                data.builds.map((build) => {
                    const open = build.status === 'in_progress'
                    return (
                        <Card
                            key={build.id}
                            id={folderAnchor(build)}
                            tabIndex={-1}
                            className="scroll-mt-24 outline-none"
                            bodyClass="p-0"
                            header={{
                                content: (
                                    <div>
                                        <span className="flex flex-wrap items-center gap-2">
                                            Build {build.tag}
                                            <Tag className={buildStatusTagClass[build.status]}>
                                                {buildStatusLabel[build.status]}
                                            </Tag>
                                            {build.productId && (
                                                <ProductTag productId={build.productId} products={products} />
                                            )}
                                        </span>
                                        <p className="mt-0.5 text-sm font-normal text-gray-500 dark:text-gray-400">
                                            {build.summary || 'No summary.'} Started {formatDate(build.createdAt)}
                                            {build.createdByName && ` by ${build.createdByName}`}.
                                        </p>
                                    </div>
                                ),
                                extra: canManage && (
                                    <span className="flex gap-1">
                                        {open && (
                                            <Button
                                                size="sm"
                                                icon={<UploadIcon />}
                                                onClick={() => setUpload({ buildId: build.id })}
                                            >
                                                Upload
                                            </Button>
                                        )}
                                        <Button
                                            size="sm"
                                            variant="plain"
                                            icon={<EditIcon />}
                                            aria-label={`Edit build ${build.tag}`}
                                            onClick={() => setEditingBuild(build)}
                                        />
                                        {open && (
                                            <Button
                                                size="sm"
                                                variant="plain"
                                                icon={<DeleteIcon />}
                                                aria-label={`Delete build ${build.tag}`}
                                                onClick={() => setDeletingBuild(build)}
                                            />
                                        )}
                                    </span>
                                ),
                            }}
                        >
                            <ClientFileTable {...tableProps} files={filesOf(build.id)} writable={canManage && open} />
                        </Card>
                    )
                })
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
                onConfirm={() =>
                    deletingFile &&
                    void run(
                        () => apiDeleteClientFile(client.id, deletingFile.id),
                        `${deletingFile.path} deleted. Show deleted files to bring it back.`,
                        'The file couldn’t be deleted.',
                    ).then((ok) => ok && setDeletingFile(null))
                }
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
