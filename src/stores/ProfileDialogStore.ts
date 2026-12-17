import { create } from 'zustand'
import type { ProfileTab } from '@/@types/users/UserAccount'

/*
 * My profile as a popout: the user menu opens it, on a tab; anything else can too (`open('security')`). The
 * dialog itself is mounted once, by the user menu, and only while `tab` is set.
 */

interface ProfileDialogState {
    /** The open tab; null = closed */
    tab: ProfileTab | null
    open: (tab?: ProfileTab) => void
    setTab: (tab: ProfileTab) => void
    close: () => void
}

export const useProfileDialogStore = create<ProfileDialogState>()((set) => ({
    tab: null,
    open: (tab = 'profile') => set({ tab }),
    setTab: (tab) => set({ tab }),
    close: () => set({ tab: null }),
}))
