'use client'

import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Skeleton from '@/components/ui/Skeleton'
import AvatarStack from '@/components/shared/AvatarStack'
import ErrorState from '@/components/shared/ErrorState'
import { useRoleSummariesStore, useUsersStore } from '@/stores/AdminStores'
import classNames from '@/utils/classNames'
import { ROLES, roleDescription, roleLabel, type Role } from '@/@types/auth/Roles'

/**
 * Roles & permissions: one card per role with how many people have it, a few of their faces and what the role can
 * do. "Show accounts" filters the accounts table to that role (again clears it). Roles are fixed: they come from
 * the code, so there is no "create role".
 */
export default function RoleCards() {
    const summaries = useRoleSummariesStore((s) => s.data)
    const error = useRoleSummariesStore((s) => s.error)
    const refresh = useRoleSummariesStore((s) => s.refresh)
    const roleFilter = useUsersStore((s) => s.query.role)
    const setQuery = useUsersStore((s) => s.setQuery)

    if (error && !summaries) return <ErrorState message={error} onRetry={() => void refresh()} />

    const byRole = new Map(summaries?.map((s) => [s.role, s]))
    const showRole = (role: Role) => setQuery({ role: roleFilter === role ? null : role })

    return (
        <section aria-labelledby="roles-heading" className="mb-8">
            <h2 id="roles-heading" className="mb-1 text-lg font-bold">
                Roles &amp; permissions
            </h2>
            <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                Everyone has one role. Change a person’s role in the accounts list below.
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {ROLES.map((role) => {
                    const summary = byRole.get(role)
                    const active = roleFilter === role
                    return (
                        <Card
                            key={role}
                            className={classNames('h-full', active && 'border-primary dark:border-primary')}
                            bodyClass="flex h-full flex-col gap-3"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <h3 className="text-base font-bold">{roleLabel[role]}</h3>
                                    <div className="text-sm text-gray-500 dark:text-gray-400">
                                        {summary ? (
                                            `${summary.count.toLocaleString()} ${summary.count === 1 ? 'account' : 'accounts'}`
                                        ) : (
                                            <Skeleton width={80} height={14} />
                                        )}
                                    </div>
                                </div>
                                {summary && summary.count > 0 && (
                                    <AvatarStack people={summary.people} total={summary.count} max={5} />
                                )}
                            </div>
                            <p className="text-sm text-gray-600 dark:text-gray-300">{roleDescription[role]}</p>
                            <div className="mt-auto">
                                <Button
                                    size="xs"
                                    variant={active ? 'solid' : 'default'}
                                    aria-pressed={active}
                                    disabled={!summary?.count && !active}
                                    onClick={() => showRole(role)}
                                >
                                    {active ? 'Show everyone' : `Show ${roleLabel[role].toLowerCase()}s`}
                                </Button>
                            </div>
                        </Card>
                    )
                })}
            </div>
        </section>
    )
}
