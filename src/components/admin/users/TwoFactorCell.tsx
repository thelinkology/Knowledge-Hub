'use client'

import { useId, useState } from 'react'
import Switcher from '@/components/ui/Switcher'
import Tag from '@/components/ui/Tag'
import Tooltip from '@/components/ui/Tooltip'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import { apiSetUserTwoFactorRequired } from '@/services/users'
import type { UserAccount } from '@/@types/users/UserAccount'

interface TwoFactorCellProps {
    account: UserAccount
    isMe: boolean
    /** TWO_FACTOR_ENABLED=true: required of everyone, so the toggle shows on and can't change */
    requiredForAll: boolean
    onChanged: () => void
}

/**
 * Users & roles, Two-factor column: whether the account has an authenticator app, and the "Required" toggle an
 * administrator switches on to make this account use one (not on their own row; locked on while it's required of
 * everyone)
 */
export default function TwoFactorCell({ account, isMe, requiredForAll, onChanged }: TwoFactorCellProps) {
    const switchId = useId()
    const [saving, setSaving] = useState(false)
    const required = requiredForAll || account.twoFactorRequired

    const toggle = async (next: boolean) => {
        setSaving(true)
        try {
            await apiSetUserTwoFactorRequired(account.id, { required: next })
            toastSuccess(
                next
                    ? account.twoFactorEnabled
                        ? `Two-factor sign-in is now required for ${account.displayName}. They already use it, and can no longer turn it off.`
                        : `Two-factor sign-in is now required for ${account.displayName}. They’ll set it up on their next page or sign-in.`
                    : `Two-factor sign-in is no longer required for ${account.displayName}. They can keep using it, or turn it off.`,
            )
            onChanged()
        } catch (error) {
            toastError('The two-factor requirement wasn’t changed.', error)
        } finally {
            setSaving(false)
        }
    }

    const lockedReason = requiredForAll
        ? 'Required for everyone (TWO_FACTOR_ENABLED is on in Vercel)'
        : isMe
          ? 'You can’t change this for your own account. Ask another administrator.'
          : null

    const switcher = (
        <div className="flex items-center gap-2">
            <Switcher
                id={switchId}
                checked={required}
                disabled={!!lockedReason}
                isLoading={saving}
                onChange={(checked) => void toggle(checked)}
            />
            <label htmlFor={switchId} className="text-sm text-gray-600 dark:text-gray-300">
                Required
            </label>
        </div>
    )

    return (
        <div className="flex flex-col items-start gap-1.5">
            {account.twoFactorEnabled ? (
                <Tag className="border-transparent bg-success-subtle text-success">On</Tag>
            ) : required ? (
                <Tooltip title="Required: they’ll set it up on their next page or sign-in">
                    <Tag className="border-transparent bg-gold-subtle text-gold">Not set up yet</Tag>
                </Tooltip>
            ) : (
                <span className="text-sm text-gray-400">Off</span>
            )}
            {lockedReason ? (
                <Tooltip title={lockedReason}>
                    <span className="inline-block">{switcher}</span>
                </Tooltip>
            ) : (
                switcher
            )}
        </div>
    )
}
