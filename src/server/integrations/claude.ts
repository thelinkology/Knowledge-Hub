import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { ServiceUnavailableError } from '@/@types/errors'

/*
 * The Claude API client for Chat. The key (ANTHROPIC_API_KEY) is server-only and billed per token by
 * Anthropic, separately from the team's Claude Enterprise seats. CHAT_MODEL picks the model new conversations
 * use (default Claude Opus 5.5); a conversation keeps the model it started with.
 */

export const DEFAULT_CHAT_MODEL = 'claude-opus-5-5'

/** Chat is set up on this deployment */
export const isChatConfigured = () => !!process.env.ANTHROPIC_API_KEY

/** The model a new conversation starts with */
export const chatModel = () => process.env.CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL

let client: Anthropic | null = null

export function claudeClient(): Anthropic {
    if (!isChatConfigured()) {
        throw new ServiceUnavailableError(
            'Chat isn’t set up on this site yet: an administrator needs to add ANTHROPIC_API_KEY in Vercel and redeploy.',
            'CHAT_NOT_CONFIGURED',
        )
    }
    // The SDK retries rate limits, overloads and dropped connections itself (twice by default)
    client ??= new Anthropic()
    return client
}
