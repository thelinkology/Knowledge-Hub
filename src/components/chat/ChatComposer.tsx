'use client'

import { useEffect, useId, useRef } from 'react'
import { SendMessageIcon, StopIcon } from '@/configs/icons.config'
import { MAX_CHAT_QUESTION } from '@/@types/chat/Chat'
import classNames from '@/utils/classNames'

interface ChatComposerProps {
    value: string
    onChange: (value: string) => void
    onSend: () => void
    onStop: () => void
    /** An answer is being written: the button stops it */
    busy: boolean
    disabled: boolean
    autoFocus?: boolean
}

/** Where the question is typed: Enter sends, Shift+Enter starts a new line */
export default function ChatComposer({
    value,
    onChange,
    onSend,
    onStop,
    busy,
    disabled,
    autoFocus,
}: ChatComposerProps) {
    const ref = useRef<HTMLTextAreaElement>(null)
    const hintId = useId()

    // Grow with the text, up to about eight lines
    useEffect(() => {
        const el = ref.current
        if (!el) return
        el.style.height = 'auto'
        el.style.height = `${Math.min(el.scrollHeight, 220)}px`
    }, [value])

    useEffect(() => {
        if (autoFocus && !disabled) ref.current?.focus()
    }, [autoFocus, disabled])

    const canSend = !disabled && !busy && value.trim().length > 0
    return (
        <form
            className="flex items-end gap-2 rounded-2xl border border-gray-200 bg-white p-2 pl-4 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary dark:border-gray-700 dark:bg-gray-800"
            onSubmit={(e) => {
                e.preventDefault()
                if (canSend) onSend()
            }}
        >
            <label htmlFor={`${hintId}-input`} className="sr-only">
                Your question
            </label>
            <textarea
                ref={ref}
                id={`${hintId}-input`}
                rows={1}
                value={value}
                maxLength={MAX_CHAT_QUESTION}
                disabled={disabled}
                aria-describedby={hintId}
                placeholder={disabled ? 'Chat isn’t set up yet' : 'Ask about the hub, a client or a document…'}
                className="max-h-[220px] min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 text-gray-900 outline-none placeholder:text-gray-400 disabled:cursor-not-allowed dark:text-gray-100"
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        if (canSend) onSend()
                    }
                }}
            />
            <span id={hintId} className="sr-only">
                Enter sends; Shift+Enter starts a new line.
            </span>
            {busy ? (
                <button
                    type="button"
                    onClick={onStop}
                    aria-label="Stop the answer"
                    title="Stop"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300"
                >
                    <StopIcon aria-hidden className="text-base" />
                </button>
            ) : (
                <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Send"
                    title="Send (Enter)"
                    className={classNames(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                        canSend
                            ? 'bg-primary-solid text-on-primary-solid hover:bg-primary-solid-hover'
                            : 'cursor-not-allowed bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500',
                    )}
                >
                    <SendMessageIcon aria-hidden />
                </button>
            )}
        </form>
    )
}
