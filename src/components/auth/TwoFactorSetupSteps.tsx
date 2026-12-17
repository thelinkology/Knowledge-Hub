'use client'

import CopyField from '@/components/admin/integrations/CopyField'
import TwoFactorCodeForm from './TwoFactorCodeForm'
import type { TwoFactorCodeInput, TwoFactorSetup } from '@/@types/auth/TwoFactor'
import { groupSetupKey } from '@/utils/twoFactor'

interface TwoFactorSetupStepsProps {
    setup: TwoFactorSetup
    /** The code form's id: the caller places the submit button (`<Button form={formId}>`) */
    formId: string
    onConfirm: (input: TwoFactorCodeInput) => Promise<void>
}

/**
 * Adding an authenticator app, in three steps: open the app, scan the QR code (or type the key), type the first
 * code. Used by My profile → Security and by the sign-in when the hub requires two-factor sign-in.
 */
export default function TwoFactorSetupSteps({ setup, formId, onConfirm }: TwoFactorSetupStepsProps) {
    return (
        <ol className="list-decimal space-y-4 pl-5 text-sm text-gray-700 dark:text-gray-200">
            <li>
                Open an authenticator app on your phone (Microsoft Authenticator, Google Authenticator, 1Password or
                similar) and add an account.
            </li>
            <li>
                Scan this QR code with the app.
                <div className="mt-2 w-fit rounded-xl border border-gray-200 bg-white p-2 dark:border-gray-600">
                    <img
                        src={setup.qrCode}
                        alt="QR code to add Athena to your authenticator app"
                        width={176}
                        height={176}
                    />
                </div>
                <div className="mt-2 text-gray-500 dark:text-gray-400">Can’t scan it? Type this key instead:</div>
                <CopyField value={groupSetupKey(setup.secret)} what="the set-up key" className="mt-1" />
            </li>
            <li>
                Type the 6-digit code the app now shows for Athena.
                <div className="mt-2">
                    <TwoFactorCodeForm id={formId} onValid={onConfirm} />
                </div>
            </li>
        </ol>
    )
}
