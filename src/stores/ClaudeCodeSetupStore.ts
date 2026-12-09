import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { CLAUDE_CODE_SETUP_STORAGE_KEY } from '@/constants/app.constant'
import { DEFAULT_CLAUDE_CODE_WORK_ROOT } from '@/utils/claudeCodeSetup'

/*
 * The folders on this laptop that the client page's Claude Code panel fills into its setup script: where the
 * product knowledge base is synced (per product code) and where client working folders go. Remembered in this
 * browser only; never sent to the server. `skipHydration`: the panel rehydrates when it opens.
 */

interface ClaudeCodeSetupState {
    /** Product code → synced knowledge base folder */
    kbFolders: Record<string, string>
    workRoot: string
    setKbFolder: (productCode: string, folder: string) => void
    setWorkRoot: (folder: string) => void
}

export const useClaudeCodeSetupStore = create<ClaudeCodeSetupState>()(
    persist(
        (set) => ({
            kbFolders: {},
            workRoot: DEFAULT_CLAUDE_CODE_WORK_ROOT,
            setKbFolder: (productCode, folder) =>
                set((state) => ({ kbFolders: { ...state.kbFolders, [productCode]: folder } })),
            setWorkRoot: (workRoot) => set({ workRoot }),
        }),
        {
            name: CLAUDE_CODE_SETUP_STORAGE_KEY,
            storage: createJSONStorage(() => localStorage),
            skipHydration: true,
        },
    ),
)
