'use client'

import { useMemo, useState } from 'react'
import Card from '@/components/ui/Card'
import Select from '@/components/ui/Select'
import Segment from '@/components/ui/Segment'
import PageHeader from '@/components/shared/PageHeader'
import StatTile from '@/components/shared/StatTile'
import ErrorState from '@/components/shared/ErrorState'
import EmptyState from '@/components/shared/EmptyState'
import Loading from '@/components/shared/Loading'
import WorkloadChart from './WorkloadChart'
import PersonWorkloadCard from './PersonWorkloadCard'
import navigationIcon, { AssigneeIcon, CheckIcon, WarningIcon } from '@/configs/icons.config'
import { homePath } from '@/configs/app.config'
import { useSWRWorkload } from '@/services/workload'
import { buildWorkload } from '@/utils/workload'
import { tryGetErrorMessage } from '@/utils/errors'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import { useMutedCanvas } from '@/utils/hooks/usePageCanvas'
import type { WorkItem } from '@/@types/workload/Workload'

type KindFilter = 'all' | WorkItem['kind']

const KINDS: { value: KindFilter; label: string }[] = [
    { value: 'all', label: 'Tasks & issues' },
    { value: 'task', label: 'Tasks' },
    { value: 'issue', label: 'Issues' },
]

/**
 * Team workload (Workspace › Workload): every client's tasks and issues by the person they're assigned to, so you
 * can see who has too much, what is overdue and what nobody has picked up.
 */
export default function WorkloadClientPage() {
    useMutedCanvas()
    usePageBreadcrumbs([{ label: 'Home', href: homePath }, { label: 'Team workload' }])
    const workload = useSWRWorkload()
    const [clientId, setClientId] = useState('')
    const [kind, setKind] = useState<KindFilter>('all')

    const data = workload.data
    const clientOptions = useMemo(() => {
        const names = new Map<string, string>()
        for (const item of data?.items ?? []) names.set(item.clientId, item.clientName)
        return [
            { value: '', label: 'All clients' },
            ...[...names].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
        ]
    }, [data])

    const people = useMemo(() => {
        if (!data) return []
        const items = data.items.filter(
            (item) => (!clientId || item.clientId === clientId) && (kind === 'all' || item.kind === kind),
        )
        return buildWorkload(items, data.people, data.today)
    }, [data, clientId, kind])

    // Totals count each item once, however many people it is assigned to
    const totals = useMemo(() => {
        const seen = new Map<string, WorkItem>()
        for (const p of people)
            for (const list of Object.values(p.byStage)) for (const i of list) seen.set(`${i.kind}-${i.id}`, i)
        const items = [...seen.values()]
        const open = items.filter((i) => i.stage !== 'done')
        return {
            open: open.length,
            overdue: open.filter((i) => i.dueOn && data && i.dueOn < data.today).length,
            unassigned: open.filter((i) => i.assigneeIds.length === 0).length,
            done: items.length - open.length,
        }
    }, [people, data])

    return (
        <>
            <PageHeader
                eyebrow="Workspace"
                title="Team workload"
                description="Every client’s tasks and issues by the person they’re assigned to: who has the most on, what is overdue and what nobody has picked up. Done counts the last 90 days."
            />

            {workload.error && !data ? (
                <ErrorState
                    title="Couldn’t load the workload"
                    message={`${tryGetErrorMessage(workload.error)} Check your connection and try again.`}
                    onRetry={() => void workload.mutate()}
                />
            ) : !data ? (
                <Loading loading message="Loading the team’s work…" />
            ) : (
                <div className="flex flex-col gap-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <div className="w-full sm:w-64">
                            <Select
                                size="sm"
                                aria-label="Client"
                                options={clientOptions}
                                value={clientOptions.find((o) => o.value === clientId)}
                                onChange={(option) => setClientId(option?.value ?? '')}
                            />
                        </div>
                        <Segment
                            size="sm"
                            value={kind}
                            onChange={(value) => typeof value === 'string' && value && setKind(value as KindFilter)}
                            aria-label="Show"
                        >
                            {KINDS.map((k) => (
                                <Segment.Item key={k.value} value={k.value} type="button">
                                    {k.label}
                                </Segment.Item>
                            ))}
                        </Segment>
                    </div>

                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <StatTile label="Not done" value={totals.open} icon={navigationIcon.tasks} tone="blue" />
                        <StatTile label="Overdue" value={totals.overdue} icon={<WarningIcon />} tone="rose" />
                        <StatTile label="Unassigned" value={totals.unassigned} icon={<AssigneeIcon />} tone="amber" />
                        <StatTile label="Done (90 days)" value={totals.done} icon={<CheckIcon />} tone="green" />
                    </div>

                    {people.length === 0 ? (
                        <EmptyState
                            icon={navigationIcon.workload}
                            title="No work to show"
                            description="Nobody works on clients yet, or nothing matches the filters."
                        />
                    ) : (
                        <>
                            <Card header={{ content: 'Workload by person' }}>
                                <WorkloadChart people={people} />
                            </Card>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                                {people.map((person) => (
                                    <PersonWorkloadCard
                                        key={person.personId ?? 'unassigned'}
                                        person={person}
                                        today={data.today}
                                    />
                                ))}
                            </div>
                        </>
                    )}
                </div>
            )}
        </>
    )
}
