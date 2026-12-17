'use client'

import Input, { type InputProps } from '@/components/ui/Input'
import { TWO_FACTOR_CODE_LENGTH } from '@/utils/twoFactor'

/**
 * The 6-digit code from an authenticator app: a number pad on phones, the code offered by the phone's
 * keyboard or password manager (`one-time-code`), and room for a pasted "123 456"
 */
export default function OneTimeCodeInput(props: InputProps) {
    return (
        <Input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={TWO_FACTOR_CODE_LENGTH + 2}
            placeholder="123456"
            className="font-mono tracking-[0.3em] tabular-nums"
            {...props}
        />
    )
}
