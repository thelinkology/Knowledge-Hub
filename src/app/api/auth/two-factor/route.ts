import { apiHandler, readJsonBody } from '@/server/routes/api'
import { enforceRateLimit, ipKey } from '@/server/security/rateLimit'
import { getEmptyResponse } from '@/server/utils/response'
import { verifySignInCode } from '@/server/actions/auth/twoFactor'
import { TwoFactorCodeInputSchema } from '@/@types/auth/TwoFactor'

/**
 * The sign-in's second step: the code from the person's authenticator app. Not apiAuthHandler: until the code
 * is checked the session doesn't count as signed in.
 */
export const POST = apiHandler(async (req) => {
    const input = TwoFactorCodeInputSchema.parse(await readJsonBody(req))
    await enforceRateLimit('twoFactorPerIp', ipKey(req))
    await verifySignInCode(input)
    return getEmptyResponse()
})
