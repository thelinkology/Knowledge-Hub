import { apiHandler, readJsonBody } from '@/server/routes/api'
import { enforceRateLimit, ipKey } from '@/server/security/rateLimit'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { confirmTwoFactorSetup, requireSetupDuringSignIn, startTwoFactorSetup } from '@/server/actions/auth/twoFactor'
import { ConfirmTwoFactorSchema } from '@/@types/auth/TwoFactor'

/*
 * Setting up an authenticator app during sign-in, when the hub requires two-factor sign-in (TWO_FACTOR_ENABLED)
 * and the person has none yet. Not apiAuthHandler: until it's set up the session doesn't count as signed in.
 * Signed-in people use /api/me/two-factor.
 */

/** The QR code and key to put in the app */
export const POST = apiHandler(async (req) => {
    await enforceRateLimit('twoFactorPerIp', ipKey(req))
    await requireSetupDuringSignIn()
    return getJsonResponse(await startTwoFactorSetup())
})

/** The first code from the app: two-factor sign-in is on and the person is signed in */
export const PUT = apiHandler(async (req) => {
    const input = ConfirmTwoFactorSchema.parse(await readJsonBody(req))
    await enforceRateLimit('twoFactorPerIp', ipKey(req))
    await confirmTwoFactorSetup(await requireSetupDuringSignIn(), input)
    return getEmptyResponse()
})
