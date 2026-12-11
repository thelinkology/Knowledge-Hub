'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/ui/Button'
import PageHeader from '@/components/shared/PageHeader'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import StatTile from '@/components/shared/StatTile'
import { ClientStatusTag, ProductTags } from '@/components/shared/KnowledgeTags'
import ClientOverview from './ClientOverview'
import ClientEditForm from './ClientEditForm'
import DeleteClientDialog from './DeleteClientDialog'
import ClientSectionNav, { clientSectionGroups } from './ClientSectionNav'
import ClientKnowledgeTab from '@/components/clients/tabs/ClientKnowledgeTab'
import ClientLibraryTab from '@/components/clients/tabs/ClientLibraryTab'
import ClientIntakesTab from '@/components/clients/tabs/ClientIntakesTab'
import ClientBrdsTab from '@/components/clients/tabs/ClientBrdsTab'
import ClientInstructionsTab from '@/components/clients/tabs/ClientInstructionsTab'
import ClientFilesTab from '@/components/clients/tabs/ClientFilesTab'
import ClientDecisionsTab from '@/components/clients/tabs/ClientDecisionsTab'
import ClientTasksTab from '@/components/clients/tabs/ClientTasksTab'
import ClientIssuesTab from '@/components/clients/tabs/ClientIssuesTab'
import ClientCalendarTab from '@/components/clients/tabs/ClientCalendarTab'
import ClientActivityTab from '@/components/clients/tabs/ClientActivityTab'
import ClaudeCodeDialog from '@/components/clients/workspace/ClaudeCodeDialog'
import navigationIcon, { CodeIcon, DeleteIcon, EditIcon, ExternalLinkIcon, PeopleIcon } from '@/configs/icons.config'
import { clientsPath, getClientPath, type ClientTab } from '@/configs/app.config'
import { useClientStore, useProductsStore } from '@/stores/AppStores'
import useSession from '@/utils/hooks/useSession'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import classNames from '@/utils/classNames'
import type { Client } from '@/@types/clients/Client'

interface ClientClientPageProps {
    clientId: string
}

/** One client: their details and notes, and everything that belongs to them, in tabs (?tab=) */
export default function ClientClientPage({ clientId }: ClientClientPageProps) {
    const client = useClientStore(clientId, (s) => s.data)
    const error = useClientStore(clientId, (s) => s.error)
    const refresh = useClientStore(clientId, (s) => s.refresh)

    usePageBreadcrumbs([{ label: 'Clients', href: clientsPath }, { label: client?.name ?? 'Client' }])

    if (!client)
        return error ? (
            <ErrorState message={error} onRetry={() => void refresh()} />
        ) : (
            <Loading loading message="Opening the client…" />
        )
    return <ClientView client={client} />
}

/** "contoso.com" for a website link */
const websiteHost = (url: string) => {
    try {
        return new URL(url).host.replace(/^www\./, '')
    } catch {
        return url
    }
}

function ClientView({ client }: { client: Client }) {
    const { can } = useSession()
    const canManage = can('clients.manage')
    const canRequirements = can('requirements.manage')
    const products = useProductsStore((s) => s.data)
    const searchParams = useSearchParams()
    const [editing, setEditing] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [claudeCode, setClaudeCode] = useState(false)

    const groups = clientSectionGroups(canRequirements)
    const tabs = groups.flatMap((g) => g.sections.map((section) => section.tab))
    const requested = searchParams.get('tab') as ClientTab | null
    const tab: ClientTab = requested && tabs.includes(requested) ? requested : 'overview'
    const sectionLabel = groups.flatMap((g) => g.sections).find((section) => section.tab === tab)?.label

    // The tab lives in the URL (?tab=), so it can be shared and survives a reload; no server round trip
    const selectTab = (next: ClientTab) => window.history.replaceState(null, '', getClientPath(client.id, next))

    const startEditing = () => {
        selectTab('overview')
        setEditing(true)
    }

    const option = { id: client.id, name: client.name }
    const tiles: { tab: ClientTab; label: string; count: number; icon: ReactNode }[] = [
        { tab: 'knowledge', label: 'Articles', count: client.counts.articles, icon: navigationIcon.article },
        { tab: 'library', label: 'Library assets', count: client.counts.assets, icon: navigationIcon.library },
        ...(canRequirements
            ? [
                  {
                      tab: 'intakes' as const,
                      label: 'Intakes',
                      count: client.counts.intakes,
                      icon: navigationIcon.intake,
                  },
                  { tab: 'brds' as const, label: 'BRDs', count: client.counts.brds, icon: navigationIcon.brd },
              ]
            : []),
    ]

    return (
        <>
            <PageHeader
                eyebrow="Client"
                title={client.name}
                description={
                    <div className="flex flex-col gap-2">
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                            <ClientStatusTag status={client.status} />
                            {client.industry && <span>{client.industry}</span>}
                            {client.website && (
                                <a
                                    href={client.website}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-primary hover:underline"
                                >
                                    {websiteHost(client.website)}
                                    <ExternalLinkIcon aria-hidden />
                                    <span className="sr-only">(opens in a new tab)</span>
                                </a>
                            )}
                            {client.ownerName && (
                                <span className="inline-flex items-center gap-1">
                                    <PeopleIcon aria-hidden /> Owner: {client.ownerName}
                                </span>
                            )}
                        </span>
                        {client.productIds.length > 0 && (
                            <ProductTags productIds={client.productIds} products={products} />
                        )}
                    </div>
                }
                actions={
                    canManage && (
                        <>
                            <Button size="sm" icon={<CodeIcon />} onClick={() => setClaudeCode(true)}>
                                Claude Code
                            </Button>
                            <Button size="sm" icon={<EditIcon />} onClick={startEditing} disabled={editing}>
                                Edit client
                            </Button>
                            <Button
                                size="sm"
                                variant="plain"
                                icon={<DeleteIcon />}
                                aria-label={`Delete ${client.name}`}
                                onClick={() => setConfirmDelete(true)}
                            />
                        </>
                    )
                }
            />

            <div className={classNames('mb-6 grid grid-cols-2 gap-3', tiles.length > 2 && 'md:grid-cols-4')}>
                {tiles.map((tile) => {
                    const stat = (
                        <StatTile
                            label={tile.label}
                            value={tile.count.toLocaleString()}
                            icon={tile.icon}
                            className={classNames(
                                'h-full',
                                tab === tile.tab && 'border-primary dark:border-primary',
                                !editing && 'transition group-hover:border-primary',
                            )}
                        />
                    )
                    // While the edit form is open, switching tabs would drop it, so the tiles are just numbers
                    return editing ? (
                        <div key={tile.tab}>{stat}</div>
                    ) : (
                        <Link
                            key={tile.tab}
                            href={getClientPath(client.id, tile.tab)}
                            scroll={false}
                            onClick={(e) => {
                                e.preventDefault()
                                selectTab(tile.tab)
                            }}
                            aria-current={tab === tile.tab ? 'true' : undefined}
                            className="group rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                            {stat}
                        </Link>
                    )
                })}
            </div>

            <ClientSectionNav groups={groups} tab={tab} onSelect={selectTab} disabled={editing} />

            {/* Only the open section is mounted: each loads its own data */}
            <div role="tabpanel" aria-label={sectionLabel}>
                {tab === 'overview' &&
                    (editing ? (
                        <ClientEditForm client={client} onDone={() => setEditing(false)} />
                    ) : (
                        <ClientOverview client={client} canManage={canManage} onEdit={startEditing} />
                    ))}
                {tab === 'tasks' && <ClientTasksTab clientId={client.id} />}
                {tab === 'issues' && <ClientIssuesTab clientId={client.id} />}
                {tab === 'calendar' && <ClientCalendarTab clientId={client.id} />}
                {tab === 'activity' && <ClientActivityTab clientId={client.id} />}
                {tab === 'instructions' && <ClientInstructionsTab client={client} />}
                {tab === 'decisions' && <ClientDecisionsTab client={client} />}
                {tab === 'files' && <ClientFilesTab client={client} />}
                {tab === 'intakes' && <ClientIntakesTab clientId={client.id} />}
                {tab === 'brds' && <ClientBrdsTab clientId={client.id} />}
                {tab === 'knowledge' && <ClientKnowledgeTab client={option} />}
                {tab === 'library' && <ClientLibraryTab client={option} />}
            </div>

            {canManage && claudeCode && <ClaudeCodeDialog client={client} onClose={() => setClaudeCode(false)} />}
            {canManage && (
                <DeleteClientDialog client={client} isOpen={confirmDelete} onClose={() => setConfirmDelete(false)} />
            )}
        </>
    )
}
