import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrap } from '@/server/data/supabase/errors'
import { asObject, toJson } from '@/server/data/supabase/json'
import { ACTIVITY_PAGE_SIZE } from '@/@types/activity/Activity'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type {
    ActivityAction,
    ActivityArea,
    ActivityDetails,
    ActivityEntry,
    ActivityPage,
    ActivityQuery,
} from '@/@types/activity/Activity'

/*
 * The client activity log (migration 20261211000300). Actions call recordActivity after a change has
 * been saved; a failure is logged and never undoes or blocks the change. Reads: the client page's Activity
 * tab (editors: everything) and an issue's activity panel (shared entries only, for the client too).
 * Callers have checked who may read the client.
 */

export interface ActivityInput {
    clientId: string
    area: ActivityArea
    action: ActivityAction
    subjectId?: string | null
    subjectLabel: string
    details?: ActivityDetails
    /** People a comment @mentioned */
    mentions?: string[]
    /** Shown to the client's viewers too (issue log entries) */
    sharedWithClient?: boolean
}

/** Records one change; never throws */
export async function recordActivity(actor: Pick<SessionUser, 'id'> | null, input: ActivityInput) {
    const { error } = await supabaseAdmin()
        .from('client_activity')
        .insert({
            client_id: input.clientId,
            actor_id: actor?.id ?? null,
            area: input.area,
            action: input.action,
            subject_id: input.subjectId ?? null,
            subject_label: input.subjectLabel.slice(0, 300),
            details: toJson(input.details ?? {}),
            mentions: [...new Set(input.mentions ?? [])].slice(0, 50),
            shared_with_client: input.sharedWithClient ?? false,
        })
    if (error) console.error('[activity] Failed to record', input.area, input.action, error)
}

const SELECT =
    'id, client_id, area, action, subject_id, subject_label, details, mentions, actor_id, created_at, actor:profiles(display_name)'

interface ActivityRow {
    id: string
    client_id: string
    area: ActivityArea
    action: string
    subject_id: string | null
    subject_label: string
    details: unknown
    mentions: string[]
    actor_id: string | null
    created_at: string
    actor: { display_name: string } | null
}

const mapEntry = (row: ActivityRow, me: string): ActivityEntry => ({
    id: row.id,
    clientId: row.client_id,
    area: row.area,
    action: row.action as ActivityAction,
    subjectId: row.subject_id,
    subjectLabel: row.subject_label,
    details: asObject(row.details) as ActivityDetails,
    actorId: row.actor_id,
    actorName: row.actor?.display_name ?? null,
    mentionsMe: row.mentions.includes(me),
    createdAt: new Date(row.created_at),
})

/** The client's activity, newest first, a page at a time (the client page's Activity tab: editors) */
export async function getClientActivity(
    user: SessionUser,
    clientId: string,
    query: ActivityQuery,
): Promise<ActivityPage> {
    let request = supabaseAdmin()
        .from('client_activity')
        .select(SELECT)
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(ACTIVITY_PAGE_SIZE + 1)
    if (query.areas.length) request = request.in('area', query.areas)
    if (query.mentioned) request = request.contains('mentions', [user.id])
    if (query.before) request = request.lt('created_at', query.before)
    const rows = unwrap(await request, 'load the activity').map((row) => mapEntry(row as ActivityRow, user.id))
    const entries = rows.slice(0, ACTIVITY_PAGE_SIZE)
    return {
        entries,
        nextBefore: rows.length > ACTIVITY_PAGE_SIZE ? entries.at(-1)!.createdAt.toISOString() : null,
    }
}

/** Everything recorded about one task, issue or event, newest first (shared entries only when `sharedOnly`) */
export async function getSubjectActivity(
    user: SessionUser,
    clientId: string,
    subjectId: string,
    sharedOnly: boolean,
): Promise<ActivityEntry[]> {
    let request = supabaseAdmin()
        .from('client_activity')
        .select(SELECT)
        .eq('client_id', clientId)
        .eq('subject_id', subjectId)
        .order('created_at', { ascending: false })
        .limit(200)
    if (sharedOnly) request = request.eq('shared_with_client', true)
    return unwrap(await request, 'load the activity').map((row) => mapEntry(row as ActivityRow, user.id))
}
