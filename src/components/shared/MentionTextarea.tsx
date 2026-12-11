'use client'

import { useId, useRef, useState, type KeyboardEvent, type TextareaHTMLAttributes } from 'react'
import UserAvatar from '@/components/shared/UserAvatar'
import { insertMention, mentionQueryAt, suggestPeople, type MentionPerson } from '@/utils/mentions'
import classNames from '@/utils/classNames'

interface MentionTextareaProps extends Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    'value' | 'onChange' | 'onKeyDown'
> {
    value: string
    onChange: (value: string) => void
    /** The people who may be @mentioned */
    people: readonly MentionPerson[]
    /** Keys the suggestion list doesn't use (e.g. Ctrl+Enter to send) */
    onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void
}

/**
 * A textarea that suggests people while "@name" is typed: ↑/↓ choose, Enter or Tab inserts, Escape closes.
 * The suggestions are a listbox tied to the textarea (aria-activedescendant), so screen readers follow them.
 */
export default function MentionTextarea({
    value,
    onChange,
    people,
    onKeyDown,
    className,
    ...rest
}: MentionTextareaProps) {
    const id = useId()
    const ref = useRef<HTMLTextAreaElement | null>(null)
    const [caret, setCaret] = useState(0)
    const [active, setActive] = useState(0)
    const [dismissedAt, setDismissedAt] = useState<number | null>(null)

    const query = mentionQueryAt(value, caret)
    const suggestions = query && query.start !== dismissedAt ? suggestPeople(people, query.query) : []
    const open = suggestions.length > 0
    const highlighted = Math.min(active, suggestions.length - 1)

    const choose = (person: MentionPerson) => {
        if (!query) return
        const next = insertMention(value, query.start, caret, person.name)
        onChange(next.value)
        setCaret(next.caret)
        setActive(0)
        requestAnimationFrame(() => {
            ref.current?.focus()
            ref.current?.setSelectionRange(next.caret, next.caret)
        })
    }

    const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (open) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const step = event.key === 'ArrowDown' ? 1 : -1
                setActive((highlighted + step + suggestions.length) % suggestions.length)
                return
            }
            if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey) || event.key === 'Tab') {
                event.preventDefault()
                choose(suggestions[highlighted])
                return
            }
            if (event.key === 'Escape') {
                event.preventDefault()
                setDismissedAt(query!.start)
                return
            }
        }
        onKeyDown?.(event)
    }

    const track = () => setCaret(ref.current?.selectionStart ?? value.length)

    return (
        <div className="relative">
            <textarea
                ref={ref}
                value={value}
                onChange={(e) => {
                    onChange(e.target.value)
                    setCaret(e.target.selectionStart)
                    setActive(0)
                }}
                onKeyDown={keyDown}
                onKeyUp={track}
                onClick={track}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open}
                aria-controls={open ? `${id}-people` : undefined}
                aria-activedescendant={open ? `${id}-person-${highlighted}` : undefined}
                className={className}
                {...rest}
            />
            {open && (
                <ul
                    id={`${id}-people`}
                    role="listbox"
                    aria-label="People to mention"
                    className="absolute bottom-full left-0 z-30 mb-1 max-h-60 w-64 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
                >
                    {suggestions.map((person, i) => (
                        <li
                            key={person.id}
                            id={`${id}-person-${i}`}
                            role="option"
                            aria-selected={i === highlighted}
                            // Keep the textarea's focus (and caret) while choosing with the mouse
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => choose(person)}
                            className={classNames(
                                'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm',
                                i === highlighted
                                    ? 'bg-primary-subtle text-primary'
                                    : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700',
                            )}
                        >
                            <UserAvatar userId={person.id} name={person.name} size={22} />
                            <span className="truncate">{person.name}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
