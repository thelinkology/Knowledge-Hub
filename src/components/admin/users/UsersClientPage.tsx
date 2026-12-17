'use client'

import { useEffect, useState } from 'react'
import Card from '@/components/ui/Card'
import Table from '@/components/ui/Table'
import Select from '@/components/ui/Select'
import Tag from '@/components/ui/Tag'
import Pagination from '@/components/ui/Pagination'
import Tooltip from '@/components/ui/Tooltip'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import PageHeader from '@/components/shared/PageHeader'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import UserAvatar from '@/components/shared/UserAvatar'
import ChangeRoleDialog from './ChangeRoleDialog'
import DeleteAccountDialog from './DeleteAccountDialog'
import InviteUserDialog from './InviteUserDialog'
import ResetTwoFactorDialog from './ResetTwoFactorDialog'
import UserClientsDialog from './UserClientsDialog'
import RoleCards from './RoleCards'
import {
    AddUserIcon,
    DeleteIcon,
    EditIcon,
    EmailIcon,
    PeopleIcon,
    ResetTwoFactorIcon,
    SearchIcon,
} from '@/configs/icons.config'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import { apiSendUserSignInLink } from '@/services/users'
import { tryGetErrorMessage } from '@/utils/errors'
import { homePath } from '@/configs/app.config'
import { useUsersStore } from '@/stores/AdminStores'
import { ROLES, roleLabel, type Role } from '@/@types/auth/Roles'
import useSession from '@/utils/hooks/useSession'
import useDebouncedValue from '@/utils/hooks/useDebouncedValue'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import { formatDate, formatDateTime, fromNow } from '@/utils/dates'
import classNames from '@/utils/classNames'
import {
    ACCOUNT_STATUSES,
    accountStatusLabel,
    accountStatusTagClass,
    type AccountStatus,
    type UserAccount,
} from '@/@types/users/UserAccount'
import { USERS_PAGE_SIZE } from '@/constants/app.constant'

const { THead, TBody, Tr, Th, Td } = Table

const ROLE_OPTIONS = ROLES.map((role) => ({ value: role, label: roleLabel[role] }))

const ROLE_FILTERS: { value: Role | ''; label: string }[] = [
    { value: '', label: 'All roles' },
    ...ROLES.map((role) => ({ value: role, label: `${roleLabel[role]}s` })),
]

const STATUS_FILTERS: { value: AccountStatus | ''; label: string }[] = [
    { value: '', label: 'Any status' },
    ...ACCOUNT_STATUSES.map((status) => ({ value: status, label: accountStatusLabel[status] })),
]

/** Search box that updates the store's query after typing pauses */
function UserSearch() {
    const setQuery = useUsersStore((s) => s.setQuery)
    const storeQuery = useUsersStore((s) => s.query.q)
    const [text, setText] = useState(storeQuery)
    const debounced = useDebouncedValue(text.trim(), 350)
    useEffect(() => {
        if (useUsersStore.getState().query.q !== debounced) setQuery({ q: debounced })
    }, [debounced, setQuery])

    return (
        <div className="w-full md:w-80">
            <label htmlFor="user-search" className="sr-only">
                Search users
            </label>
            <Input
                id="user-search"
                size="sm"
                type="search"
                prefix={<SearchIcon className="text-lg text-gray-400" />}
                placeholder="Search by name or email"
                value={text}
                onChange={(e) => setText(e.target.value)}
            />
        </div>
    )
}

/**
 * Administrators: invite people, change roles, reset two-factor sign-in and remove accounts. Every change is
 * audited. `twoFactorRequired`: the hub requires two-factor sign-in for everyone (TWO_FACTOR_ENABLED), so an
 * account without an authenticator app hasn't finished setting up.
 */
export default function UsersClientPage({ twoFactorRequired }: { twoFactorRequired: boolean }) {
    usePageBreadcrumbs([{ label: 'Home', href: homePath }, { label: 'Users & roles' }])
    const { user: me } = useSession()
    const data = useUsersStore((s) => s.data)
    const loading = useUsersStore((s) => s.loading)
    const validating = useUsersStore((s) => s.validating)
    const error = useUsersStore((s) => s.error)
    const refresh = useUsersStore((s) => s.refresh)
    const query = useUsersStore((s) => s.query)
    const setQuery = useUsersStore((s) => s.setQuery)

    const [roleChange, setRoleChange] = useState<{ user: UserAccount; role: Role } | null>(null)
    const [deleting, setDeleting] = useState<UserAccount | null>(null)
    const [editingClients, setEditingClients] = useState<UserAccount | null>(null)
    const [resettingTwoFactor, setResettingTwoFactor] = useState<UserAccount | null>(null)
    /** The account a sign-in link is being emailed to */
    const [sendingLinkTo, setSendingLinkTo] = useState<string | null>(null)

    const sendSignInLink = async (account: UserAccount) => {
        setSendingLinkTo(account.id)
        try {
            const { email } = await apiSendUserSignInLink(account.id)
            toastSuccess(`Sign-in link sent to ${email}. It works once, for one hour.`)
        } catch (error) {
            toastError(tryGetErrorMessage(error), error)
        } finally {
            setSendingLinkTo(null)
        }
    }
    const [inviting, setInviting] = useState(false)

    const records = data?.records ?? []
    const filtered = !!query.q || !!query.role || !!query.status

    return (
        <>
            <PageHeader
                eyebrow="Administration"
                title="Users & roles"
                description="Who can sign in, what each person can do, and which clients a client account belongs to. Every change is recorded in the audit log."
                actions={
                    <Button variant="solid" size="sm" icon={<AddUserIcon />} onClick={() => setInviting(true)}>
                        Add someone
                    </Button>
                }
            />
            <RoleCards />

            <Card bodyClass="p-0">
                <div className="flex flex-col gap-3 border-b border-gray-200 p-4 lg:flex-row lg:items-center dark:border-gray-700">
                    <h2 className="mr-auto text-lg font-bold">
                        All accounts
                        {data && (
                            <span className="ml-2 text-sm font-normal text-gray-500 dark:text-gray-400">
                                {data.total.toLocaleString()}
                            </span>
                        )}
                    </h2>
                    <UserSearch />
                    <div className="flex gap-3">
                        <div className="w-full sm:w-44">
                            <Select
                                size="sm"
                                aria-label="Filter by role"
                                isSearchable={false}
                                options={ROLE_FILTERS}
                                value={ROLE_FILTERS.find((o) => o.value === (query.role ?? ''))}
                                onChange={(option) => setQuery({ role: option?.value || null })}
                            />
                        </div>
                        <div className="w-full sm:w-48">
                            <Select
                                size="sm"
                                aria-label="Filter by status"
                                isSearchable={false}
                                options={STATUS_FILTERS}
                                value={STATUS_FILTERS.find((o) => o.value === (query.status ?? ''))}
                                onChange={(option) => setQuery({ status: option?.value || null })}
                            />
                        </div>
                    </div>
                </div>

                {error && !data ? (
                    <ErrorState message={error} onRetry={() => void refresh()} />
                ) : (
                    <Loading loading={loading && !data} message="Loading users…">
                        {records.length === 0 ? (
                            <EmptyState
                                icon={<PeopleIcon />}
                                title={filtered ? 'No one matches' : 'No users yet'}
                                description={
                                    filtered
                                        ? 'Try a different name or email, or clear the filters.'
                                        : 'People appear here once they sign up or accept an invitation.'
                                }
                                action={
                                    filtered ? (
                                        <Button size="sm" onClick={() => setQuery({ q: '', role: null, status: null })}>
                                            Clear filters
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <Table hoverable className={validating ? 'opacity-70 transition-opacity' : undefined}>
                                    <THead>
                                        <Tr>
                                            <Th>Name</Th>
                                            <Th>Status</Th>
                                            <Th>Last signed in</Th>
                                            <Th>Two-factor</Th>
                                            <Th>Role</Th>
                                            <Th>Clients</Th>
                                            <Th>
                                                <span className="sr-only">Actions</span>
                                            </Th>
                                        </Tr>
                                    </THead>
                                    <TBody>
                                        {records.map((account) => {
                                            const isMe = account.id === me?.id
                                            const roleSelect = (
                                                <div className="w-48">
                                                    <Select
                                                        size="sm"
                                                        aria-label={`Role for ${account.displayName}`}
                                                        options={ROLE_OPTIONS}
                                                        value={ROLE_OPTIONS.find((o) => o.value === account.role)}
                                                        isSearchable={false}
                                                        isDisabled={isMe}
                                                        menuPortalTarget={
                                                            typeof document === 'undefined' ? undefined : document.body
                                                        }
                                                        menuPosition="fixed"
                                                        styles={{ menuPortal: (base) => ({ ...base, zIndex: 60 }) }}
                                                        onChange={(option) => {
                                                            if (option && option.value !== account.role) {
                                                                setRoleChange({ user: account, role: option.value })
                                                            }
                                                        }}
                                                    />
                                                </div>
                                            )
                                            return (
                                                <Tr key={account.id}>
                                                    <Td>
                                                        <div className="flex items-center gap-3">
                                                            <UserAvatar
                                                                userId={account.id}
                                                                name={account.displayName}
                                                                size={34}
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="font-semibold text-gray-900 dark:text-gray-100">
                                                                    {account.displayName}
                                                                    {isMe && (
                                                                        <span className="ml-1.5 text-xs font-normal text-gray-500">
                                                                            (you)
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div className="truncate text-xs text-gray-500">
                                                                    {account.email}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </Td>
                                                    <Td className="whitespace-nowrap">
                                                        <Tooltip
                                                            title={
                                                                account.status === 'invited'
                                                                    ? `Added ${formatDate(account.createdAt)}; hasn’t signed in yet`
                                                                    : `Joined ${formatDate(account.createdAt)}`
                                                            }
                                                        >
                                                            <Tag
                                                                className={classNames(
                                                                    accountStatusTagClass[account.status],
                                                                )}
                                                            >
                                                                {accountStatusLabel[account.status]}
                                                            </Tag>
                                                        </Tooltip>
                                                    </Td>
                                                    <Td className="whitespace-nowrap text-gray-600 dark:text-gray-300">
                                                        {account.lastSignInAt ? (
                                                            <time
                                                                dateTime={account.lastSignInAt.toISOString()}
                                                                title={formatDateTime(account.lastSignInAt)}
                                                            >
                                                                {fromNow(account.lastSignInAt)}
                                                            </time>
                                                        ) : (
                                                            <span className="text-gray-400">Never</span>
                                                        )}
                                                    </Td>
                                                    <Td className="whitespace-nowrap">
                                                        {account.twoFactorEnabled ? (
                                                            <Tag className="border-transparent bg-success-subtle text-success">
                                                                On
                                                            </Tag>
                                                        ) : twoFactorRequired ? (
                                                            <Tooltip title="Required here: they’ll be asked to set it up at their next sign-in">
                                                                <Tag className="border-transparent bg-gold-subtle text-gold">
                                                                    Not set up yet
                                                                </Tag>
                                                            </Tooltip>
                                                        ) : (
                                                            <span className="text-sm text-gray-400">Off</span>
                                                        )}
                                                    </Td>
                                                    <Td>
                                                        {isMe ? (
                                                            <Tooltip title="You can’t change your own role — ask another administrator.">
                                                                {roleSelect}
                                                            </Tooltip>
                                                        ) : (
                                                            roleSelect
                                                        )}
                                                    </Td>
                                                    <Td>
                                                        <div className="flex max-w-xs flex-wrap items-center gap-1.5">
                                                            {account.role !== 'viewer' ? (
                                                                <span className="text-sm text-gray-500">
                                                                    All clients
                                                                </span>
                                                            ) : account.clients.length ? (
                                                                account.clients.map((client) => (
                                                                    <span
                                                                        key={client.id}
                                                                        className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-gray-700 dark:text-gray-200"
                                                                    >
                                                                        {client.name}
                                                                    </span>
                                                                ))
                                                            ) : (
                                                                <span className="text-sm text-gray-500">
                                                                    Shared only
                                                                </span>
                                                            )}
                                                            <Tooltip title="Assign clients">
                                                                <Button
                                                                    size="xs"
                                                                    variant="plain"
                                                                    icon={<EditIcon />}
                                                                    aria-label={`Assign clients to ${account.displayName}`}
                                                                    onClick={() => setEditingClients(account)}
                                                                />
                                                            </Tooltip>
                                                        </div>
                                                    </Td>
                                                    <Td className="text-right whitespace-nowrap">
                                                        <Tooltip title="Email a sign-in link">
                                                            <Button
                                                                size="xs"
                                                                variant="plain"
                                                                icon={<EmailIcon />}
                                                                loading={sendingLinkTo === account.id}
                                                                aria-label={`Email ${account.displayName} a sign-in link`}
                                                                onClick={() => void sendSignInLink(account)}
                                                            />
                                                        </Tooltip>
                                                        {/* Always shown (not on your own row), so admins know where it is; only
                                                            usable once the person has an authenticator app to remove */}
                                                        {!isMe && (
                                                            <Tooltip
                                                                title={
                                                                    account.twoFactorEnabled
                                                                        ? 'Reset two-factor sign-in (lost or new phone)'
                                                                        : 'Nothing to reset: two-factor sign-in isn’t on for them'
                                                                }
                                                            >
                                                                {/* The wrapper keeps the tooltip working while the button is disabled */}
                                                                <span className="inline-block">
                                                                    <Button
                                                                        size="xs"
                                                                        variant="plain"
                                                                        icon={<ResetTwoFactorIcon />}
                                                                        disabled={!account.twoFactorEnabled}
                                                                        aria-label={
                                                                            account.twoFactorEnabled
                                                                                ? `Reset ${account.displayName}’s two-factor sign-in`
                                                                                : `${account.displayName} has no two-factor sign-in to reset`
                                                                        }
                                                                        onClick={() => setResettingTwoFactor(account)}
                                                                    />
                                                                </span>
                                                            </Tooltip>
                                                        )}
                                                        {!isMe && (
                                                            <Tooltip title="Delete account">
                                                                <Button
                                                                    size="xs"
                                                                    variant="plain"
                                                                    icon={<DeleteIcon />}
                                                                    aria-label={`Delete ${account.displayName}’s account`}
                                                                    onClick={() => setDeleting(account)}
                                                                />
                                                            </Tooltip>
                                                        )}
                                                    </Td>
                                                </Tr>
                                            )
                                        })}
                                    </TBody>
                                </Table>
                            </div>
                        )}
                    </Loading>
                )}

                {data && data.total > USERS_PAGE_SIZE && (
                    <div className="flex flex-col items-center justify-between gap-3 border-t border-gray-200 p-4 sm:flex-row dark:border-gray-700">
                        <span className="text-sm text-gray-500">{data.total.toLocaleString()} people</span>
                        <Pagination
                            total={data.total}
                            pageSize={USERS_PAGE_SIZE}
                            currentPage={query.page}
                            onChange={(page) => setQuery({ page })}
                        />
                    </div>
                )}
            </Card>

            <ChangeRoleDialog
                user={roleChange?.user ?? null}
                role={roleChange?.role ?? null}
                onClose={() => setRoleChange(null)}
            />
            {inviting && <InviteUserDialog onClose={() => setInviting(false)} />}
            {editingClients && <UserClientsDialog user={editingClients} onClose={() => setEditingClients(null)} />}
            <ResetTwoFactorDialog
                user={resettingTwoFactor}
                required={twoFactorRequired}
                onClose={() => setResettingTwoFactor(null)}
                onReset={() => {
                    setResettingTwoFactor(null)
                    void refresh()
                }}
            />
            <DeleteAccountDialog
                user={deleting}
                onClose={() => setDeleting(null)}
                onDeleted={() => {
                    setDeleting(null)
                    void refresh()
                }}
            />
        </>
    )
}
