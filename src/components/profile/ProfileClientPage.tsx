'use client'

import Card from '@/components/ui/Card'
import PageHeader from '@/components/shared/PageHeader'
import ProfileTabs from './ProfileTabs'
import { homePath } from '@/configs/app.config'
import { useSWRProfile } from '@/services/users'
import { PROFILE_TABS, type MyProfile } from '@/@types/users/UserAccount'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import useUrlChoice from '@/utils/hooks/useUrlChoice'

/**
 * My profile as a page (/profile?tab=…), for links from elsewhere; the user menu opens the same tabs as a popout.
 * The server's copy shows first, and saves update it.
 */
export default function ProfileClientPage({ profile: serverProfile }: { profile: MyProfile }) {
    usePageBreadcrumbs([{ label: 'Home', href: homePath }, { label: 'My profile' }])
    const [tab, setTab] = useUrlChoice('tab', PROFILE_TABS, 'profile')
    const { data: profile = serverProfile, mutate } = useSWRProfile({ fallbackData: serverProfile })

    return (
        <>
            <PageHeader title="My profile" />
            <Card className="max-w-3xl">
                <ProfileTabs
                    profile={profile}
                    tab={tab}
                    onTabChange={setTab}
                    onChanged={(saved) => void mutate(saved)}
                />
            </Card>
        </>
    )
}
