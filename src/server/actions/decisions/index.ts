import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { toAppError, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { recordAudit } from '@/server/actions/audit'
import { recordActivity } from '@/server/actions/activity'
import { findClient } from '@/server/actions/clients'
import { DataError, NotFoundError } from '@/@types/errors'
import { decisionCode } from '@/utils/decisionLog'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ClientDecision, DecisionRevision, DecisionStatus, SaveDecisionInput } from '@/@types/decisions/Decision'

/*
 * The client decision log. Every change is a numbered version (public.save_client_decision); restoring saves
 * an old version again as a new one. Decisions are withdrawn or superseded, never deleted. Callers have
 * checked `clients.read` (reads) or `clients.manage` (writes); the routes do.
 */

const SELECT =
    'id, number, title, details, decided_by, decided_on, source, status, build_id, version, updated_at, build:client_builds(tag), updater:profiles!client_decisions_updated_by_fkey(display_name)'

interface DecisionRow {
    id: string
    number: number
    title: string
    details: string
    decided_by: string
    decided_on: string | null
    source: string
    status: DecisionStatus
    build_id: string | null
    version: number
    updated_at: string
    build: { tag: string } | null
    updater: { display_name: string } | null
}

const mapDecision = (row: DecisionRow): ClientDecision => ({
    id: row.id,
    number: row.number,
    code: decisionCode(row.number),
    title: row.title,
    details: row.details,
    decidedBy: row.decided_by,
    decidedOn: row.decided_on,
    source: row.source,
    status: row.status,
    buildId: row.build_id,
    buildTag: row.build?.tag ?? null,
    version: row.version,
    updatedAt: new Date(row.updated_at),
    updatedByName: row.updater?.display_name ?? null,
})

async function assertClient(clientId: string) {
    if (!(await findClient(clientId))) throw new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')
}

async function loadDecision(clientId: string, decisionId: string): Promise<ClientDecision> {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_decisions')
            .select(SELECT)
            .eq('id', decisionId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'load the decision',
    )
    if (!row) throw new NotFoundError('That decision doesn’t exist.', 'DECISION_NOT_FOUND')
    return mapDecision(row as unknown as DecisionRow)
}

/** The client's decisions in number order */
export async function getClientDecisions(clientId: string): Promise<ClientDecision[]> {
    await assertClient(clientId)
    return unwrap(
        await supabaseAdmin()
            .from('client_decisions')
            .select(SELECT)
            .eq('client_id', clientId)
            .order('number')
            .limit(5000),
        'load the decision log',
    ).map((row) => mapDecision(row as unknown as DecisionRow))
}

/** Adds a decision (decisionId null: it takes the next number) or saves a change as a new version */
export async function saveClientDecision(
    user: SessionUser,
    clientId: string,
    decisionId: string | null,
    input: SaveDecisionInput,
): Promise<ClientDecision> {
    await assertClient(clientId)
    if (input.buildId) {
        const build = unwrapMaybe(
            await supabaseAdmin()
                .from('client_builds')
                .select('id')
                .eq('id', input.buildId)
                .eq('client_id', clientId)
                .maybeSingle(),
            'find the build',
        )
        if (!build) throw new DataError('That build doesn’t exist for this client.', 'BUILD_NOT_FOUND')
    }
    const before = decisionId ? await loadDecision(clientId, decisionId) : null
    const { data, error } = await supabaseAdmin().rpc('save_client_decision', {
        p_client_id: clientId,
        p_decision_id: decisionId as string,
        p_fields: {
            title: input.title,
            details: input.details,
            decidedBy: input.decidedBy,
            decidedOn: input.decidedOn,
            source: input.source,
            status: input.status,
            buildId: input.buildId,
        },
        p_saved_by: user.id,
        p_expected_version: input.expectedVersion as number,
    })
    if (error) throw toAppError(error, 'save the decision')
    const after = await loadDecision(clientId, data as string)
    const base = { clientId, area: 'decision' as const, subjectId: after.id, subjectLabel: after.code }
    if (!before) {
        await recordActivity(user, { ...base, action: 'added', details: { title: after.title, to: after.status } })
    } else if (before.status !== after.status) {
        await recordActivity(user, {
            ...base,
            action: 'status_changed',
            details: { from: before.status, to: after.status, title: after.title },
        })
    } else {
        await recordActivity(user, { ...base, action: 'changed', details: { title: after.title } })
    }
    return after
}

export async function getDecisionRevisions(clientId: string, decisionId: string): Promise<DecisionRevision[]> {
    await loadDecision(clientId, decisionId)
    const rows = unwrap(
        await supabaseAdmin()
            .from('client_decision_revisions')
            .select(
                'id, version, title, details, decided_by, decided_on, source, status, created_at, saver:profiles(display_name)',
            )
            .eq('decision_id', decisionId)
            .order('version', { ascending: false })
            .limit(200),
        'load the history',
    )
    return rows.map((row) => ({
        id: row.id,
        version: row.version,
        title: row.title,
        details: row.details,
        decidedBy: row.decided_by,
        decidedOn: row.decided_on,
        source: row.source,
        status: row.status,
        savedByName: (row.saver as { display_name: string } | null)?.display_name ?? null,
        createdAt: new Date(row.created_at),
    }))
}

/** Restoring saves the old version as a new one (history is never rewritten) */
export async function restoreDecisionRevision(
    user: SessionUser,
    clientId: string,
    decisionId: string,
    revisionId: string,
): Promise<ClientDecision> {
    const decision = await loadDecision(clientId, decisionId)
    const revision = unwrapMaybe(
        await supabaseAdmin()
            .from('client_decision_revisions')
            .select('version, title, details, decided_by, decided_on, source, status, build_id')
            .eq('id', revisionId)
            .eq('decision_id', decisionId)
            .maybeSingle(),
        'find the version',
    )
    if (!revision) throw new NotFoundError('That version doesn’t exist.', 'REVISION_NOT_FOUND')
    // A build deleted since then is dropped rather than refused
    const buildExists =
        !!revision.build_id &&
        !!unwrapMaybe(
            await supabaseAdmin().from('client_builds').select('id').eq('id', revision.build_id).maybeSingle(),
            'find the build',
        )
    const restored = await saveClientDecision(user, clientId, decisionId, {
        title: revision.title,
        details: revision.details,
        decidedBy: revision.decided_by,
        decidedOn: revision.decided_on,
        source: revision.source,
        status: revision.status,
        buildId: buildExists ? revision.build_id : null,
        expectedVersion: decision.version,
    })
    await recordAudit(user, 'decision.restored', 'client', clientId, {
        decision: decision.code,
        version: revision.version,
    })
    return restored
}
