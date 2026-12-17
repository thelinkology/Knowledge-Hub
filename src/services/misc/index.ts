import type { ViewAsInput } from '@/@types/auth/ViewAs'
import api from '@/services/api'
import type { EmailOnlyInput, ResetPasswordInput, SignInInput, SignInLinkInput } from '@/@types/auth/AuthSchema'
import type { ConfirmTwoFactorInput, SignInResult, TwoFactorCodeInput, TwoFactorSetup } from '@/@types/auth/TwoFactor'

/* Small services that don't warrant their own folder: auth. */

export const apiSignIn = (input: SignInInput) =>
    api.fetchJson<SignInResult>({ method: 'post', url: '/auth/sign-in', data: input })

/** The sign-in's second step: the code from the authenticator app */
export const apiVerifyTwoFactor = (input: TwoFactorCodeInput) =>
    api.fetchJson<void>({ method: 'post', url: '/auth/two-factor', data: input })

/** Setting up an authenticator app during sign-in (the hub requires two-factor sign-in): the QR code and key */
export const apiStartSignInTwoFactorSetup = () =>
    api.fetchJson<TwoFactorSetup>({ method: 'post', url: '/auth/two-factor/setup' })

/** …and the first code from the app, which finishes signing in */
export const apiConfirmSignInTwoFactorSetup = (input: ConfirmTwoFactorInput) =>
    api.fetchJson<void>({ method: 'put', url: '/auth/two-factor/setup', data: input })

export const apiResendConfirmation = (input: EmailOnlyInput) =>
    api.fetchJson<void>({ method: 'post', url: '/auth/resend', data: input })

export const apiSendSignInLink = (input: SignInLinkInput) =>
    api.fetchJson<void>({ method: 'post', url: '/auth/magic-link', data: input })

export const apiForgotPassword = (input: EmailOnlyInput) =>
    api.fetchJson<void>({ method: 'post', url: '/auth/forgot-password', data: input })

export const apiResetPassword = (input: ResetPasswordInput) =>
    api.fetchJson<void>({ method: 'post', url: '/auth/reset-password', data: input })

/** Administrators: view the hub as a client account (those clients) or an editor, read-only */
export const apiStartViewAs = (input: ViewAsInput) =>
    api.fetchJson<{ ok: true }>({ method: 'put', url: '/me/view-as', data: input })

/** Back to the administrator's own view */
export const apiStopViewAs = () => api.fetchJson<{ ok: true }>({ method: 'delete', url: '/me/view-as' })
