'use client'

import Dialog from '@/components/ui/Dialog'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ProfileTabs from './ProfileTabs'
import { useSWRProfile } from '@/services/users'
import { useProfileDialogStore } from '@/stores/ProfileDialogStore'

/**
 * My profile as a popout (the user menu's "My profile"): the same tabs as /profile. Mounted by the user menu while
 * the store has a tab open; loaded on demand.
 */
export default function ProfileDialog() {
    const tab = useProfileDialogStore((s) => s.tab)
    const setTab = useProfileDialogStore((s) => s.setTab)
    const close = useProfileDialogStore((s) => s.close)
    const { data: profile, error, isLoading, mutate } = useSWRProfile()

    return (
        <Dialog isOpen={!!tab} onClose={close} onRequestClose={close} width={720}>
            <h4 className="mb-4">My profile</h4>
            {error && !profile ? (
                <ErrorState message="Your profile couldn’t be loaded." onRetry={() => void mutate()} />
            ) : (
                <Loading loading={isLoading && !profile} message="Loading your profile…">
                    {profile && tab && (
                        <div className="max-h-[70vh] overflow-y-auto pr-1">
                            <ProfileTabs
                                profile={profile}
                                tab={tab}
                                onTabChange={setTab}
                                onChanged={(saved) => void mutate(saved)}
                            />
                        </div>
                    )}
                </Loading>
            )}
        </Dialog>
    )
}
