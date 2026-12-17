import { z } from 'zod'
import { authMessages } from '@/configs/authMessages.config'
import { cleanTwoFactorCode, isTwoFactorCode, type TwoFactorStep } from '@/utils/twoFactor'

/** A 6-digit code from an authenticator app; spaces and dashes people type are dropped */
export const TwoFactorCodeSchema = z
    .string()
    .transform(cleanTwoFactorCode)
    .refine(isTwoFactorCode, authMessages.validation.twoFactorCode)

/**
 * POST /api/auth/two-factor (the sign-in's second step) and DELETE /api/me/two-factor (turning it off,
 * which asks for a current code too)
 */
export const TwoFactorCodeInputSchema = z.object({ code: TwoFactorCodeSchema })
export type TwoFactorCodeInput = z.infer<typeof TwoFactorCodeInputSchema>

/** PUT /api/me/two-factor: finishes the set-up with the first code the app shows */
export const ConfirmTwoFactorSchema = TwoFactorCodeInputSchema.extend({ factorId: z.string().uuid() })
export type ConfirmTwoFactorInput = z.infer<typeof ConfirmTwoFactorSchema>

/** POST /api/me/two-factor: what the authenticator app needs (a QR code, or the key typed by hand) */
export interface TwoFactorSetup {
    factorId: string
    /** An SVG data URL */
    qrCode: string
    /** The base32 key, for typing in instead of scanning */
    secret: string
}

/**
 * POST /api/auth/sign-in: what comes after the password — the app (`none`), the code from the authenticator app
 * (`code`), or setting one up because the hub requires two-factor sign-in (`setup`)
 */
export interface SignInResult {
    step: TwoFactorStep
}
