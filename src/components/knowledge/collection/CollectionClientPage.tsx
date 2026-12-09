'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Alert from '@/components/ui/Alert'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import LinkButton from '@/components/ui/LinkButton'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import PageHeader from '@/components/shared/PageHeader'
import { ProductTag, PublishStatusTag } from '@/components/shared/KnowledgeTags'
import CollectionDialog from '@/components/knowledge/browse/CollectionDialog'
import NewArticleDialog from '@/components/knowledge/browse/NewArticleDialog'
import CollectionTree from './CollectionTree'
import navigationIcon, { AddIcon, ApproveIcon, DeleteIcon, EditIcon, StartIcon } from '@/configs/icons.config'
import { getArticleEditPath, getArticlePath, getClientPath, knowledgePath } from '@/configs/app.config'
import {
    apiArrangeCollection,
    apiDeleteCollection,
    apiPublishCollection,
    type CollectionDetail,
} from '@/services/knowledge'
import { useCollectionStore, useProductsStore } from '@/stores/AppStores'
import useSession from '@/utils/hooks/useSession'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import { applyArrangement, buildTree, flattenTree, type Placement } from '@/utils/articleTree'
import { formatDate } from '@/utils/dates'
import type { ArticleSummary } from '@/@types/knowledge/Article'
import type { PublishCollectionResult } from '@/@types/knowledge/KnowledgeCollection'

interface CollectionClientPageProps {
    collectionId: string
}

/** A collection (like a Microsoft Learn module): its summary and its table of contents (nested articles) */
export default function CollectionClientPage({ collectionId }: CollectionClientPageProps) {
    const detail = useCollectionStore(collectionId, (s) => s.data)
    const error = useCollectionStore(collectionId, (s) => s.error)
    const refresh = useCollectionStore(collectionId, (s) => s.refresh)

    usePageBreadcrumbs([
        { label: 'Knowledge', href: knowledgePath },
        { label: detail?.collection.title ?? 'Collection' },
    ])

    if (!detail)
        return error ? (
            <ErrorState message={error} onRetry={() => void refresh()} />
        ) : (
            <Loading loading message="Opening the collection…" />
        )
    return <CollectionView collectionId={collectionId} detail={detail} />
}

const articleCount = (count: number) => (count === 1 ? '1 article' : `${count} articles`)
const draftCount = (count: number) => (count === 1 ? '1 draft article' : `${count} draft articles`)

function CollectionView({ collectionId, detail }: { collectionId: string; detail: CollectionDetail }) {
    const router = useRouter()
    const { can } = useSession()
    // An imported knowledge base is changed by importing its files again (administrators may still edit)
    const canManage = can('knowledge.manage') && (!detail.collection.locked || can('settings.manage'))
    const products = useProductsStore((s) => s.data)
    const setData = useCollectionStore(collectionId, (s) => s.setData)
    const refresh = useCollectionStore(collectionId, (s) => s.refresh)
    const [editing, setEditing] = useState(false)
    /** The "New article" dialog: `parent` set = adding a sub-article */
    const [adding, setAdding] = useState<{ parent: ArticleSummary | null } | null>(null)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [arranging, setArranging] = useState(false)
    const [announcement, setAnnouncement] = useState('')
    const [confirmPublish, setConfirmPublish] = useState(false)
    const [publishing, setPublishing] = useState(false)
    /** Drafts the last "Publish all" left as drafts, with the reason */
    const [skipped, setSkipped] = useState<PublishCollectionResult['skipped']>([])

    const { collection, articles } = detail
    const first = useMemo(() => flattenTree(buildTree(articles))[0]?.item, [articles])
    const drafts = articles.filter((a) => a.status === 'draft').length
    // Administrators only (the server checks settings.manage); offered while something is left to publish
    const canPublishAll = can('settings.manage') && (drafts > 0 || collection.status !== 'published')

    const publishAll = async () => {
        setPublishing(true)
        try {
            const result = await apiPublishCollection(collectionId)
            setSkipped(result.skipped)
            const parts = [
                result.published ? `${articleCount(result.published)} published` : 'No articles published',
                result.collectionPublished ? 'the collection is published' : '',
                result.skipped.length ? `${result.skipped.length} still need work (listed on the page)` : '',
            ].filter(Boolean)
            toastSuccess(`${parts.join('; ')}.`)
            setConfirmPublish(false)
        } catch (e) {
            toastError(
                'Publishing didn’t finish. The list now shows what was published; try again to publish the rest.',
                e,
            )
        } finally {
            setPublishing(false)
            await refresh()
        }
    }

    /** Shows a new arrangement at once, then saves it; rolls back (and says so) if it can't be saved */
    const arrange = async (arrangement: Placement[], message: string) => {
        const before = detail
        setData({ ...detail, articles: applyArrangement(articles, arrangement) })
        setArranging(true)
        try {
            await apiArrangeCollection(collectionId, arrangement)
            setAnnouncement(message)
        } catch (e) {
            setData(before)
            setAnnouncement('The change couldn’t be saved, so it was undone.')
            toastError('The table of contents couldn’t be saved, so the change was undone.', e)
        } finally {
            await refresh()
            setArranging(false)
        }
    }

    const remove = async () => {
        setDeleting(true)
        try {
            await apiDeleteCollection(collectionId)
            toastSuccess('Collection deleted. Its articles were kept, no longer grouped.')
            router.push(knowledgePath)
        } catch (e) {
            toastError('The collection couldn’t be deleted.', e)
            setDeleting(false)
        }
    }

    return (
        <div className="mx-auto max-w-4xl">
            <PageHeader
                eyebrow={
                    <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden>{navigationIcon.collection}</span> Collection
                    </span>
                }
                title={collection.title}
                description={
                    <>
                        {collection.summary && <p className="text-base">{collection.summary}</p>}
                        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                            <ProductTag productId={collection.productId} products={products} />
                            {collection.status !== 'published' && <PublishStatusTag status={collection.status} />}
                            {collection.clientId && !can('clients.read') ? (
                                <span className="text-gray-500">Client: {collection.clientName}</span>
                            ) : collection.clientId ? (
                                <Link
                                    href={getClientPath(collection.clientId)}
                                    className="text-gray-500 hover:text-primary hover:underline"
                                >
                                    Client: {collection.clientName}
                                </Link>
                            ) : (
                                <span className="text-gray-500">Shared knowledge</span>
                            )}
                            <span className="text-gray-500">{articleCount(articles.length)}</span>
                            <span className="text-gray-500">Updated {formatDate(collection.updatedAt)}</span>
                        </div>
                    </>
                }
                actions={
                    first ? (
                        <LinkButton href={getArticlePath(first.id)} variant="solid" icon={<StartIcon />}>
                            Start
                        </LinkButton>
                    ) : undefined
                }
            />

            {canManage && (
                <div className="mb-4 flex flex-wrap gap-2">
                    <Button size="sm" icon={<AddIcon />} onClick={() => setAdding({ parent: null })}>
                        Add article
                    </Button>
                    <Button size="sm" icon={<EditIcon />} onClick={() => setEditing(true)}>
                        Edit collection
                    </Button>
                    {canPublishAll && (
                        <Button size="sm" icon={<ApproveIcon />} onClick={() => setConfirmPublish(true)}>
                            Publish all{drafts > 0 ? ` (${drafts})` : ''}
                        </Button>
                    )}
                    <Button size="sm" variant="plain" icon={<DeleteIcon />} onClick={() => setConfirmDelete(true)}>
                        Delete
                    </Button>
                </div>
            )}

            {collection.locked && can('knowledge.manage') && (
                <Alert showIcon type="info" className="mb-4">
                    {can('settings.manage')
                        ? 'This collection is imported from the knowledge base files. Change the files and import them again (scripts/import-kb.mjs); edits made here are replaced by the next import.'
                        : 'This collection is imported from the knowledge base files, so only administrators change it. Suggest changes to the files instead.'}
                </Alert>
            )}

            {canManage && collection.status !== 'published' && (
                <Alert showIcon type="info" className="mb-4">
                    {collection.status === 'archived'
                        ? 'This collection is archived: it’s hidden from browsing. Edit it to publish it again.'
                        : 'This collection is a draft, so only editors can see it. Edit it and set it to Published when it’s ready.'}
                </Alert>
            )}

            {skipped.length > 0 && (
                <Alert showIcon closable type="warning" className="mb-4" onClose={() => setSkipped([])}>
                    <p>
                        {skipped.length === 1
                            ? '1 article is still a draft: it doesn’t pass the publish checklist yet.'
                            : `${skipped.length} articles are still drafts: they don’t pass the publish checklist yet.`}{' '}
                        {collection.locked
                            ? 'Fix them in the knowledge base files and import again, then publish.'
                            : 'Open each one, fix what’s missing and publish it.'}
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                        {skipped.map((s) => (
                            <li key={s.id}>
                                <Link href={getArticleEditPath(s.id)} className="font-semibold hover:underline">
                                    {s.title || 'Untitled'}
                                </Link>
                                : {s.reason}
                            </li>
                        ))}
                    </ul>
                </Alert>
            )}

            <Card bodyClass="p-0">
                {articles.length === 0 ? (
                    <EmptyState
                        icon={navigationIcon.article}
                        title="No articles in this collection yet"
                        description={
                            canManage
                                ? 'Add the first article. Articles are read in the order you set here, and can have sub-articles.'
                                : 'Its articles haven’t been published yet. Check back soon, or search for what you need.'
                        }
                        action={
                            canManage ? (
                                <Button
                                    size="sm"
                                    variant="solid"
                                    icon={<AddIcon />}
                                    onClick={() => setAdding({ parent: null })}
                                >
                                    Add article
                                </Button>
                            ) : (
                                <LinkButton size="sm" href={knowledgePath}>
                                    Browse knowledge
                                </LinkButton>
                            )
                        }
                    />
                ) : (
                    <CollectionTree
                        articles={articles}
                        products={products}
                        canManage={canManage}
                        busy={arranging}
                        onArrange={(arrangement, message) => void arrange(arrangement, message)}
                        onAddChild={(parent) => setAdding({ parent })}
                    />
                )}
            </Card>
            <p role="status" className="sr-only">
                {announcement}
            </p>

            {adding && (
                <NewArticleDialog
                    collection={collection}
                    parent={adding.parent ? { id: adding.parent.id, title: adding.parent.title } : null}
                    onClose={() => setAdding(null)}
                />
            )}
            {editing && (
                <CollectionDialog
                    collection={collection}
                    onClose={() => setEditing(false)}
                    onSaved={() => {
                        setEditing(false)
                        void refresh()
                    }}
                />
            )}
            <ConfirmDialog
                isOpen={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                type="danger"
                title="Delete this collection?"
                confirmText="Delete collection"
                onConfirm={() => void remove()}
                loading={deleting}
            >
                The collection and its reading order are deleted. This can’t be undone. Its{' '}
                {articleCount(articles.length)} are kept and can still be found, just no longer grouped (sub-articles
                become separate articles).
            </ConfirmDialog>
            <ConfirmDialog
                isOpen={confirmPublish}
                onClose={() => setConfirmPublish(false)}
                type="warning"
                title="Publish this collection?"
                confirmText="Publish all"
                onConfirm={() => void publishAll()}
                loading={publishing}
            >
                <p>
                    Publishes the {draftCount(drafts)}
                    {collection.status !== 'published' ? ' and the collection itself' : ''}.{' '}
                    {collection.clientId
                        ? `People assigned to ${collection.clientName ?? 'this client'}, editors and Copilot Studio keys for this client can then read them.`
                        : 'Everyone who signs in and every Copilot Studio key can then read them.'}
                </p>
                <p className="mt-2">
                    Articles that don’t pass the publish checklist (a summary, enough content, alt text on images) stay
                    drafts and are listed afterwards. Archived articles aren’t changed. You can unpublish any article
                    from its editor.
                </p>
            </ConfirmDialog>
        </div>
    )
}
