import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import ChatClientPage from '@/components/chat/ChatClientPage'
import { getChatConversation } from '@/server/actions/chat'
import { requirePagePermission } from '@/server/actions/auth'
import { isChatConfigured } from '@/server/integrations/claude'
import { isNotFound } from '@/server/utils/errors'
import { isUuid } from '@/utils/ids'

export const metadata: Metadata = { title: 'Chat' }

interface ChatConversationPageProps {
    params: Promise<{ conversationId: string }>
}

/** One of your conversations (anyone else's is a 404) */
export default async function ChatConversationPage({ params }: ChatConversationPageProps) {
    const user = await requirePagePermission('chat.use')
    const { conversationId } = await params
    if (!isUuid(conversationId)) notFound()

    let conversation
    try {
        conversation = await getChatConversation(user, conversationId)
    } catch (error) {
        if (isNotFound(error)) notFound()
        throw error
    }
    return <ChatClientPage initial={conversation} configured={isChatConfigured()} />
}
