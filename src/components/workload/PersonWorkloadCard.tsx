'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Progress from '@/components/ui/Progress'
import UserAvatar from '@/components/shared/UserAvatar'
import navigationIcon, { AssigneeIcon, ExpandIcon, WarningIcon } from '@/configs/icons.config'
import { getClientPath, getIssuePath } from '@/configs/app.config'
import { formatDate } from '@/utils/dates'
import classNames from '@/utils/classNames'
import {
    WORK_STAGES,
    workStageBarClass,
    workStageLabel,
    type WorkItem,
    type WorkStage,
} from '@/@types/workload/Workload'
import type { PersonWorkload } from '@/utils/workload'

interface PersonWorkloadCardProps {
    person: PersonWorkload
    today: string
}

const itemHref = (item: WorkItem) =>
    item.kind === 'issue' ? getIssuePath(item.id) : getClientPath(item.clientId, 'tasks')

/** One person's work: how much is done, the split by stage, and (opened) the items themselves */
export default function PersonWorkloadCard({ person, today }: PersonWorkloadCardProps) {
    const id = useId()
    const [open, setOpen] = useState(false)
    const total = person.notDone + person.done
    // The list shows what is still to do; done work is only counted
    const openStages: WorkStage[] = WORK_STAGES.filter((s) => s !== 'done' && person.byStage[s].length > 0)

    return (
        <Card bodyClass="flex h-full flex-col gap-4" className="h-full">
            <div className="flex items-center gap-3">
                {person.personId ? (
                    <UserAvatar userId={person.personId} name={person.name} size={40} />
                ) : (
                    <span
                        aria-hidden
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-xl text-gray-500 dark:bg-gray-700 dark:text-gray-300"
                    >
                        <AssigneeIcon />
                    </span>
                )}
                <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-bold" title={person.name}>
                        {person.name}
                    </h3>
                    {person.overdue.length > 0 ? (
                        <p className="flex items-center gap-1 text-sm font-semibold text-error">
                            <WarningIcon aria-hidden /> {person.overdue.length} overdue
                        </p>
                    ) : (
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            {total ? 'Nothing overdue' : 'Nothing assigned'}
                        </p>
                    )}
                </div>
                <Progress
                    variant="circle"
                    className="w-14 shrink-0"
                    percent={person.percentDone}
                    width={56}
                    strokeWidth={8}
                    customColorClass="text-success"
                    customInfo={
                        <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                            {person.percentDone}%<span className="sr-only"> done</span>
                        </span>
                    }
                />
            </div>

            <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-gray-50 px-3 py-2 dark:bg-gray-700/50">
                    <dt className="text-xs text-gray-500 dark:text-gray-400">Not done</dt>
                    <dd className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">
                        {person.notDone}
                    </dd>
                </div>
                <div className="rounded-xl bg-gray-50 px-3 py-2 dark:bg-gray-700/50">
                    <dt className="text-xs text-gray-500 dark:text-gray-400">Done</dt>
                    <dd className="text-2xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{person.done}</dd>
                </div>
            </dl>

            {total > 0 && (
                <div>
                    <div className="flex h-2 gap-0.5" aria-hidden>
                        {WORK_STAGES.filter((s) => person.byStage[s].length > 0).map((stage) => (
                            <span
                                key={stage}
                                className={classNames(
                                    'h-full first:rounded-l last:rounded-r',
                                    workStageBarClass[stage],
                                )}
                                style={{ flexGrow: person.byStage[stage].length }}
                            />
                        ))}
                    </div>
                    <ul className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                        {WORK_STAGES.map((stage) => (
                            <li key={stage} className="flex items-center gap-1.5">
                                <span
                                    aria-hidden
                                    className={classNames('h-2 w-2 rounded-full', workStageBarClass[stage])}
                                />
                                <span className="text-gray-600 dark:text-gray-300">{workStageLabel[stage]}</span>
                                <span className="ml-auto font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                                    {person.byStage[stage].length}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {person.notDone > 0 && (
                <div className="mt-auto">
                    <Button
                        size="xs"
                        variant="plain"
                        block
                        aria-expanded={open}
                        aria-controls={`${id}-items`}
                        icon={<ExpandIcon className={classNames('transition-transform', open && 'rotate-180')} />}
                        onClick={() => setOpen(!open)}
                    >
                        {open ? 'Hide work' : `Show work (${person.notDone})`}
                    </Button>
                    {open && (
                        <div id={`${id}-items`} className="mt-2 flex flex-col gap-3">
                            {person.overdue.length > 0 && (
                                <WorkList title="Overdue" items={person.overdue} today={today} warn />
                            )}
                            {openStages.map((stage) => (
                                <WorkList
                                    key={stage}
                                    title={workStageLabel[stage]}
                                    dotClass={workStageBarClass[stage]}
                                    items={person.byStage[stage]}
                                    today={today}
                                />
                            ))}
                        </div>
                    )}
                </div>
            )}
        </Card>
    )
}

function WorkList({
    title,
    items,
    today,
    dotClass,
    warn,
}: {
    title: string
    items: WorkItem[]
    today: string
    dotClass?: string
    warn?: boolean
}) {
    return (
        <section>
            <h4
                className={classNames(
                    'mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide uppercase',
                    warn ? 'text-error' : 'text-gray-500 dark:text-gray-400',
                )}
            >
                {warn ? (
                    <WarningIcon aria-hidden />
                ) : (
                    <span aria-hidden className={classNames('h-2 w-2 rounded-full', dotClass)} />
                )}
                {title} ({items.length})
            </h4>
            <ul className="flex flex-col">
                {items.map((item) => {
                    const late = !!item.dueOn && item.dueOn < today
                    return (
                        <li key={`${item.kind}-${item.id}`}>
                            <Link
                                href={itemHref(item)}
                                className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-primary dark:hover:bg-gray-700/50"
                            >
                                <span aria-hidden className="mt-0.5 text-gray-400">
                                    {item.kind === 'issue' ? navigationIcon.issues : navigationIcon.tasks}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate font-semibold text-gray-900 dark:text-gray-100">
                                        <span className="text-gray-500 dark:text-gray-400">{item.code}</span>{' '}
                                        {item.title}
                                    </span>
                                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                        {item.clientName} · {item.statusLabel}
                                        {item.dueOn && (
                                            <span className={classNames(late && 'font-semibold text-error')}>
                                                {' '}
                                                · {late ? 'was due' : 'due'} {formatDate(item.dueOn)}
                                            </span>
                                        )}
                                    </span>
                                </span>
                            </Link>
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}
