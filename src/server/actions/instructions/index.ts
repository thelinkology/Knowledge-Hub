import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { assertPermission } from '@/server/actions/auth'
import { recordAudit } from '@/server/actions/audit'
import { assertClientExists } from '@/server/actions/clients'
import { knownProductIds } from '@/server/actions/products'
import { DataError, NotFoundError } from '@/@types/errors'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    AgentInstructions,
    AgentInstructionsLayers,
    AgentInstructionsRevision,
    InstructionsQuery,
    SaveInstructionsInput,
} from '@/@types/instructions/AgentInstructions'

/*
 * Agent instructions in two layers per product: the general instructions (`settings.manage`) and each
 * client's additional instructions (`clients.manage`). Reading needs `clients.read` (the routes check it).
 * Every save is a numbered version (public.save_agent_instructions); restoring saves an old one again.
 */

const SELECT = 'id, product_id, client_id, body, version, updated_at, updater:profiles(display_name)'

interface InstructionsRow {
    id: string
    product_id: string
    client_id: string | null
    body: string
    version: number
    updated_at: string
    updater: { display_name: string } | null
}

const mapInstructions = (row: InstructionsRow): AgentInstructions => ({
    id: row.id,
    productId: row.product_id,
    clientId: row.client_id,
    body: row.body,
    version: row.version,
    updatedAt: new Date(row.updated_at),
    updatedByName: row.updater?.display_name ?? null,
})

const empty = (productId: string, clientId: string | null): AgentInstructions => ({
    id: null,
    productId,
    clientId,
    body: '',
    version: 0,
    updatedAt: null,
    updatedByName: null,
})

async function assertProductExists(productId: string) {
    if (!(await knownProductIds([productId])).length)
        throw new DataError('That product doesn’t exist.', 'PRODUCT_NOT_FOUND')
}

async function loadLayer(productId: string, clientId: string | null): Promise<AgentInstructions> {
    let query = supabaseAdmin().from('agent_instructions').select(SELECT).eq('product_id', productId)
    query = clientId ? query.eq('client_id', clientId) : query.is('client_id', null)
    const row = unwrapMaybe(await query.maybeSingle(), 'load the instructions')
    return row ? mapInstructions(row as unknown as InstructionsRow) : empty(productId, clientId)
}

/** The general instructions for the product and, when asked for, the client's additional instructions */
export async function getInstructionsLayers({
    productId,
    clientId,
}: InstructionsQuery): Promise<AgentInstructionsLayers> {
    await assertProductExists(productId)
    if (clientId) await assertClientExists(clientId)
    const [general, client] = await Promise.all([
        loadLayer(productId, null),
        clientId ? loadLayer(productId, clientId) : Promise.resolve(null),
    ])
    return { general, client }
}

/** Only administrators change the general layer; editors change a client's */
const assertCanEdit = (user: SessionUser, clientId: string | null) =>
    assertPermission(user, clientId ? 'clients.manage' : 'settings.manage')

export async function saveInstructions(user: SessionUser, input: SaveInstructionsInput): Promise<AgentInstructions> {
    assertCanEdit(user, input.clientId)
    await assertProductExists(input.productId)
    if (input.clientId) await assertClientExists(input.clientId)
    const { data: version, error } = await supabaseAdmin().rpc('save_agent_instructions', {
        p_product_id: input.productId,
        p_client_id: input.clientId as string,
        p_body: input.body,
        p_note: input.note,
        p_saved_by: user.id,
        p_expected_version: input.expectedVersion as number,
    })
    if (error) throw toAppError(error, 'save the instructions')
    await recordAudit(user, 'agent_instructions.saved', 'agent_instructions', null, {
        productId: input.productId,
        clientId: input.clientId,
        version,
        note: input.note,
    })
    return loadLayer(input.productId, input.clientId)
}

async function findInstructions(instructionsId: string) {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('agent_instructions')
            .select('id, product_id, client_id')
            .eq('id', instructionsId)
            .maybeSingle(),
        'find the instructions',
    )
    if (!row) throw new NotFoundError('Those instructions don’t exist.', 'INSTRUCTIONS_NOT_FOUND')
    return row
}

export async function getInstructionsRevisions(instructionsId: string): Promise<AgentInstructionsRevision[]> {
    await findInstructions(instructionsId)
    const rows = unwrap(
        await supabaseAdmin()
            .from('agent_instruction_revisions')
            .select('id, version, body, note, created_at, saver:profiles(display_name)')
            .eq('instructions_id', instructionsId)
            .order('version', { ascending: false })
            .limit(200),
        'load the history',
    )
    return rows.map((row) => ({
        id: row.id,
        version: row.version,
        body: row.body,
        note: row.note,
        savedByName: (row.saver as { display_name: string } | null)?.display_name ?? null,
        createdAt: new Date(row.created_at),
    }))
}

/** Restoring saves the old text as a new version (history is never rewritten) */
export async function restoreInstructionsRevision(
    user: SessionUser,
    instructionsId: string,
    revisionId: string,
): Promise<AgentInstructions> {
    const instructions = await findInstructions(instructionsId)
    assertCanEdit(user, instructions.client_id)
    const revision = unwrapMaybe(
        await supabaseAdmin()
            .from('agent_instruction_revisions')
            .select('version, body')
            .eq('id', revisionId)
            .eq('instructions_id', instructionsId)
            .maybeSingle(),
        'find the version',
    )
    if (!revision) throw new NotFoundError('That version doesn’t exist.', 'REVISION_NOT_FOUND')
    return saveInstructions(user, {
        productId: instructions.product_id,
        clientId: instructions.client_id,
        body: revision.body,
        note: `Restored version ${revision.version}`,
        expectedVersion: null,
    })
}
