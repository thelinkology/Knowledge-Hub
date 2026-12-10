import { apiAuthHandler, readQuery } from '@/server/routes/api'
import { getJsonResponse } from '@/server/utils/response'
import { getChatConversations } from '@/server/actions/chat'
import { ChatListQuerySchema } from '@/@types/chat/Chat'

/** Your conversations, newest first (?q= searches titles and first questions) */
export const GET = apiAuthHandler('chat.use', async (req, _ctx, user) =>
    getJsonResponse(await getChatConversations(user, ChatListQuerySchema.parse(readQuery(req)))),
)
