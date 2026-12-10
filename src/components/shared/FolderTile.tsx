'use client'

import type { ReactNode } from 'react'
import { FolderIcon } from '@/configs/icons.config'
import classNames from '@/utils/classNames'

interface BrowserTileProps {
    /** Left of the name: a folder, a file-type icon */
    icon: ReactNode
    name: string
    /** The line under the name: "3 files · 2.0 MB", "Empty" */
    meta: ReactNode
    /** Opens the folder or file */
    onOpen: () => void
    /** Hover text for the open button */
    title?: string
    /** Beside the name: a status tag, a lock */
    badge?: ReactNode
    /** Right-hand extras (a "…" menu); kept outside the open button */
    action?: ReactNode
    /** Shown but not openable (a deleted file): faded, name struck through */
    disabled?: boolean
}

/** A tile in a file browser (library, client files): lifts on hover, click to open, "…" for the rest */
export function BrowserTile({ icon, name, meta, onOpen, title, badge, action, disabled = false }: BrowserTileProps) {
    return (
        <div
            className={classNames(
                'flex h-full items-center rounded-2xl border border-gray-200 bg-white transition-shadow duration-200 dark:border-gray-700 dark:bg-gray-800',
                disabled ? 'opacity-60' : 'hover:shadow-lg dark:hover:border-gray-600',
            )}
        >
            <button
                type="button"
                onClick={onOpen}
                disabled={disabled}
                title={title ?? `Open ${name}`}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-4 text-left focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-default"
            >
                {icon}
                <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-2">
                        <span
                            className={classNames(
                                'truncate font-semibold text-gray-900 dark:text-gray-100',
                                disabled && 'line-through',
                            )}
                        >
                            {name}
                        </span>
                        {badge}
                    </span>
                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{meta}</span>
                </span>
            </button>
            {action && <span className="flex shrink-0 items-center gap-1 pr-3">{action}</span>}
        </div>
    )
}

/** A folder in a file browser: click to go inside */
export default function FolderTile(props: Omit<BrowserTileProps, 'icon' | 'disabled'>) {
    return <BrowserTile icon={<FolderIcon aria-hidden className="shrink-0 text-4xl text-folder" />} {...props} />
}
