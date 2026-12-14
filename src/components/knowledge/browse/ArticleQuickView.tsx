'use client'

import Button from '@/components/ui/Button'
import LinkButton from '@/components/ui/LinkButton'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import MarkdownContent from '@/components/shared/MarkdownContent'
import { ArticleKindTag, ProductTag, PublishStatusTag, ScopeLabel } from '@/components/shared/KnowledgeTags'
import { CloseIcon, EditIcon, ExternalLinkIcon } from '@/configs/icons.config'
import { getArticleEditPath, getArticlePath } from '@/configs/app.config'
import { useSWRArticleView } from '@/services/knowledge'
import { formatDate, fromNow } from '@/utils/dates'
import { tryGetErrorMessage } from '@/utils/errors'
import useSession from '@/utils/hooks/useSession'
import classNames from '@/utils/classNames'
import type { Product } from '@/@types/products/Product'

interface ArticleQuickViewProps {
    articleId: string
    products: Product[] | undefined
    onClose: () => void
    className?: string
}

/**
 * An article read in place, beside the documents (or in a drawer on smaller screens): its tags, who changed it
 * last and the whole body, with Open (the full reader: contents, outline, print) and, for editors, Edit. The
 * server decides what may be read, exactly as for the reader page.
 */
export default function ArticleQuickView({ articleId, products, onClose, className }: ArticleQuickViewProps) {
    const { can } = useSession()
    const view = useSWRArticleView(articleId)
    const article = view.data?.article

    return (
        <div className={classNames('flex h-full min-h-0 flex-col', className)}>
            <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-5 py-3 dark:border-gray-700">
                <span className="text-xs font-semibold tracking-wider text-gray-500 uppercase dark:text-gray-400">
                    Quick view
                </span>
                <div className="flex items-center gap-1">
                    {article && can('knowledge.manage') && (
                        <LinkButton
                            size="xs"
                            variant="plain"
                            icon={<EditIcon />}
                            href={getArticleEditPath(article.id)}
                            title="Edit"
                            aria-label={`Edit ${article.title}`}
                        />
                    )}
                    <LinkButton
                        size="xs"
                        variant="plain"
                        icon={<ExternalLinkIcon />}
                        href={getArticlePath(articleId)}
                        title="Open the article"
                        aria-label="Open the article"
                    />
                    <Button
                        size="xs"
                        variant="plain"
                        icon={<CloseIcon />}
                        onClick={onClose}
                        title="Close"
                        aria-label="Close the quick view"
                    />
                </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                {view.error && !view.data ? (
                    <ErrorState
                        title="Couldn’t open this article"
                        message={`${tryGetErrorMessage(view.error)} It may have been unpublished or removed.`}
                        onRetry={() => void view.mutate()}
                    />
                ) : !article ? (
                    <Loading loading message="Opening the article…" />
                ) : (
                    <article aria-labelledby="quick-view-title">
                        <h2 id="quick-view-title" className="text-xl leading-snug font-semibold">
                            {article.title}
                        </h2>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                            <ArticleKindTag kind={article.kind} />
                            <ProductTag productId={article.productId} products={products} />
                            {article.status !== 'published' && <PublishStatusTag status={article.status} />}
                            <ScopeLabel clientName={article.clientName} />
                        </div>
                        <p className="mt-2 text-xs text-gray-500 tabular-nums dark:text-gray-400">
                            Updated {fromNow(article.updatedAt)} ({formatDate(article.updatedAt)})
                            {article.updatedByName && ` by ${article.updatedByName}`}
                            {view.data?.collection && ` · In ${view.data.collection.title}`}
                        </p>
                        {article.summary && (
                            <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{article.summary}</p>
                        )}
                        <hr className="my-4 border-gray-200 dark:border-gray-700" />
                        {article.body.trim() ? (
                            <MarkdownContent className="text-sm">{article.body}</MarkdownContent>
                        ) : (
                            <p className="text-sm text-gray-500 italic dark:text-gray-400">
                                This article has no text yet.
                            </p>
                        )}
                        <div className="mt-6 border-t border-gray-200 pt-4 dark:border-gray-700">
                            <LinkButton size="sm" variant="solid" href={getArticlePath(article.id)}>
                                Open the full article
                            </LinkButton>
                        </div>
                    </article>
                )}
            </div>
        </div>
    )
}
