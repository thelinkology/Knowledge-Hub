'use client'

import { useState } from 'react'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import { apiResetUserTwoFactor } from '@/services/users'
import type { UserAccount } from '@/@types/users/UserAccount'

interface ResetTwoFactorDialogProps {
    user: UserAccount | null
    /** Two-factor sign-in is required of them (everyone, or this account): they set up a new app at their next sign-in */
    required: boolean
    onClose: () => void
    onReset: () => void
}

/** Removes someone's authenticator app (a lost or replaced phone), after saying what that means */
export default function ResetTwoFactorDialog({ user, required, onClose, onReset }: ResetTwoFactorDialogProps) {
    const [busy, setBusy] = useState(false)

    const reset = async () => {
        if (!user) return
        setBusy(true)
        try {
            await apiResetUserTwoFactor(user.id)
            toastSuccess(`${user.displayName}’s two-factor sign-in was reset.`)
            onReset()
        } catch (error) {
            toastError('Two-factor sign-in wasn’t reset.', error)
        } finally {
            setBusy(false)
        }
    }

    return (
        <ConfirmDialog
            isOpen={!!user}
            onClose={onClose}
            type="warning"
            title={`Reset ${user?.displayName ?? 'their'}’s two-factor sign-in?`}
            confirmText="Reset two-factor"
            onConfirm={() => void reset()}
            loading={busy}
        >
            <p>
                {required
                    ? 'Their authenticator app is removed and they’re signed out everywhere. At their next sign-in, after their password, they’ll be asked to set up their new phone.'
                    : 'Their authenticator app is removed and they’re signed out everywhere. They can then sign in with their password alone, and should turn two-factor sign-in on again from My profile → Security.'}
            </p>
            <p className="mt-3">
                Only do this once you’re sure the request really comes from them (for example, a call you made to a
                number you already had).
            </p>
        </ConfirmDialog>
    )
}
