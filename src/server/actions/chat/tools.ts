import 'server-only'
import { z } from 'zod'
import type Anthropic from '@anthropic-ai/sdk'
import {
    agentGetArticle,
    agentGetAsset,
    agentListClients,
    agentSearch,
    resolveAgentClient,
} from '@/server/actions/integrations/agent'
import { agentGetWorkspaceContext, agentListWorkspaceFiles } from '@/server/actions/integrations/workspace'
import { getClient } from '@/server/actions/clients'
import { getClientTasks } from '@/server/actions/tasks'
import { getClientFilePreview } from '@/server/actions/clientFiles'
import { getBrd, getBrds } from '@/server/actions/brds'
import { getIntakeEditor, getIntakes } from '@/server/actions/intake'
import { getProducts } from '@/server/actions/products'
import { reportError } from '@/server/observability/reportError'
import { AppError } from '@/@types/errors'
import { getBrdPath, getClientPath, getIntakePath } from '@/configs/app.config'
import { evaluateRules, formatAnswer } from '@/utils/intakeRules'
import { truncateForModel } from '@/utils/chat'
import type { AgentContext } from '@/@types/integrations/AgentApi'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ChatSource } from '@/@types/chat/Chat'

/*
 * What Claude can read in Chat: everything an editor sees in the hub (drafts included), through the same
 * actions the pages and the agent API use, run as the person asking. Read-only: Chat changes nothing.
 *
 * The tool list is part of every conversation's history (preserved thinking binds Claude's earlier reasoning
 * to it), so keep it stable: add tools rarely, and never rename one in place.
 */

/** Longest tool result sent to Claude (characters); longer text is cut with a note */
const MAX_RESULT = 60_000

const clientParam = {
    type: 'string',
    description: 'The client’s slug (e.g. "contoso") or id. Call list_clients first if you don’t know it.',
} as const

const tool = (
    name: string,
    description: string,
    properties: Record<string, unknown>,
    required: string[] = [],
): Anthropic.Beta.BetaTool => ({
    name,
    description,
    // Inputs stream as Claude writes them; each is checked against its schema below before it runs
    eager_input_streaming: true,
    input_schema: { type: 'object', properties, required, additionalProperties: false },
})

export const CHAT_TOOLS: Anthropic.Beta.BetaTool[] = [
    tool(
        'search_hub',
        'Full-text search over the knowledge base (articles, drafts included) and the library (scripts, templates, reference architectures, demo assets). Returns ids, titles, summaries and the matching passage. Search first, then read the best hits with read_article or read_library_item. Leave client empty to search shared knowledge and every client’s.',
        {
            query: { type: 'string', description: 'Words to search for (not a full question).' },
            type: {
                type: 'string',
                enum: ['all', 'article', 'asset'],
                description: 'article = knowledge base only, asset = library only. Default all.',
            },
            client: { ...clientParam, description: 'Only this client’s items plus shared knowledge (slug or id).' },
            product: { type: 'string', description: 'A product code, e.g. "acterys" or "fabric".' },
        },
        ['query'],
    ),
    tool(
        'read_article',
        'The full text (Markdown) of a knowledge base article by id, with its place in the table of contents.',
        { id: { type: 'string', description: 'The article id from search_hub.' } },
        ['id'],
    ),
    tool(
        'read_library_item',
        'A library item by id: how to use it (Markdown), its code snippet, its link, and a reference architecture’s diagram as text.',
        { id: { type: 'string', description: 'The item id from search_hub.' } },
        ['id'],
    ),
    tool(
        'list_clients',
        'Every client: id, slug, name, industry, status and a one-line summary. Use it to find a client’s slug.',
        {},
    ),
    tool(
        'get_client',
        'One client’s profile: industry, status, products, owner, account notes, and its discovery intakes and BRDs (ids and titles; read them with read_intake and read_brd).',
        { client: clientParam },
        ['client'],
    ),
    tool(
        'get_client_workspace',
        'A client’s delivery workspace for one product, as Markdown: the agent instructions (general and client), the builds and their status, the latest build’s files and the project files (with file ids), and the full decision log (D-001 …, with status). Use it for “where does this client stand”, decisions and builds.',
        {
            client: clientParam,
            product: {
                type: 'string',
                description: 'A product code. Optional: defaults to the product of the latest build.',
            },
        },
        ['client'],
    ),
    tool(
        'list_client_files',
        'Every file in a client’s workspace, for every build (the workspace context lists only the latest build’s): path, build, version, size and id.',
        { client: clientParam },
        ['client'],
    ),
    tool(
        'read_client_file',
        'The text of one file in a client’s workspace (Markdown, HTML, scripts, text; not zips or images), by file id.',
        { client: clientParam, file_id: { type: 'string', description: 'The file id.' } },
        ['client', 'file_id'],
    ),
    tool(
        'get_client_tasks',
        'A client’s task board: T-001 … (a subtask is T-001.1, under its main task) with title, status (todo, in_progress, in_review, done), kind, priority, due date, build, assignees and details.',
        {
            client: clientParam,
            status: {
                type: 'string',
                enum: ['todo', 'in_progress', 'in_review', 'done'],
                description: 'Only tasks in this column.',
            },
        },
        ['client'],
    ),
    tool(
        'read_brd',
        'A business requirements document (customer BRD or internal delivery brief) by id: its full text and milestones.',
        { id: { type: 'string', description: 'The BRD id from get_client.' } },
        ['id'],
    ),
    tool(
        'read_intake',
        'A discovery intake by id: every answer by question, the notes, and the gotchas and best practices its answers trigger.',
        { id: { type: 'string', description: 'The intake id from get_client.' } },
        ['id'],
    ),
]

const id = z.string().trim().min(1).max(100)
const client = z.string().trim().min(1).max(100)

const INPUTS = {
    search_hub: z.object({
        query: z.string().trim().min(1).max(200),
        type: z.enum(['all', 'article', 'asset']).optional(),
        client: client.optional(),
        product: z.string().trim().max(40).optional(),
    }),
    read_article: z.object({ id }),
    read_library_item: z.object({ id }),
    list_clients: z.object({}),
    get_client: z.object({ client }),
    get_client_workspace: z.object({ client, product: z.string().trim().max(40).optional() }),
    list_client_files: z.object({ client }),
    read_client_file: z.object({ client, file_id: id }),
    get_client_tasks: z.object({ client, status: z.enum(['todo', 'in_progress', 'in_review', 'done']).optional() }),
    read_brd: z.object({ id }),
    read_intake: z.object({ id }),
} satisfies Record<string, z.ZodTypeAny>

type ToolName = keyof typeof INPUTS
type ToolInput<N extends ToolName> = z.infer<(typeof INPUTS)[N]>

export interface ChatToolResult {
    content: string
    isError: boolean
    sources: ChatSource[]
}

/** What the person sees while a tool runs */
export function chatToolLabel(name: string, input: unknown): string {
    const value = (key: string) => {
        const v = (input as Record<string, unknown> | null)?.[key]
        return typeof v === 'string' ? v.slice(0, 80) : ''
    }
    switch (name) {
        case 'search_hub':
            return value('query') ? `Searching the hub for “${value('query')}”` : 'Searching the hub'
        case 'read_article':
            return 'Reading an article'
        case 'read_library_item':
            return 'Reading a library item'
        case 'list_clients':
            return 'Looking through the clients'
        case 'get_client':
            return `Opening ${value('client') || 'the client'}`
        case 'get_client_workspace':
            return `Reading ${value('client') || 'the client'}’s builds and decisions`
        case 'list_client_files':
            return `Listing ${value('client') || 'the client'}’s files`
        case 'read_client_file':
            return 'Reading a client file'
        case 'get_client_tasks':
            return `Checking ${value('client') || 'the client'}’s tasks`
        case 'read_brd':
            return 'Reading a BRD'
        case 'read_intake':
            return 'Reading a discovery intake'
        default:
            return 'Looking something up'
    }
}

const json = (value: unknown) => JSON.stringify(value)

/** Runs one tool call as `user`. Bad input and known errors come back as an error result Claude can act on. */
export async function runChatTool(user: SessionUser, name: string, input: unknown): Promise<ChatToolResult> {
    if (!(name in INPUTS)) return { content: `There is no tool called ${name}.`, isError: true, sources: [] }
    const parsed = INPUTS[name as ToolName].safeParse(input)
    if (!parsed.success) {
        return {
            content: `Invalid input for ${name}: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'input'} ${i.message}`).join('; ')}. Send it again with the fields the tool describes.`,
            isError: true,
            sources: [],
        }
    }
    // A personal-key context acting as the person: drafts readable, every client (editors and administrators)
    const agent: AgentContext = { keyId: 'chat', clientIds: user.clientIds, owner: user }
    try {
        const { content, sources = [] } = await execute(user, agent, name as ToolName, parsed.data as never)
        return { content: truncateForModel(content, MAX_RESULT), isError: false, sources }
    } catch (error) {
        if (error instanceof AppError && error.status < 500) {
            return { content: error.message, isError: true, sources: [] }
        }
        const reference = reportError(error, { source: 'server', path: `chat tool ${name}` })
        return {
            content: `The hub couldn’t answer this (reference ${reference}). Try another way, or tell the person it failed.`,
            isError: true,
            sources: [],
        }
    }
}

async function execute<N extends ToolName>(
    user: SessionUser,
    agent: AgentContext,
    name: N,
    input: ToolInput<N>,
): Promise<{ content: string; sources?: ChatSource[] }> {
    // Links are relative (/knowledge/articles/…): Chat runs inside the hub
    const origin = ''
    const clientId = async (value: string) => resolveAgentClient(agent, value)
    switch (name) {
        case 'search_hub': {
            const q = input as ToolInput<'search_hub'>
            const { results } = await agentSearch(
                agent,
                { q: q.query, type: q.type ?? 'all', client: q.client, product: q.product, limit: 15 },
                origin,
            )
            return {
                content: json({
                    results: results.map((r) => ({
                        id: r.id,
                        type: r.type,
                        title: r.title,
                        summary: r.summary,
                        snippet: r.snippet,
                        kind: r.kind,
                        client: r.client?.name ?? 'shared',
                        product: r.product?.code ?? null,
                        updatedAt: r.updatedAt.slice(0, 10),
                        path: r.url,
                    })),
                }),
            }
        }
        case 'read_article': {
            const article = await agentGetArticle(agent, (input as ToolInput<'read_article'>).id, origin)
            return {
                content: json(article),
                sources: [{ type: 'article', title: article.title, path: article.url }],
            }
        }
        case 'read_library_item': {
            const asset = await agentGetAsset(agent, (input as ToolInput<'read_library_item'>).id, origin)
            return { content: json(asset), sources: [{ type: 'asset', title: asset.title, path: asset.url }] }
        }
        case 'list_clients': {
            const { clients } = await agentListClients(agent)
            return { content: json({ clients: clients.map((c) => ({ ...c, path: getClientPath(c.id) })) }) }
        }
        case 'get_client': {
            const id = await clientId((input as ToolInput<'get_client'>).client)
            const [c, intakes, brds, products] = await Promise.all([
                getClient(id, user),
                getIntakes({ clientId: id }),
                getBrds({ clientId: id }),
                getProducts(),
            ])
            return {
                content: json({
                    id: c.id,
                    slug: c.slug,
                    name: c.name,
                    industry: c.industry,
                    status: c.status,
                    summary: c.summary,
                    website: c.website,
                    owner: c.ownerName,
                    products: products.filter((p) => c.productIds.includes(p.id)).map((p) => p.code),
                    notes: c.notes,
                    intakes: intakes.map((i) => ({
                        id: i.id,
                        title: i.title,
                        status: i.status,
                        updatedAt: i.updatedAt.toISOString().slice(0, 10),
                        path: getIntakePath(i.id),
                    })),
                    brds: brds.map((b) => ({
                        id: b.id,
                        title: b.title,
                        audience: b.audience,
                        status: b.status,
                        updatedAt: b.updatedAt.toISOString().slice(0, 10),
                        path: getBrdPath(b.id),
                    })),
                    path: getClientPath(c.id),
                }),
                sources: [{ type: 'client', title: c.name, path: getClientPath(c.id) }],
            }
        }
        case 'get_client_workspace': {
            const q = input as ToolInput<'get_client_workspace'>
            const id = await clientId(q.client)
            const context = await agentGetWorkspaceContext(id, { product: q.product }, origin, { apiHelp: false })
            return {
                content: context.markdown,
                sources: [
                    {
                        type: 'decisions',
                        title: `${context.client.name}: builds and decisions`,
                        path: getClientPath(id, 'decisions'),
                    },
                ],
            }
        }
        case 'list_client_files': {
            const id = await clientId((input as ToolInput<'list_client_files'>).client)
            const { builds, files } = await agentListWorkspaceFiles(id)
            const tags = new Map(builds.map((b) => [b.id, b.tag]))
            return {
                content: json({
                    builds: builds.map((b) => ({ id: b.id, tag: b.tag, status: b.status, summary: b.summary })),
                    files: files.map((f) => ({
                        id: f.id,
                        path: f.path,
                        build: f.buildId ? (tags.get(f.buildId) ?? null) : 'project',
                        version: f.currentVersion,
                        sizeBytes: f.sizeBytes,
                        updatedAt: f.updatedAt.toISOString().slice(0, 10),
                    })),
                }),
            }
        }
        case 'read_client_file': {
            const q = input as ToolInput<'read_client_file'>
            const id = await clientId(q.client)
            const preview = await getClientFilePreview(user, id, q.file_id)
            return {
                content: json({ path: preview.path, version: preview.version, kind: preview.kind, text: preview.text }),
                sources: [{ type: 'file', title: preview.path, path: getClientPath(id, 'files') }],
            }
        }
        case 'get_client_tasks': {
            const q = input as ToolInput<'get_client_tasks'>
            const id = await clientId(q.client)
            const all = await getClientTasks(id)
            const codes = new Map(all.map((t) => [t.id, t.code]))
            const tasks = all.filter((t) => !q.status || t.status === q.status)
            return {
                content: json({
                    tasks: tasks.map((t) => ({
                        code: t.code,
                        subtaskOf: t.parentId ? (codes.get(t.parentId) ?? null) : undefined,
                        title: t.title,
                        status: t.status,
                        kind: t.kind,
                        priority: t.priority,
                        startsOn: t.startsOn,
                        dueOn: t.dueOn,
                        build: t.buildTag,
                        assignees: t.assignees.map((a) => a.name),
                        comments: t.commentCount,
                        updatedAt: t.updatedAt.toISOString().slice(0, 10),
                        details: truncateForModel(t.details, 1500),
                    })),
                }),
                sources: [{ type: 'tasks', title: 'Task board', path: getClientPath(id, 'tasks') }],
            }
        }
        case 'read_brd': {
            const brd = await getBrd((input as ToolInput<'read_brd'>).id)
            return {
                content: json({
                    id: brd.id,
                    title: brd.title,
                    client: brd.clientName,
                    audience: brd.audience,
                    status: brd.status,
                    updatedAt: brd.updatedAt.toISOString().slice(0, 10),
                    milestones: brd.milestones,
                    body: brd.body,
                }),
                sources: [{ type: 'brd', title: brd.title, path: getBrdPath(brd.id) }],
            }
        }
        case 'read_intake': {
            const { intake, questions, rules } = await getIntakeEditor((input as ToolInput<'read_intake'>).id)
            const answers = questions
                .map((question) => ({
                    section: question.section,
                    question: question.label,
                    answer: formatAnswer(question, intake.answers[question.key]),
                }))
                .filter((a) => a.answer)
            const matched = evaluateRules(rules, intake.answers, intake.productIds)
            return {
                content: json({
                    id: intake.id,
                    title: intake.title,
                    client: intake.clientName,
                    status: intake.status,
                    updatedAt: intake.updatedAt.toISOString().slice(0, 10),
                    answers,
                    notes: intake.notes,
                    guidance: matched.map((rule) => ({ kind: rule.kind, title: rule.title, guidance: rule.guidance })),
                }),
                sources: [{ type: 'intake', title: intake.title, path: getIntakePath(intake.id) }],
            }
        }
    }
    throw new Error(`Unhandled chat tool ${name}`)
}
