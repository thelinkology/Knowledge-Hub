import 'server-only'
import type { NextRequest } from 'next/server'
import { apiHandler, type ApiRouteContext } from '@/server/routes/api'
import { authenticateAgent } from '@/server/security/agentAuth'
import { resolveAgentClient } from '@/server/actions/integrations/agent'
import { ForbiddenError } from '@/@types/errors'
import type { AgentContext } from '@/@types/integrations/AgentApi'
import type { SessionUser } from '@/@types/auth/SessionUser'

type AgentRouteHandler<P extends Record<string, string>> = (
    req: NextRequest,
    ctx: ApiRouteContext<P>,
    agent: AgentContext,
) => Promise<Response>

type WorkspaceRouteHandler<P extends Record<string, string>> = (
    req: NextRequest,
    ctx: ApiRouteContext<P>,
    consultant: SessionUser,
    clientId: string,
) => Promise<Response>

/**
 * Wraps an agent API route (/api/v1): authenticates the API key (401), applies the per-key rate limit (429)
 * and turns thrown errors into JSON. Published-knowledge routes export it as `GET` only. The handler must
 * respect `agent.clientIds` (a key reads shared knowledge plus its clients' knowledge).
 */
export const agentHandler = <P extends Record<string, string> = Record<string, string>>(
    handler: AgentRouteHandler<P>,
) =>
    apiHandler<P>(async (req, ctx) => {
        const agent = await authenticateAgent(req)
        return handler(req, ctx, agent)
    })

/**
 * Wraps a client workspace route (/api/v1/clients/[client]/…): only a personal key (Claude Code) may use it
 * (403 for a Copilot Studio key), and the handler runs as the key's owner — the same actions, checks and
 * audit as the web UI (the audit also records the key). `[client]` is a client slug or id (404 if unknown).
 */
export const agentWorkspaceHandler = <P extends { client: string } = { client: string }>(
    handler: WorkspaceRouteHandler<P>,
) =>
    agentHandler<P>(async (req, ctx, agent) => {
        if (!agent.owner) {
            throw new ForbiddenError(
                'Client workspaces need a personal API key (made on My profile). This key reads published knowledge only.',
                'PERSONAL_KEY_REQUIRED',
            )
        }
        const clientId = await resolveAgentClient(agent, (await ctx.params).client)
        return handler(req, ctx, agent.owner, clientId)
    })
