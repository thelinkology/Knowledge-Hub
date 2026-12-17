import { apiAuthHandler, readId } from '@/server/routes/api'
import { getEmptyResponse } from '@/server/utils/response'
import { resetUserTwoFactor } from '@/server/actions/users'

/** Resets someone's two-factor sign-in (a lost phone): they sign in with their password and set it up again */
export const DELETE = apiAuthHandler<{ userId: string }>('users.manage', async (_req, ctx, user) => {
    await resetUserTwoFactor(user, readId((await ctx.params).userId, 'user'))
    return getEmptyResponse()
})
