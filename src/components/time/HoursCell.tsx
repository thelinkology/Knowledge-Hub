'use client'

import { useState, type KeyboardEvent } from 'react'
import { NoteIcon } from '@/configs/icons.config'
import { formatHours, parseHours, sumMinutes } from '@/utils/timeTracking'
import classNames from '@/utils/classNames'
import type { TimeEntry } from '@/@types/time/TimeEntry'

interface HoursCellProps {
    entries: TimeEntry[]
    /** The week is submitted: show the hours, don't change them */
    locked?: boolean
    /** "T-001 Phase 1, Mon 14 Dec" */
    label: string
    /** Saves the day's hours (0 = clear it); false = not saved, so what was typed stays to try again */
    onSave: (minutes: number) => Promise<boolean>
    /** Opens the entry (or a new one) for its description and scope */
    onOpen: () => void
    /** Several entries on the day: shows them one by one */
    onShowEntries: () => void
}

const boxClass =
    'h-10 w-full rounded-xl border text-center text-sm font-semibold tabular-nums transition focus:outline-none focus:ring-1'

/**
 * One task on one day of the timesheet. Type the hours ("7", "7.5", "7:30") and leave the cell or press Enter to
 * save; Escape puts back what was there. A day with several entries is their total, and opens them instead.
 */
export default function HoursCell({ entries, locked, label, onSave, onOpen, onShowEntries }: HoursCellProps) {
    /** What is being typed; null = showing what is saved */
    const [draft, setDraft] = useState<string | null>(null)
    const [invalid, setInvalid] = useState(false)
    const [saving, setSaving] = useState(false)
    const minutes = sumMinutes(entries)
    const saved = minutes ? formatHours(minutes) : ''
    const entry = entries[0]

    const unscopedDot = entry && !entry.scoped && (
        <span
            className="pointer-events-none absolute top-1.5 left-1.5 h-1.5 w-1.5 rounded-full bg-chart-other"
            title="Not scoped"
        >
            <span className="sr-only">Not scoped</span>
        </span>
    )

    const reset = () => {
        setDraft(null)
        setInvalid(false)
    }

    const commit = async () => {
        if (draft === null || saving) return
        const next = parseHours(draft)
        if (next === minutes) return reset()
        if (next === null) return setInvalid(true)
        setInvalid(false)
        setSaving(true)
        const ok = await onSave(next)
        setSaving(false)
        if (ok) reset()
        else setInvalid(true)
    }

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            event.preventDefault()
            void commit()
        } else if (event.key === 'Escape') {
            reset()
        }
    }

    if (entries.length > 1)
        return (
            <button
                type="button"
                onClick={onShowEntries}
                title={`${entries.length} entries: open them`}
                aria-label={`${label}: ${saved}, ${entries.length} entries. Open them`}
                className={classNames(
                    boxClass,
                    'relative border-gray-200 bg-white text-gray-900 hover:border-primary hover:text-primary focus-visible:ring-primary dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100',
                )}
            >
                {saved}
                <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-solid px-1 text-[10px] text-on-primary-solid">
                    {entries.length}
                </span>
            </button>
        )

    if (locked)
        return (
            <div
                title={entry?.note || undefined}
                className={classNames(
                    'relative flex h-10 items-center justify-center text-sm tabular-nums',
                    minutes ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400',
                )}
            >
                {saved || '–'}
                {unscopedDot}
            </div>
        )

    return (
        <div className="group/cell relative">
            <input
                type="text"
                inputMode="text"
                autoComplete="off"
                aria-label={label}
                aria-invalid={invalid}
                title={invalid ? 'Enter hours like 7, 7.5 or 7:30 (24 at most)' : entry?.note || undefined}
                placeholder="–"
                value={draft ?? saved}
                readOnly={saving}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                    setDraft(e.target.value)
                    setInvalid(false)
                }}
                onBlur={() => void commit()}
                onKeyDown={onKeyDown}
                className={classNames(
                    boxClass,
                    'px-1 text-gray-900 placeholder:font-normal placeholder:text-gray-400 dark:text-gray-100',
                    invalid
                        ? 'border-error bg-error-subtle focus:ring-error'
                        : 'focus:border-primary focus:bg-white focus:ring-primary dark:focus:bg-gray-800',
                    !invalid &&
                        (minutes
                            ? 'border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800'
                            : 'border-transparent bg-gray-100 hover:border-gray-300 dark:bg-gray-700/60 dark:hover:border-gray-500'),
                    saving && 'animate-pulse',
                )}
            />
            {unscopedDot}
            {entry && (
                <button
                    type="button"
                    onClick={onOpen}
                    aria-label={`${label}: ${entry.note ? 'description' : 'add a description'} and details`}
                    title={entry.note || 'Add a description'}
                    className={classNames(
                        'absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-gray-200 bg-white text-xs shadow-sm transition hover:border-primary hover:text-primary focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-primary dark:border-gray-600 dark:bg-gray-800',
                        entry.note
                            ? 'text-primary'
                            : 'text-gray-500 opacity-0 group-focus-within/cell:opacity-100 group-hover/cell:opacity-100 dark:text-gray-400',
                    )}
                >
                    <NoteIcon aria-hidden />
                </button>
            )}
        </div>
    )
}
