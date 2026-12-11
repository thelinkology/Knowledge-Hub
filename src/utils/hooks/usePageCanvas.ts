'use client'

import { useEffect } from 'react'
import { create } from 'zustand'

interface PageCanvasState {
    /** How many mounted pages want the muted canvas (so a page leaving doesn't undo the next one's) */
    muted: number
    change: (by: 1 | -1) => void
}

/**
 * The content area's background, behind the page's cards. White by default; pages built from cards (the
 * article reader, an issue, team workload) ask for the muted grey canvas so their cards stand out.
 */
export const usePageCanvasStore = create<PageCanvasState>((set) => ({
    muted: 0,
    change: (by) => set((state) => ({ muted: Math.max(0, state.muted + by) })),
}))

/** Puts the page on the muted grey canvas while it is mounted */
export function useMutedCanvas() {
    const change = usePageCanvasStore((state) => state.change)
    useEffect(() => {
        change(1)
        return () => change(-1)
    }, [change])
}
