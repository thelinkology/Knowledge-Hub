import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { CLAUDE_CODE_SETUP_STORAGE_KEY } from '@/constants/app.constant'
import { DEFAULT_CLAUDE_CODE_WORK_ROOT } from '@/utils/claudeCodeSetup'

/*
 * The folder on this laptop where the client page's Claude Code panel puts client working folders (filled into
 * its setup script). Remembered in this browser only; never sent to the server. `skipHydration`: the panel
 * rehydrates when it opens. The knowledge base needs no folder: it comes from the hub.
 */

interface ClaudeCodeSetupState {
    workRoot: string
    setWorkRoot: (folder: string) => void
}

export const useClaudeCodeSetupStore = create<ClaudeCodeSetupState>()(
    persist(
        (set) => ({
            workRoot: DEFAULT_CLAUDE_CODE_WORK_ROOT,
            setWorkRoot: (workRoot) => set({ workRoot }),
        }),
        {
            name: CLAUDE_CODE_SETUP_STORAGE_KEY,
            storage: createJSONStorage(() => localStorage),
            skipHydration: true,
            // Before the knowledge base came from the hub, a synced folder per product was kept here too
            partialize: (state) => ({ workRoot: state.workRoot }),
        },
    ),
)
