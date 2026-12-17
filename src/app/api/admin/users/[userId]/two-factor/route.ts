import { apiAuthHandler, readId, readJsonBody } from '@/server/routes/api'
import { getEmptyResponse } from '@/server/utils/response'
import { resetUserTwoFactor, setUserTwoFactorRequired } from '@/server/actions/users'
import { SetTwoFactorRequiredSchema } from '@/@types/users/UserAccount'

/** Requires (or stops requiring) two-factor sign-in of this account */
export const PUT = apiAuthHandler<{ userId: string }>('users.manage', async (req, ctx, user) => {
    const userId = readId((await ctx.params).userId, 'user')
    await setUserTwoFactorRequired(user, userId, SetTwoFactorRequiredSchema.parse(await readJsonBody(req)))
    return getEmptyResponse()
})

/** Resets someone's two-factor sign-in (a lost phone): they sign in with their password and set it up again */
export const DELETE = apiAuthHandler<{ userId: string }>('users.manage', async (_req, ctx, user) => {
    await resetUserTwoFactor(user, readId((await ctx.params).userId, 'user'))
    return getEmptyResponse()
})
