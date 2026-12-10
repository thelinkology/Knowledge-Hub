import 'server-only'
import { DataError, NotFoundError } from '@/@types/errors'
import { getProducts } from '@/server/actions/products'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrapMaybe } from '@/server/data/supabase/errors'
import { getInstructionsLayers } from '@/server/actions/instructions'
import { getClientDecisions } from '@/server/actions/decisions'
import { getClientFileDownload, getClientWorkspaceFiles } from '@/server/actions/clientFiles'
import { CLIENT_FILE_URL_SECONDS } from '@/server/data/supabase/storage'
import { resolveProductFilter } from '@/server/actions/integrations/agent'
import { agentApiBasePath } from '@/configs/app.config'
import { composeDecisionLogMarkdown } from '@/utils/decisionLog'
import { composeWorkspaceContextMarkdown, latestBuild } from '@/utils/workspaceContext'
import type { AgentContextQuery, AgentFileDownload, AgentWorkspaceContext } from '@/@types/integrations/AgentApi'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ClientWorkspaceFiles } from '@/@types/clientFiles/ClientWorkspace'

/*
 * The client workspace for a personal API key (Claude Code acting as a consultant): the context a build
 * session starts from, and the file list and downloads. Writes go straight to the same actions the web UI
 * uses (server/actions/clientFiles, decisions), as the key's owner. The routes (agentWorkspaceHandler) have
 * checked the key and resolved the client.
 */

/**
 * Everything a build session starts from, as one Markdown document: the general instructions for the
 * product, the client's additional instructions, the builds, the latest build's files, project files and the
 * decision log. `product` defaults to the product of the latest build.
 */
export async function agentGetWorkspaceContext(
    clientId: string,
    query: AgentContextQuery,
    origin: string,
    { apiHelp = true }: { apiHelp?: boolean } = {},
): Promise<AgentWorkspaceContext> {
    const client = unwrapMaybe(
        await supabaseAdmin().from('clients').select('id, slug, name').eq('id', clientId).maybeSingle(),
        'find the client',
    )
    if (!client) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
    const [workspace, decisions, products] = await Promise.all([
        getClientWorkspaceFiles(clientId),
        getClientDecisions(clientId),
        getProducts(),
    ])
    const latest = latestBuild(workspace.builds)
    const productId = (await resolveProductFilter(query.product)) ?? latest?.productId
    if (!productId) {
        const codes = products
            .filter((p) => p.active)
            .map((p) => p.code)
            .join(', ')
        throw new DataError(
            `Say which product the work is for in \`product\` (this client has no build with a product yet). Product codes: ${codes}.`,
            'PRODUCT_REQUIRED',
        )
    }
    const product = products.find((p) => p.id === productId)
    if (!product) throw new NotFoundError('That product doesn’t exist.', 'PRODUCT_NOT_FOUND')
    const { general, client: clientLayer } = await getInstructionsLayers({ productId, clientId })

    const productCode = (id: string | null) => products.find((p) => p.id === id)?.code ?? null
    const markdown = composeWorkspaceContextMarkdown({
        clientName: client.name,
        productName: product.name,
        general,
        client: clientLayer ?? { version: 0, body: '' },
        builds: workspace.builds.map((b) => ({ ...b, productCode: productCode(b.productId) })),
        files: workspace.files.filter((f) => !f.deletedAt),
        decisionLog: composeDecisionLogMarkdown(client.name, decisions, new Date().toISOString().slice(0, 10)),
        apiBase: apiHelp ? `${origin}${agentApiBasePath}/clients/${client.slug}` : '',
        kbUrl: `${origin}${agentApiBasePath}/knowledge/kb/${product.code}`,
    })

    return {
        client: { id: client.id, slug: client.slug, name: client.name },
        product: { id: product.id, code: product.code, name: product.name },
        instructionsVersions: { general: general.version, client: clientLayer?.version ?? 0 },
        latestBuild: latest ? { id: latest.id, tag: latest.tag, status: latest.status, summary: latest.summary } : null,
        markdown: `${markdown}\n`,
    }
}

/** Builds and the files in use (deleted files are left out) */
export async function agentListWorkspaceFiles(clientId: string): Promise<ClientWorkspaceFiles> {
    const workspace = await getClientWorkspaceFiles(clientId)
    return { builds: workspace.builds, files: workspace.files.filter((f) => !f.deletedAt) }
}

export async function agentGetFileDownload(
    consultant: SessionUser,
    clientId: string,
    fileId: string,
    version?: number,
): Promise<AgentFileDownload> {
    const download = await getClientFileDownload(consultant, clientId, fileId, version)
    return { ...download, expiresInSeconds: CLIENT_FILE_URL_SECONDS }
}
