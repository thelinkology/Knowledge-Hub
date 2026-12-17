import { apiAuthHandler, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { confirmTwoFactorSetup, startTwoFactorSetup, turnOffTwoFactor } from '@/server/actions/auth/twoFactor'
import { ConfirmTwoFactorSchema, TwoFactorCodeInputSchema } from '@/@types/auth/TwoFactor'

/* Your own two-factor sign-in (every role, My profile → Security) */

/** Starts adding an authenticator app: the QR code and key to put in it */
export const POST = apiAuthHandler(null, async (_req, _ctx, user) => getJsonResponse(await startTwoFactorSetup(user)))

/** Finishes the set-up with the first code the app shows */
export const PUT = apiAuthHandler(null, async (req, _ctx, user) => {
    await confirmTwoFactorSetup(user, ConfirmTwoFactorSchema.parse(await readJsonBody(req)))
    return getEmptyResponse()
})

/** Turns it off, with a current code */
export const DELETE = apiAuthHandler(null, async (req, _ctx, user) => {
    await turnOffTwoFactor(user, TwoFactorCodeInputSchema.parse(await readJsonBody(req)))
    return getEmptyResponse()
})
