import { apiAuthHandler, readId } from '@/server/routes/api'
import { getEmptyResponse, getJsonResponse } from '@/server/utils/response'
import { deleteChatConversation, getChatConversation } from '@/server/actions/chat'

type Params = { conversationId: string }

/** One of your conversations, with its messages */
export const GET = apiAuthHandler<Params>('chat.use', async (_req, ctx, user) =>
    getJsonResponse(await getChatConversation(user, readId((await ctx.params).conversationId, 'conversation'))),
)

/** Deletes one of your conversations (it can't be brought back) */
export const DELETE = apiAuthHandler<Params>('chat.use', async (_req, ctx, user) => {
    await deleteChatConversation(user, readId((await ctx.params).conversationId, 'conversation'))
    return getEmptyResponse()
})
