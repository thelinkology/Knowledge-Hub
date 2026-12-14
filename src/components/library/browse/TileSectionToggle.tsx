'use client'

import type { ReactNode } from 'react'
import { ExpandIcon } from '@/configs/icons.config'
import classNames from '@/utils/classNames'

interface TileSectionToggleProps {
    open: boolean
    onToggle: () => void
    /** The line's text: "24 assets not in a folder", "Favorites" */
    children: ReactNode
    /** Right of the text, outside the button (e.g. "See all") */
    extra?: ReactNode
    id?: string
}

/** The quiet line that opens and closes a group of asset tiles in the library (a chevron and a count) */
export default function TileSectionToggle({ open, onToggle, children, extra, id }: TileSectionToggleProps) {
    return (
        <div className="flex items-center justify-between gap-3">
            <button
                type="button"
                id={id}
                onClick={onToggle}
                aria-expanded={open}
                className="flex min-w-0 items-center gap-2 rounded-xl px-1 py-2 text-left text-sm font-semibold text-gray-600 transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary dark:text-gray-300"
            >
                <ExpandIcon
                    aria-hidden
                    className={classNames(
                        'shrink-0 transition-transform motion-reduce:transition-none',
                        !open && '-rotate-90',
                    )}
                />
                {children}
            </button>
            {extra}
        </div>
    )
}
