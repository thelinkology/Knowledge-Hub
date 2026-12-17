'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import ViewAsDialog from '@/components/auth/ViewAsDialog'
import Dropdown from '@/components/ui/Dropdown'
import Tag from '@/components/ui/Tag'
import UserAvatar from '@/components/shared/UserAvatar'
import navigationIcon, { RolesIcon, SignOutIcon, ViewIcon } from '@/configs/icons.config'
import { adminIntegrationsPath, rolesPath, signOutUrl } from '@/configs/app.config'
import { useProfileDialogStore } from '@/stores/ProfileDialogStore'
import { isAdminRole, roleLabel, roleTagClass } from '@/@types/auth/Roles'
import useSession from '@/utils/hooks/useSession'

/** My profile's popout: loaded the first time it's opened, or earlier when "My profile" is hovered */
const loadProfileDialog = () => import('@/components/profile/ProfileDialog')
const ProfileDialog = dynamic(loadProfileDialog, { ssr: false })

/**
 * The signed-in user in the header: who they are, their role, My profile (a popout), "View as" (administrators)
 * and sign out.
 */
export default function UserDropdown() {
    const { user, can } = useSession()
    const [viewAsOpen, setViewAsOpen] = useState(false)
    const profileOpen = useProfileDialogStore((s) => s.tab !== null)
    const openProfile = useProfileDialogStore((s) => s.open)
    if (!user) return null
    // Administrators (also while already viewing as someone)
    const canViewAs = isAdminRole(user.role) || !!user.viewingAs

    return (
        <>
            <Dropdown
                placement="bottom-end"
                renderTitle={
                    <button
                        type="button"
                        className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-gray-100 dark:hover:bg-gray-700"
                        aria-label={`Signed in as ${user.name}`}
                    >
                        <UserAvatar userId={user.id} name={user.name} size={34} />
                        <span className="hidden text-left leading-tight md:block">
                            <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">
                                {user.name}
                            </span>
                            <span className="block text-xs text-gray-500">{roleLabel[user.role]}</span>
                        </span>
                    </button>
                }
            >
                <Dropdown.Item variant="header">
                    <div className="flex items-center gap-3 px-2 py-2">
                        <UserAvatar userId={user.id} name={user.name} size={40} />
                        <div className="min-w-0">
                            <div className="truncate font-semibold text-gray-900 dark:text-gray-100">{user.name}</div>
                            <div className="truncate text-xs text-gray-500">{user.email}</div>
                            <Tag className={`mt-1.5 ${roleTagClass[user.role]}`}>{roleLabel[user.role]}</Tag>
                        </div>
                    </div>
                </Dropdown.Item>
                <Dropdown.Item variant="divider" />
                <Dropdown.Item eventKey="profile" onClick={() => openProfile()}>
                    <span className="flex items-center gap-2" onMouseEnter={() => void loadProfileDialog()}>
                        <span className="text-lg">{navigationIcon.users}</span> My profile
                    </span>
                </Dropdown.Item>
                {can('users.manage') && (
                    <Dropdown.Item eventKey="roles" className="px-0">
                        <Link href={rolesPath} className="flex h-full w-full items-center gap-2 px-2">
                            <RolesIcon className="text-lg" /> Users &amp; roles
                        </Link>
                    </Dropdown.Item>
                )}
                {can('settings.manage') && (
                    <Dropdown.Item eventKey="integrations" className="px-0">
                        <Link href={adminIntegrationsPath} className="flex h-full w-full items-center gap-2 px-2">
                            <span className="text-lg">{navigationIcon.integrations}</span> Copilot integration
                        </Link>
                    </Dropdown.Item>
                )}
                {canViewAs && (
                    <Dropdown.Item eventKey="view-as" onClick={() => setViewAsOpen(true)}>
                        <span className="flex items-center gap-2">
                            <ViewIcon className="text-lg" /> {user.viewingAs ? 'Change “View as”' : 'View as…'}
                        </span>
                    </Dropdown.Item>
                )}
                <Dropdown.Item eventKey="sign-out" className="px-0">
                    {/* A form post: the route ends the session and redirects to sign-in */}
                    <form action={signOutUrl} method="post" className="h-full w-full">
                        <button type="submit" className="flex h-full w-full items-center gap-2 px-2 text-left">
                            <SignOutIcon className="text-lg" /> Sign out
                        </button>
                    </form>
                </Dropdown.Item>
            </Dropdown>
            {viewAsOpen && <ViewAsDialog current={user.viewingAs} onClose={() => setViewAsOpen(false)} />}
            {profileOpen && <ProfileDialog />}
        </>
    )
}
