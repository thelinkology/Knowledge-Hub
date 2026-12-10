'use client'

import type { ReactNode } from 'react'
import { FolderIcon } from '@/configs/icons.config'

interface FolderTileProps {
    name: string
    /** The line under the name: "3 files · 2.0 MB", "Empty" */
    meta: ReactNode
    /** Opens the folder */
    onOpen: () => void
    /** Beside the name: a status tag, a lock */
    badge?: ReactNode
    /** Top-right actions (a "…" menu); kept outside the open button */
    action?: ReactNode
}

/** A folder in a file browser (library, client files): click to go inside */
export default function FolderTile({ name, meta, onOpen, badge, action }: FolderTileProps) {
    return (
        <div className="relative flex h-full items-center rounded-2xl border border-gray-200 bg-white transition hover:border-primary hover:shadow-xs dark:border-gray-700 dark:bg-gray-800">
            <button
                type="button"
                onClick={onOpen}
                title={`Open ${name}`}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-4 text-left focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
            >
                <FolderIcon aria-hidden className="shrink-0 text-4xl text-warning" />
                <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-semibold text-gray-900 dark:text-gray-100">{name}</span>
                        {badge}
                    </span>
                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{meta}</span>
                </span>
            </button>
            {action && <span className="shrink-0 pr-3">{action}</span>}
        </div>
    )
}
