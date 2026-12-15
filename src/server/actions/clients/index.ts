import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { removeClientFiles } from '@/server/data/supabase/storage'
import { recordAudit } from '@/server/actions/audit'
import { knownProductIds } from '@/server/actions/products'
import { DataError, NotFoundError } from '@/@types/errors'
import { hasPermission } from '@/@types/auth/Roles'
import { slugify } from '@/utils/slugs'
import { allInOrder } from '@/utils/promises'
import { dateKey, nextOccurrence } from '@/utils/calendar'
import { inClientScope, type ClientScope } from '@/utils/clientScope'
import { OPEN_ISSUE_STATUSES } from '@/@types/issues/ClientIssue'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { EventRepeat } from '@/@types/calendar/ClientEvent'
import type {
    Client,
    ClientInput,
    ClientNextEvent,
    ClientOption,
    ClientsQuery,
    ClientSummary,
} from '@/@types/clients/Client'

const SUMMARY_SELECT =
    'id, name, slug, industry, summary, status, product_ids, updated_at, owner:profiles!clients_owner_id_fkey(display_name)'

type SummaryRow = {
    id: string
    name: string
    slug: string
    industry: string
    summary: string
    status: ClientSummary['status']
    product_ids: string[]
    updated_at: string
    owner: { display_name: string } | null
}

const mapSummary = (row: SummaryRow): ClientSummary => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    industry: row.industry,
    summary: row.summary,
    status: row.status,
    productIds: row.product_ids,
    ownerName: row.owner?.display_name ?? null,
    updatedAt: new Date(row.updated_at),
})

/** The clients list; `scope` limits it to those clients (viewers: their own, for the knowledge filters) */
export async function getClients(
    { q, status }: ClientsQuery = {},
    scope: ClientScope = null,
): Promise<ClientSummary[]> {
    if (scope && !scope.length) return []
    let query = supabaseAdmin().from('clients').select(SUMMARY_SELECT).order('name').limit(1000)
    if (scope) query = query.in('id', [...scope])
    if (status) query = query.eq('status', status)
    if (q) {
        const term = q.replace(/[%_,()\\]/g, ' ').trim()
        if (term) query = query.or(`name.ilike.%${term}%,industry.ilike.%${term}%,summary.ilike.%${term}%`)
    }
    return unwrap(await query, 'load clients').map((row) => mapSummary(row as SummaryRow))
}

/** Names for pickers */
export async function getClientOptions(): Promise<ClientOption[]> {
    return unwrap(await supabaseAdmin().from('clients').select('id, name').order('name').limit(1000), 'load clients')
}

export async function findClient(clientId: string) {
    return unwrapMaybe(
        await supabaseAdmin().from('clients').select('id, name').eq('id', clientId).maybeSingle(),
        'find the client',
    )
}

/** Throws a 400 when a form refers to a client that doesn't exist */
export async function assertClientExists(clientId: string | null) {
    if (clientId && !(await findClient(clientId))) throw new DataError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
}

/** Throws a 400 unless every id is an existing client; returns the ids without duplicates */
export async function assertClientsExist(clientIds: readonly string[]): Promise<string[]> {
    const unique = [...new Set(clientIds)]
    if (!unique.length) return []
    const found = unwrap(await supabaseAdmin().from('clients').select('id').in('id', unique), 'check the clients')
    if (found.length !== unique.length) {
        throw new DataError('One of those clients doesn’t exist any more. Reload and try again.', 'CLIENT_NOT_FOUND')
    }
    return unique
}

const count = async (table: 'articles' | 'library_assets', clientId: string, publishedOnly: boolean) => {
    let query = supabaseAdmin().from(table).select('id', { count: 'exact', head: true }).eq('client_id', clientId)
    query = publishedOnly ? query.eq('status', 'published') : query.neq('status', 'archived')
    return (await query).count ?? 0
}

const countWork = async (table: 'intakes' | 'brds', clientId: string) =>
    (await supabaseAdmin().from(table).select('id', { count: 'exact', head: true }).eq('client_id', clientId)).count ??
    0

/** Open main tasks (what the board shows), or, with `overdueBefore`, everything late, subtasks included */
const countTasks = async (clientId: string, overdueBefore?: string) => {
    let query = supabaseAdmin()
        .from('client_tasks')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', clientId)
        .neq('status', 'done')
    query = overdueBefore ? query.lt('due_on', overdueBefore) : query.is('parent_id', null)
    return (await query).count ?? 0
}

const countOpenIssues = async (clientId: string, overdueBefore?: string) => {
    let query = supabaseAdmin()
        .from('client_issues')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', clientId)
        .in('status', [...OPEN_ISSUE_STATUSES])
    if (overdueBefore) query = query.lt('due_on', overdueBefore)
    return (await query).count ?? 0
}

/**
 * The first event occurrence starting today or later. Reads the events that can still occur (one-off events from
 * today, repeating ones not yet ended), earliest first; 200 is far more than a client's calendar holds.
 */
async function findNextEvent(clientId: string, today: string): Promise<ClientNextEvent | null> {
    const rows = unwrap(
        await supabaseAdmin()
            .from('client_events')
            .select('id, title, starts_on, ends_on, start_time, end_time, repeat, repeat_until')
            .eq('client_id', clientId)
            .or(`starts_on.gte.${today},repeat_until.gte.${today}`)
            .order('starts_on')
            .limit(200),
        'load the next event',
    )
    const next = nextOccurrence(
        rows.map((row) => ({
            id: row.id,
            title: row.title,
            startsOn: row.starts_on,
            endsOn: row.ends_on,
            startTime: row.start_time ? row.start_time.slice(0, 5) : null,
            endTime: row.end_time ? row.end_time.slice(0, 5) : null,
            repeat: row.repeat as EventRepeat,
            repeatUntil: row.repeat_until,
        })),
        today,
    )
    return next && { title: next.item.title, startsOn: next.startsOn, startTime: next.item.startTime }
}

/**
 * The client with counts. Viewers' counts include only what they can open (published knowledge, no requirements;
 * tasks and the calendar need `clients.read`, issues `issues.use` on one of their clients). Overdue and the next
 * event are measured against the server's current date (`today`): simple, and at most a few hours off for people
 * far from the server's time zone.
 */
export async function getClient(clientId: string, viewer?: SessionUser): Promise<Client> {
    const publishedOnly = !!viewer && !hasPermission(viewer.role, 'knowledge.manage')
    const seesRequirements = !viewer || hasPermission(viewer.role, 'requirements.manage')
    const seesWork = !viewer || hasPermission(viewer.role, 'clients.read')
    const seesIssues =
        !viewer || (hasPermission(viewer.role, 'issues.use') && inClientScope(viewer.clientIds, clientId))
    const today = dateKey(new Date())
    const loadRow = async () => {
        const found = unwrapMaybe(
            await supabaseAdmin()
                .from('clients')
                .select(`${SUMMARY_SELECT}, website, notes, owner_id, created_at`)
                .eq('id', clientId)
                .maybeSingle(),
            'load the client',
        )
        if (!found) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
        return found
    }
    // One query each, all at once; "not found" (the first step) wins over any count's error
    const [row, articles, assets, intakes, brds, openTasks, overdueTasks, openIssues, overdueIssues, nextEvent] =
        await allInOrder([
            loadRow(),
            count('articles', clientId, publishedOnly),
            count('library_assets', clientId, publishedOnly),
            seesRequirements ? countWork('intakes', clientId) : 0,
            seesRequirements ? countWork('brds', clientId) : 0,
            seesWork ? countTasks(clientId) : 0,
            seesWork ? countTasks(clientId, today) : 0,
            seesIssues ? countOpenIssues(clientId) : 0,
            seesIssues ? countOpenIssues(clientId, today) : 0,
            seesWork ? findNextEvent(clientId, today) : null,
        ])
    return {
        ...mapSummary(row as SummaryRow),
        website: row.website,
        notes: row.notes,
        ownerId: row.owner_id,
        createdAt: new Date(row.created_at),
        counts: {
            articles,
            assets,
            intakes,
            brds,
            openTasks,
            overdue: overdueTasks + overdueIssues,
            openIssues,
            nextEvent,
        },
    }
}

/** A unique slug: "contoso", then "contoso-2", … */
async function uniqueSlug(name: string, exceptId?: string) {
    // Room for a "-NN" suffix within the 80-character limit; at least 2 characters
    const slug = slugify(name).slice(0, 74).replace(/-+$/, '')
    const base = slug.length >= 2 ? slug : `client-${slug || 'x'}`
    const rows = unwrap(
        await supabaseAdmin().from('clients').select('id, slug').like('slug', `${base}%`).limit(1000),
        'check the name',
    )
    const taken = new Set(rows.filter((r) => r.id !== exceptId).map((r) => r.slug))
    if (!taken.has(base)) return base
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}

async function toRow(input: ClientInput) {
    if (input.ownerId) {
        const owner = unwrapMaybe(
            await supabaseAdmin().from('profiles').select('id').eq('id', input.ownerId).maybeSingle(),
            'find the owner',
        )
        if (!owner) throw new DataError('That owner doesn’t exist.', 'OWNER_NOT_FOUND')
    }
    return {
        name: input.name,
        industry: input.industry,
        website: input.website,
        summary: input.summary,
        notes: input.notes,
        status: input.status,
        product_ids: await knownProductIds(input.productIds),
        owner_id: input.ownerId,
    }
}

export async function createClient(user: SessionUser, input: ClientInput): Promise<Client> {
    const inserted = unwrap(
        await supabaseAdmin()
            .from('clients')
            .insert({ ...(await toRow(input)), slug: await uniqueSlug(input.name), created_by: user.id })
            .select('id')
            .single(),
        'create the client',
    )
    await recordAudit(user.id, 'client.created', 'client', inserted.id, { name: input.name })
    return getClient(inserted.id)
}

export async function updateClient(user: SessionUser, clientId: string, input: ClientInput): Promise<Client> {
    const existing = await findClient(clientId)
    if (!existing) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
    const row = await toRow(input)
    const slug = existing.name === input.name ? undefined : await uniqueSlug(input.name, clientId)
    check(
        await supabaseAdmin()
            .from('clients')
            .update(slug ? { ...row, slug } : row)
            .eq('id', clientId),
        'save the client',
    )
    return getClient(clientId)
}

/**
 * Deletes the client and everything that belongs only to them (their articles, assets, intakes, BRDs, and
 * their folder: builds, files with every version, decision log, instructions)
 */
export async function deleteClient(user: SessionUser, clientId: string) {
    const existing = await findClient(clientId)
    if (!existing) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
    const stored = unwrap(
        await supabaseAdmin()
            .from('client_file_versions')
            .select('storage_path, file:client_files!client_file_versions_file_id_fkey!inner(client_id)')
            .eq('file.client_id', clientId)
            .limit(100000),
        'load the client’s files',
    )
    check(await supabaseAdmin().from('clients').delete().eq('id', clientId), 'delete the client')
    await removeClientFiles([...new Set(stored.map((row) => row.storage_path))])
    await recordAudit(user.id, 'client.deleted', 'client', clientId, { name: existing.name })
}
