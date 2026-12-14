'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Segment from '@/components/ui/Segment'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import StatTile from '@/components/shared/StatTile'
import KnowledgeSearchBox from '@/components/knowledge/browse/KnowledgeSearchBox'
import ProductCards from '@/components/knowledge/browse/ProductCards'
import { getBrowseHref } from '@/components/knowledge/browse/browseParams'
import HomeLists from './HomeLists'
import HomeHeroBackdrop from './HomeHeroBackdrop'
import HomeOpenIssuesCard from './HomeOpenIssuesCard'
import HomeUpdatesCard from './HomeUpdatesCard'
import HomeMyWorkCard from './HomeMyWorkCard'
import HomeComingUpCard from './HomeComingUpCard'
import HomeIssueTiles, { TileLink } from './HomeIssueTiles'
import navigationIcon, { BoardIcon, EditIcon, IssueIcon, WarningIcon } from '@/configs/icons.config'
import {
    clientsPath,
    getKnowledgeSearchPath,
    issuesPath,
    knowledgePath,
    portalName,
    portalTagline,
    workloadPath,
} from '@/configs/app.config'
import { useHomeStore, useProductsStore } from '@/stores/AppStores'
import useSession from '@/utils/hooks/useSession'
import useUrlChoice from '@/utils/hooks/useUrlChoice'
import { HOME_SCOPES, type HomeScope } from '@/@types/reports/Overview'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'

/**
 * The home page: search first. Client accounts: their issues by status, their open issues and updates and the
 * latest customer-facing articles. Then products. The team: figures and a work list for themselves or the whole company
 * (`?scope=company`), updates, the week ahead, products (their built-in card images), recent knowledge,
 * clients and BRDs.
 */
export default function HomeClientPage() {
    usePageBreadcrumbs([{ label: 'Home' }])
    const router = useRouter()
    const { user, can } = useSession()
    const data = useHomeStore((s) => s.data)
    const error = useHomeStore((s) => s.error)
    const refresh = useHomeStore((s) => s.refresh)
    const products = useProductsStore((s) => s.data)
    const [scope, setScope] = useUrlChoice<HomeScope>('scope', HOME_SCOPES, 'me')
    const firstName = user?.name.trim().split(/\s+/)[0]
    // A client's people (the issue log, not the client pages): their open issues and updates come first
    const clientUser = can('issues.use') && !can('clients.manage')

    // The Company view needs the company's figures (the team only); otherwise the person's own
    const company = scope === 'company' && !!data?.companyWork
    const work = company ? data?.companyWork : data?.myWork

    const search = (q: string) => router.push(q ? getKnowledgeSearchPath(q) : knowledgePath)

    return (
        <>
            <section className="relative isolate mb-6 overflow-hidden rounded-2xl border border-gray-200 bg-primary-subtle px-4 py-8 sm:px-8 md:py-14 dark:border-gray-700">
                <HomeHeroBackdrop />
                <div className="animate-rise-in mx-auto max-w-3xl text-center">
                    <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-primary">{portalName}</div>
                    <h1 className="text-2xl md:text-4xl">{firstName ? `Welcome back, ${firstName}` : 'Welcome'}</h1>
                    <p className="mt-2 text-gray-600 dark:text-gray-300">
                        {portalTagline}{' '}
                        {can('library.read')
                            ? 'Search articles, best practices and reusable assets from past delivery work.'
                            : 'Search articles, how-tos and best practices from past delivery work.'}
                    </p>
                    <KnowledgeSearchBox onSearch={search} className="mt-6 text-left" />
                </div>
            </section>

            {!data ? (
                error ? (
                    <ErrorState message={error} onRetry={() => void refresh()} />
                ) : (
                    <Loading loading message="Loading your overview…" />
                )
            ) : (
                <div className="space-y-8">
                    {data.issueCounts ? (
                        <HomeIssueTiles counts={data.issueCounts} />
                    ) : (
                        <section aria-labelledby="home-glance-heading">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <h2 id="home-glance-heading" className="text-lg font-semibold">
                                    {company ? 'Across the company' : 'Your work'}
                                </h2>
                                {data.companyWork && (
                                    <Segment
                                        size="sm"
                                        value={scope}
                                        onChange={(value) => (value === 'me' || value === 'company') && setScope(value)}
                                        aria-label="Whose work"
                                    >
                                        <Segment.Item value="me" type="button">
                                            Me
                                        </Segment.Item>
                                        <Segment.Item value="company" type="button">
                                            Company
                                        </Segment.Item>
                                    </Segment>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                                {work && (
                                    <>
                                        <TileLink href={workloadPath}>
                                            <StatTile
                                                label={company ? 'Open tasks' : 'My open tasks'}
                                                tone="blue"
                                                value={work.openTasks.toLocaleString()}
                                                hint={company ? 'Every client' : undefined}
                                                icon={<BoardIcon />}
                                            />
                                        </TileLink>
                                        <TileLink href={issuesPath}>
                                            <StatTile
                                                label={company ? 'Open issues' : 'My open issues'}
                                                tone="violet"
                                                value={work.openIssues.toLocaleString()}
                                                hint={company ? 'Every client' : undefined}
                                                icon={<IssueIcon />}
                                            />
                                        </TileLink>
                                        <TileLink href={workloadPath}>
                                            <StatTile
                                                label="Overdue"
                                                tone={work.overdue ? 'rose' : undefined}
                                                value={work.overdue.toLocaleString()}
                                                hint={
                                                    !work.overdue
                                                        ? 'Nothing late'
                                                        : company
                                                          ? 'Tasks and issues past due'
                                                          : 'Assigned to you, past due'
                                                }
                                                icon={<WarningIcon />}
                                            />
                                        </TileLink>
                                    </>
                                )}
                                {can('knowledge.manage') && (
                                    <TileLink href={knowledgePath}>
                                        <StatTile
                                            label="Draft articles"
                                            tone="amber"
                                            value={data.counts.drafts.toLocaleString()}
                                            hint="Not published yet"
                                            icon={<EditIcon />}
                                        />
                                    </TileLink>
                                )}
                                {can('clients.read') && (
                                    <TileLink href={clientsPath}>
                                        <StatTile
                                            label="Clients"
                                            tone="teal"
                                            value={data.counts.clients.toLocaleString()}
                                            icon={navigationIcon.clients}
                                        />
                                    </TileLink>
                                )}
                            </div>
                        </section>
                    )}

                    {clientUser ? (
                        <div className="grid gap-6 lg:grid-cols-3">
                            <HomeOpenIssuesCard className="min-w-0 lg:col-span-2" />
                            <HomeUpdatesCard className="min-w-0" />
                        </div>
                    ) : (
                        work && (
                            <div className="grid gap-6 lg:grid-cols-3">
                                <HomeMyWorkCard
                                    work={work}
                                    scope={company ? 'company' : 'me'}
                                    today={data.today}
                                    className="min-w-0 lg:col-span-2"
                                />
                                <div className="min-w-0 space-y-6">
                                    {can('issues.use') && <HomeUpdatesCard />}
                                    <HomeComingUpCard items={data.comingUp} today={data.today} />
                                </div>
                            </div>
                        )
                    )}

                    {products && products.some((p) => p.active) && (
                        <section aria-labelledby="home-products-heading">
                            <div className="mb-3 flex items-baseline justify-between gap-2">
                                <h2 id="home-products-heading" className="text-lg font-semibold">
                                    Browse by product
                                </h2>
                                <Link href={getBrowseHref({})} className="text-sm text-primary hover:underline">
                                    All knowledge
                                </Link>
                            </div>
                            <ProductCards products={products} />
                        </section>
                    )}

                    <HomeLists overview={data} products={products} />
                </div>
            )}
        </>
    )
}
