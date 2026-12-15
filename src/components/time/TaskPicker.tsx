'use client'

import { useMemo } from 'react'
import type { GroupBase, OptionProps } from 'react-select'
import Select from '@/components/ui/Select'
import SelectOption from '@/components/ui/Select/Option'
import { useSWRTimeTasks } from '@/services/time'
import { tryGetErrorMessage } from '@/utils/errors'
import { taskStatusLabel } from '@/@types/tasks/ClientTask'
import type { TimeTask, TimeTaskOption } from '@/@types/time/TimeEntry'

interface Option {
    value: string
    /** What the search looks through: the client, the number and the title */
    label: string
    task: TimeTask & Partial<Pick<TimeTaskOption, 'status'>>
}

const toOption = (task: Option['task']): Option => ({
    value: task.id,
    label: `${task.clientName} · ${task.code} ${task.title}`,
    task,
})

/** In the list the client is the group's heading, so an option is its number, title and (when done) status */
const TaskOption = (props: OptionProps<Option, false, GroupBase<Option>>) => (
    <SelectOption<Option>
        {...(props as unknown as OptionProps<Option>)}
        customLabel={({ task }) => (
            <span className="ml-2 flex min-w-0 items-baseline gap-2">
                <span className="shrink-0 text-xs font-semibold text-gray-500 tabular-nums dark:text-gray-400">
                    {task.code}
                </span>
                <span className="min-w-0 break-words">{task.title}</span>
                {task.status === 'done' && (
                    <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{taskStatusLabel.done}</span>
                )}
            </span>
        )}
    />
)

interface TaskPickerProps {
    inputId?: string
    value: TimeTask | null
    onChange: (task: TimeTask) => void
    /** Task ids left out (they already have a row) */
    exclude?: readonly string[]
    placeholder?: string
    size?: 'sm' | 'md'
    invalid?: boolean
    isDisabled?: boolean
    'aria-label'?: string
}

/** Picks the main task hours go on: every client's, grouped by client, searchable by client, number or title */
export default function TaskPicker({
    value,
    onChange,
    exclude = [],
    placeholder = 'Pick a client’s task…',
    ...select
}: TaskPickerProps) {
    const tasks = useSWRTimeTasks()
    const groups = useMemo<GroupBase<Option>[]>(() => {
        const byClient = new Map<string, { label: string; options: Option[] }>()
        for (const task of tasks.data ?? []) {
            if (exclude.includes(task.id)) continue
            const group = byClient.get(task.clientId) ?? { label: task.clientName, options: [] }
            group.options.push(toOption(task))
            byClient.set(task.clientId, group)
        }
        return [...byClient.values()]
    }, [tasks.data, exclude])

    return (
        <Select<Option, false, GroupBase<Option>>
            {...select}
            options={groups}
            isLoading={tasks.isLoading && !tasks.data}
            placeholder={placeholder}
            // A task finished long ago isn't in the list any more, but still shows as the value
            value={value && toOption(value)}
            onChange={(option) => option && onChange(option.task)}
            noOptionsMessage={({ inputValue }) =>
                tasks.error && !tasks.data
                    ? `The tasks couldn’t be loaded. ${tryGetErrorMessage(tasks.error)}`
                    : inputValue
                      ? 'No open task matches. Add it on the client’s Tasks tab first.'
                      : 'No open tasks. Add one on a client’s Tasks tab first.'
            }
            components={{ Option: TaskOption }}
            menuPortalTarget={typeof document === 'undefined' ? undefined : document.body}
            menuPosition="fixed"
            styles={{ menuPortal: (base) => ({ ...base, zIndex: 60 }) }}
        />
    )
}
