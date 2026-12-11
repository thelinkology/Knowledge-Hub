import 'server-only'
import { after } from 'next/server'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrap } from '@/server/data/supabase/errors'
import { asObject, toJson } from '@/server/data/supabase/json'
import { ACTIVITY_PAGE_SIZE, MY_UPDATES_LIMIT } from '@/@types/activity/Activity'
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
 * been saved (all of a save's entries in one call); a failure is logged and never undoes or blocks the change.
 * Where the page doesn't read the log back straight away, recordActivityAfterResponse writes it once the
 * response has gone. Reads: the client page's Activity tab (editors: everything), an issue's activity panel
 * (shared entries only, for the client too), and Home's "Updates for you" (getMyUpdates: scoped here, in SQL).
 * The first two: callers have checked who may read the client.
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

const toRow = (entry: ActivityInput) => ({
    client_id: entry.clientId,
    area: entry.area,
    action: entry.action,
    subject_id: entry.subjectId ?? null,
    subject_label: entry.subjectLabel.slice(0, 300),
    details: toJson(entry.details ?? {}),
    mentions: [...new Set(entry.mentions ?? [])].slice(0, 50),
    shared_with_client: entry.sharedWithClient ?? false,
})

/**
 * Records one change, or all of a save's changes in one call (record_client_activity: in the order given, so the
 * log reads as before); never throws.
 */
export async function recordActivity(actor: Pick<SessionUser, 'id'> | null, input: ActivityInput | ActivityInput[]) {
    const inputs = Array.isArray(input) ? input : [input]
    if (!inputs.length) return
    try {
        const { error } =
            inputs.length === 1
                ? await supabaseAdmin()
                      .from('client_activity')
                      .insert({ ...toRow(inputs[0]), actor_id: actor?.id ?? null })
                : await supabaseAdmin().rpc('record_client_activity', {
                      // null, not undefined: an undefined argument is left out of the call and the function isn't found
                      p_actor_id: (actor?.id ?? null) as string,
                      p_entries: toJson(inputs.map(toRow)),
                  })
        if (error) console.error('[activity] Failed to record', activityNames(inputs), error)
    } catch (error) {
        console.error('[activity] Failed to record', activityNames(inputs), error)
    }
}

const activityNames = (inputs: ActivityInput[]) => inputs.map((entry) => `${entry.area}.${entry.action}`).join(', ')

/**
 * Records the change(s) once the response has gone (Next's `after`), for saves whose page doesn't read the activity
 * back straight away (tasks). `entries` may be a function, for work that is only needed for the log (finding who a
 * comment mentions); it runs after the response too, and a failure there is logged like any other.
 */
export function recordActivityAfterResponse(
    actor: Pick<SessionUser, 'id'> | null,
    entries: ActivityInput | ActivityInput[] | (() => Promise<ActivityInput | ActivityInput[]>),
) {
    after(async () => {
        try {
            await recordActivity(actor, typeof entries === 'function' ? await entries() : entries)
        } catch (error) {
            console.error('[activity] Failed to prepare', error)
        }
    })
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

/**
 * Home's "Updates for you": the latest entries that @mention the person or are about an issue they reported or
 * are assigned to, newest first, without their own actions (activity_for_person). The scope is the person's:
 * the team reads every client's entries; a client's viewer only the shared entries of their own clients.
 */
export async function getMyUpdates(user: SessionUser): Promise<ActivityEntry[]> {
    if (user.clientIds !== null && !user.clientIds.length) return []
    const rows = unwrap(
        await supabaseAdmin().rpc('activity_for_person', {
            p_user_id: user.id,
            // null, not undefined: null = every client (the team); an undefined argument is left out of the call
            p_client_ids: user.clientIds as string[],
            p_limit: MY_UPDATES_LIMIT,
        }),
        'load your updates',
    )
    return rows.map((row) => ({
        // actor_name is null for a former user (the left join found no profile)
        ...mapEntry(
            { ...row, actor: row.actor_name ? { display_name: row.actor_name } : null } as ActivityRow,
            user.id,
        ),
        clientName: row.client_name,
    }))
}
