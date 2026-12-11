'use client'

import Link from 'next/link'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import MarkdownContent from '@/components/shared/MarkdownContent'
import ActivityTimeline from '@/components/activity/ActivityTimeline'
import { preloadClientAction, preloadClientTab } from './lazyClientSections'
import navigationIcon, { ActivityIcon, AddIcon, CodeIcon, EditIcon, StartIcon } from '@/configs/icons.config'
import { getClientPath, type ClientTab } from '@/configs/app.config'
import { useSWRClientActivity } from '@/services/activity'
import { tryGetErrorMessage } from '@/utils/errors'
import type { Client } from '@/@types/clients/Client'

interface ClientOverviewProps {
    client: Client
    canManage: boolean
    canRequirements: boolean
    onEdit: () => void
    /** Opens another tab of the client page (it lives in the URL) */
    onSelectTab: (tab: ClientTab) => void
    /** Opens the Claude Code dialog (editors) */
    onClaudeCode?: () => void
}

/** Latest entries shown here; the Activity tab has the rest */
const RECENT_ACTIVITY = 5
/** Fewer entries than this (and no notes) counts as a client that hasn't really started */
const FEW_ENTRIES = 3

/**
 * The client's summary, account notes and the latest activity. A client with no notes and hardly any activity gets
 * a "Get started" panel instead: add a task, start an intake, set up Claude Code.
 */
export default function ClientOverview({
    client,
    canManage,
    canRequirements,
    onEdit,
    onSelectTab,
    onClaudeCode,
}: ClientOverviewProps) {
    // The Activity tab's first page (same request, so opening "See all" is instant); only the newest few show here
    const activity = useSWRClientActivity(client.id, [], false)
    const entries = activity.data?.[0]?.entries ?? []
    const hasNotes = !!client.notes.trim()
    const starts = [
        canManage && {
            key: 'task',
            label: 'Add a task',
            icon: <AddIcon />,
            onClick: () => onSelectTab('tasks'),
            onPreload: () => preloadClientTab('tasks'),
        },
        canRequirements && {
            key: 'intake',
            label: 'Start an intake',
            icon: navigationIcon.intake,
            onClick: () => onSelectTab('intakes'),
            onPreload: () => preloadClientTab('intakes'),
        },
        canManage &&
            onClaudeCode && {
                key: 'claude-code',
                label: 'Set up Claude Code',
                icon: <CodeIcon />,
                onClick: onClaudeCode,
                onPreload: () => preloadClientAction('claudeCode'),
            },
    ].filter((start) => !!start)
    const gettingStarted = !hasNotes && !!activity.data && entries.length < FEW_ENTRIES && starts.length > 0

    const notes = hasNotes ? (
        <Card header={{ content: 'Account notes' }}>
            <MarkdownContent>{client.notes}</MarkdownContent>
        </Card>
    ) : !activity.data && !activity.error ? (
        // Whether to show "Get started" depends on the activity: wait for it rather than swap panels
        <Card>
            <Loading loading message="Loading the overview…" />
        </Card>
    ) : gettingStarted ? (
        <Card>
            <EmptyState
                icon={<StartIcon />}
                title="Get started"
                description={`Nothing much has happened on ${client.name} yet. Plan the work, capture the requirements, or set up a working folder for builds.`}
                action={
                    <div className="flex flex-wrap justify-center gap-2">
                        {starts.map((start) => (
                            <Button
                                key={start.key}
                                size="sm"
                                icon={start.icon}
                                onClick={start.onClick}
                                onPointerEnter={start.onPreload}
                                onFocus={start.onPreload}
                            >
                                {start.label}
                            </Button>
                        ))}
                    </div>
                }
            />
        </Card>
    ) : (
        <Card header={{ content: 'Account notes' }}>
            <EmptyState
                compact
                icon={<EditIcon />}
                title="No account notes yet"
                description={
                    canManage
                        ? 'Capture stakeholders, environments, decisions and history, so the next person on the account is up to speed.'
                        : 'Editors keep notes about this account here: stakeholders, environments and decisions.'
                }
                action={
                    canManage ? (
                        <Button size="sm" icon={<EditIcon />} onClick={onEdit}>
                            Add notes
                        </Button>
                    ) : undefined
                }
            />
        </Card>
    )

    return (
        <div className="space-y-6">
            {client.summary && <p className="max-w-3xl text-gray-700 dark:text-gray-200">{client.summary}</p>}
            <div className="grid gap-6 lg:grid-cols-3">
                <div className="min-w-0 lg:col-span-2">{notes}</div>
                <aside className="min-w-0">
                    <Card
                        header={{
                            content: 'Recent activity',
                            extra: entries.length > 0 && (
                                <Link
                                    href={getClientPath(client.id, 'activity')}
                                    scroll={false}
                                    onClick={(e) => {
                                        e.preventDefault()
                                        onSelectTab('activity')
                                    }}
                                    onPointerEnter={() => preloadClientTab('activity')}
                                    className="rounded-lg text-sm font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                >
                                    See all
                                </Link>
                            ),
                        }}
                    >
                        {activity.error && !activity.data ? (
                            <ErrorState
                                className="py-6"
                                title="Couldn’t load the activity"
                                message={`${tryGetErrorMessage(activity.error)} Check your connection and try again.`}
                                onRetry={() => void activity.mutate()}
                            />
                        ) : !activity.data ? (
                            <Loading loading message="Loading the activity…" />
                        ) : entries.length === 0 ? (
                            <EmptyState
                                compact
                                icon={<ActivityIcon />}
                                title="Nothing has happened yet"
                                description="Changes to tasks, issues, files, decisions and the calendar appear here."
                            />
                        ) : (
                            <ActivityTimeline entries={entries.slice(0, RECENT_ACTIVITY)} audience="team" stacked />
                        )}
                    </Card>
                </aside>
            </div>
        </div>
    )
}
