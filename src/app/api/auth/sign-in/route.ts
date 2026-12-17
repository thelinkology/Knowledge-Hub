import { apiHandler, readJsonBody } from '@/server/routes/api'
import { emailKey, enforceRateLimit, ipKey } from '@/server/security/rateLimit'
import { getJsonResponse } from '@/server/utils/response'
import { signIn } from '@/server/actions/auth'
import { SignInSchema } from '@/@types/auth/AuthSchema'

/** `{ twoFactor: true }`: the password was right, and the code from their authenticator app comes next */
export const POST = apiHandler(async (req) => {
    const input = SignInSchema.parse(await readJsonBody(req))
    // Slows password guessing, per device and per account (email or username)
    await enforceRateLimit('signInPerIp', ipKey(req))
    await enforceRateLimit('signInPerEmail', emailKey(input.login))
    return getJsonResponse(await signIn(input))
})
