import type { Metadata } from 'next'
import ChatClientPage from '@/components/chat/ChatClientPage'
import { requirePagePermission } from '@/server/actions/auth'
import { isChatConfigured } from '@/server/integrations/claude'

export const metadata: Metadata = { title: 'Chat' }

/** Chat (editors and administrators): ask Claude about everything in the hub */
export default async function ChatPage() {
    await requirePagePermission('chat.use')
    return <ChatClientPage initial={null} configured={isChatConfigured()} />
}
