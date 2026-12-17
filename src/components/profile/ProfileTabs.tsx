'use client'

import Tabs from '@/components/ui/Tabs'
import ProfileDetails from './ProfileDetails'
import SecuritySettings from './SecuritySettings'
import PersonalApiKeys from './PersonalApiKeys'
import type { MyProfile, ProfileTab } from '@/@types/users/UserAccount'
import useSession from '@/utils/hooks/useSession'

interface ProfileTabsProps {
    profile: MyProfile
    tab: ProfileTab
    onTabChange: (tab: ProfileTab) => void
    /** After a change on any tab: reload (or replace) the profile */
    onChanged: (profile?: MyProfile) => void
}

/**
 * My profile's tabs, in the user menu's popout and on /profile: Profile (name, email, role), Security (password,
 * two-factor sign-in) and, for editors, Claude Code keys
 */
export default function ProfileTabs({ profile, tab, onTabChange, onChanged }: ProfileTabsProps) {
    const { can } = useSession()
    const showKeys = can('clients.manage')
    const current = tab === 'keys' && !showKeys ? 'profile' : tab

    return (
        <Tabs value={current} onChange={(value) => onTabChange(value as ProfileTab)}>
            <Tabs.TabList className="mb-5">
                <Tabs.TabNav value="profile">Profile</Tabs.TabNav>
                <Tabs.TabNav value="security">Security</Tabs.TabNav>
                {showKeys && <Tabs.TabNav value="keys">Claude Code keys</Tabs.TabNav>}
            </Tabs.TabList>
            <Tabs.TabContent value="profile">
                <ProfileDetails profile={profile} onSaved={onChanged} />
            </Tabs.TabContent>
            <Tabs.TabContent value="security">
                <SecuritySettings profile={profile} onChanged={() => onChanged()} />
            </Tabs.TabContent>
            {showKeys && (
                <Tabs.TabContent value="keys">
                    <PersonalApiKeys />
                </Tabs.TabContent>
            )}
        </Tabs>
    )
}
