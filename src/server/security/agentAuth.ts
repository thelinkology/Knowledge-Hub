import 'server-only'
import type { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrapMaybe } from '@/server/data/supabase/errors'
import { hashApiKey } from '@/server/actions/integrations'
import { hasTwoFactor, twoFactorRequiredOf } from '@/server/actions/auth'
import { enforceRateLimit } from '@/server/security/rateLimit'
import { UnauthorizedError } from '@/@types/errors'
import { hasPermission, rolePermissions } from '@/@types/auth/Roles'
import { readApiKey } from '@/utils/apiKeys'
import type { AgentContext } from '@/@types/integrations/AgentApi'

/** last_used_at is written at most this often per key (it's for "is this key still in use?", not metering) */
const LAST_USED_RESOLUTION_MS = 60_000

const invalidKey = () => new UnauthorizedError('A valid API key is required.', 'INVALID_API_KEY')

/**
 * Authenticates an agent request (/api/v1). The key comes from `Authorization: Bearer <key>` or
 * `x-api-key` — never from the query string. Only its SHA-256 is looked up; revoked keys are refused.
 * Every request counts against the key's rate limit. The key itself is never logged.
 */
export async function authenticateAgent(req: NextRequest): Promise<AgentContext> {
    const secret = readApiKey(req.headers)
    if (!secret) throw invalidKey()

    const key = unwrapMaybe(
        await supabaseAdmin()
            .from('api_keys')
            .select(
                'id, all_clients, last_used_at, owner_id, api_key_clients(client_id), owner:profiles!api_keys_owner_id_fkey(id, email, display_name, role, two_factor_required)',
            )
            .eq('key_hash', hashApiKey(secret))
            .is('revoked_at', null)
            .maybeSingle(),
        'check the API key',
    )
    if (!key) throw invalidKey()
    // A personal key works only while its owner may still change client workspaces
    if (key.owner_id && (!key.owner || !hasPermission(key.owner.role, 'clients.manage'))) {
        throw new UnauthorizedError(
            'This personal key’s owner can no longer edit client workspaces, so the key doesn’t work.',
            'KEY_OWNER_NOT_EDITOR',
        )
    }
    // …and, when two-factor sign-in is required of the owner, only once they've set it up: a key made before the
    // requirement can't stand in for it (one extra lookup, only for owners it's required of)
    if (key.owner && twoFactorRequiredOf(key.owner) && !(await hasTwoFactor(key.owner.id))) {
        throw new UnauthorizedError(
            'Two-factor sign-in is required for this key’s owner, who hasn’t set it up yet. Sign in to Athena, set it up, then try again.',
            'KEY_OWNER_NEEDS_TWO_FACTOR',
        )
    }

    await enforceRateLimit('agentPerKey', key.id)

    const lastUsed = key.last_used_at ? new Date(key.last_used_at).getTime() : 0
    if (Date.now() - lastUsed >= LAST_USED_RESOLUTION_MS) {
        const { error } = await supabaseAdmin()
            .from('api_keys')
            .update({ last_used_at: new Date().toISOString() })
            .eq('id', key.id)
        // Bookkeeping only: a failure here must not fail the agent's request
        if (error) console.error('[agent-auth] Couldn’t record key use', key.id, error.message)
    }

    return {
        keyId: key.id,
        clientIds: key.all_clients ? null : key.api_key_clients.map((link) => link.client_id),
        owner: key.owner
            ? {
                  id: key.owner.id,
                  email: key.owner.email,
                  name: key.owner.display_name,
                  role: key.owner.role,
                  permissions: [...rolePermissions[key.owner.role]],
                  clientIds: null,
                  apiKeyId: key.id,
              }
            : null,
    }
}
