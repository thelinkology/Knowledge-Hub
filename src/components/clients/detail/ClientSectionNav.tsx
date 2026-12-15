'use client'

import type { ReactNode } from 'react'
import Tabs from '@/components/ui/Tabs'
import navigationIcon, { CodeIcon, InfoIcon } from '@/configs/icons.config'
import type { ClientTab } from '@/configs/app.config'

export interface ClientSection {
    tab: ClientTab
    label: string
    icon: ReactNode
}

export interface ClientSectionGroup {
    key: string
    label: string
    icon: ReactNode
    /** What the group is for, under its sections */
    hint: string
    sections: ClientSection[]
}

/**
 * The client page's tabs, in five groups so the row stays short: what is happening (Work), what is being built
 * (Delivery), what was asked for (Requirements) and what to read (Resources). Requirements is for those who manage
 * requirements only.
 */
export function clientSectionGroups(canRequirements: boolean): ClientSectionGroup[] {
    return [
        {
            key: 'overview',
            label: 'Overview',
            icon: <InfoIcon />,
            hint: '',
            sections: [{ tab: 'overview', label: 'Overview', icon: <InfoIcon /> }],
        },
        {
            key: 'work',
            label: 'Work',
            icon: navigationIcon.tasks,
            hint: 'Day-to-day work with the client',
            sections: [
                { tab: 'tasks', label: 'Tasks', icon: navigationIcon.tasks },
                { tab: 'issues', label: 'Issues', icon: navigationIcon.issues },
                { tab: 'time', label: 'Time', icon: navigationIcon.time },
                { tab: 'calendar', label: 'Calendar', icon: navigationIcon.calendar },
                { tab: 'activity', label: 'Activity', icon: navigationIcon.activity },
            ],
        },
        {
            key: 'delivery',
            label: 'Delivery',
            icon: <CodeIcon />,
            hint: 'What is being built, and the decisions behind it',
            sections: [
                { tab: 'instructions', label: 'Instructions', icon: navigationIcon.agent },
                { tab: 'decisions', label: 'Decision log', icon: navigationIcon.decisions },
                { tab: 'files', label: 'Builds & files', icon: navigationIcon.folder },
            ],
        },
        ...(canRequirements
            ? [
                  {
                      key: 'requirements',
                      label: 'Requirements',
                      icon: navigationIcon.intake,
                      hint: 'What the client asked for',
                      sections: [
                          { tab: 'intakes' as const, label: 'Intakes', icon: navigationIcon.intake },
                          { tab: 'brds' as const, label: 'BRDs', icon: navigationIcon.brd },
                      ],
                  },
              ]
            : []),
        {
            key: 'resources',
            label: 'Resources',
            icon: navigationIcon.knowledge,
            hint: 'Articles and library assets for this client',
            sections: [
                { tab: 'knowledge', label: 'Knowledge', icon: navigationIcon.knowledge },
                { tab: 'library', label: 'Library', icon: navigationIcon.library },
            ],
        },
    ]
}

interface ClientSectionNavProps {
    groups: ClientSectionGroup[]
    tab: ClientTab
    onSelect: (tab: ClientTab) => void
    /** Only Overview can be chosen (the edit form is open) */
    disabled?: boolean
    /** The pointer or focus is on a section (or a group, for its first): start loading its code */
    onPreload?: (tab: ClientTab) => void
}

/**
 * Two rows: the groups, then the open group's sections as pills. Choosing a group opens its first section.
 */
export default function ClientSectionNav({ groups, tab, onSelect, disabled, onPreload }: ClientSectionNavProps) {
    const group = groups.find((g) => g.sections.some((s) => s.tab === tab)) ?? groups[0]

    return (
        <div className="mb-6">
            <Tabs
                value={group.key}
                onChange={(key) => {
                    const next = groups.find((g) => g.key === key)
                    if (next) onSelect(next.sections[0].tab)
                }}
            >
                <Tabs.TabList aria-label="Client sections">
                    {groups.map((g) => (
                        <Tabs.TabNav
                            key={g.key}
                            value={g.key}
                            icon={g.icon}
                            disabled={disabled && g.key !== 'overview'}
                            onPointerEnter={() => onPreload?.(g.sections[0].tab)}
                            onFocus={() => onPreload?.(g.sections[0].tab)}
                        >
                            {g.label}
                        </Tabs.TabNav>
                    ))}
                </Tabs.TabList>
            </Tabs>
            {group.sections.length > 1 && (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Tabs
                        variant="pill"
                        className="max-w-full min-w-0"
                        value={tab}
                        onChange={(value) => onSelect(value as ClientTab)}
                    >
                        <Tabs.TabList aria-label={group.label} className="gap-1">
                            {group.sections.map((s) => (
                                <Tabs.TabNav
                                    key={s.tab}
                                    value={s.tab}
                                    icon={s.icon}
                                    disabled={disabled}
                                    className="mr-0 px-4 py-1.5 text-sm"
                                    onPointerEnter={() => onPreload?.(s.tab)}
                                    onFocus={() => onPreload?.(s.tab)}
                                >
                                    {s.label}
                                </Tabs.TabNav>
                            ))}
                        </Tabs.TabList>
                    </Tabs>
                    <span className="text-sm text-gray-500 dark:text-gray-400">{group.hint}</span>
                </div>
            )}
        </div>
    )
}
