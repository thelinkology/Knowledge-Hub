import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { recordAudit } from '@/server/actions/audit'
import { recordActivity, type ActivityInput } from '@/server/actions/activity'
import { findClient } from '@/server/actions/clients'
import { NotFoundError } from '@/@types/errors'
import { allInOrder } from '@/utils/promises'
import { hoursLabel } from '@/utils/timeTracking'
import type { SessionUser } from '@/@types/auth/SessionUser'
import type { ClientHours, ClientHoursDetail, HourBucket, SaveHourBucketInput } from '@/@types/time/TimeEntry'

/*
 * Clients' hours buckets: the hours bought (one or more lines per client) against the scoped hours logged, all time.
 * Reads need `clients.read`, changes `clients.manage` (checked by the callers); changes are audited and go in the
 * client's activity log.
 */

const BUCKET_SELECT = 'id, name, minutes, starts_on, note, creator:profiles(display_name)'

interface BucketRow {
    id: string
    name: string
    minutes: number
    starts_on: string
    note: string
    creator: { display_name: string } | null
}

const mapBucket = (row: BucketRow): HourBucket => ({
    id: row.id,
    name: row.name,
    minutes: row.minutes,
    startsOn: row.starts_on,
    note: row.note,
    createdByName: row.creator?.display_name ?? null,
})

/** One client, or every client with a bucket or any hours, by name */
export async function getClientHours(clientId?: string): Promise<ClientHours[]> {
    return unwrap(
        await supabaseAdmin().rpc('client_hours', clientId ? { p_client_id: clientId } : {}),
        'load the hours buckets',
    ).map((row) => ({
        clientId: row.client_id,
        clientName: row.client_name,
        bucketMinutes: row.bucket_minutes,
        scopedMinutes: row.scoped_minutes,
        otherMinutes: row.other_minutes,
    }))
}

const clientNotFound = () => new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND')

/** The client's bucket, its lines (the latest first) and what is used */
export async function getClientHoursDetail(clientId: string): Promise<ClientHoursDetail> {
    const [[hours], buckets] = await allInOrder([
        getClientHours(clientId),
        supabaseAdmin()
            .from('client_hour_buckets')
            .select(BUCKET_SELECT)
            .eq('client_id', clientId)
            .order('starts_on', { ascending: false })
            .order('created_at', { ascending: false }),
    ])
    if (!hours) throw clientNotFound()
    return {
        hours,
        buckets: unwrap(buckets, 'load the hours buckets').map((row) => mapBucket(row as unknown as BucketRow)),
    }
}

async function loadBucket(clientId: string, bucketId: string): Promise<HourBucket> {
    const row = unwrapMaybe(
        await supabaseAdmin()
            .from('client_hour_buckets')
            .select(BUCKET_SELECT)
            .eq('id', bucketId)
            .eq('client_id', clientId)
            .maybeSingle(),
        'load the hours',
    )
    if (!row) throw new NotFoundError('Those hours don’t exist any more. Reload the page.', 'BUCKET_NOT_FOUND')
    return mapBucket(row as unknown as BucketRow)
}

/** The audit line and the activity entry (neither throws) */
async function recordBucketChange(
    user: SessionUser,
    clientId: string,
    action: Extract<ActivityInput['action'], 'added' | 'changed' | 'deleted'>,
    bucket: Pick<HourBucket, 'id' | 'name' | 'minutes'>,
    before?: HourBucket,
) {
    await Promise.all([
        recordAudit(user, `hour_bucket.${action}`, 'client', clientId, {
            name: bucket.name,
            hours: hoursLabel(bucket.minutes),
            ...(before && { before: `${before.name}, ${hoursLabel(before.minutes)}` }),
        }),
        recordActivity(user, {
            clientId,
            area: 'hours',
            action,
            subjectId: bucket.id,
            subjectLabel: bucket.name,
            details: { title: hoursLabel(bucket.minutes) },
        }),
    ])
}

const toRow = (input: SaveHourBucketInput) => ({
    name: input.name,
    minutes: input.minutes,
    starts_on: input.startsOn,
    note: input.note,
})

/** Adds hours to the client's bucket (bucketId null) or changes a line of it; returns the bucket as it now stands */
export async function saveHourBucket(
    user: SessionUser,
    clientId: string,
    bucketId: string | null,
    input: SaveHourBucketInput,
): Promise<ClientHoursDetail> {
    const db = supabaseAdmin()
    if (bucketId) {
        const before = await loadBucket(clientId, bucketId)
        check(await db.from('client_hour_buckets').update(toRow(input)).eq('id', bucketId), 'save the hours')
        await recordBucketChange(user, clientId, 'changed', { id: bucketId, ...input }, before)
    } else {
        if (!(await findClient(clientId))) throw clientNotFound()
        const { id } = unwrap(
            await db
                .from('client_hour_buckets')
                .insert({ ...toRow(input), client_id: clientId, created_by: user.id })
                .select('id')
                .single(),
            'add the hours',
        )
        await recordBucketChange(user, clientId, 'added', { id, ...input })
    }
    return getClientHoursDetail(clientId)
}

/** Removes a line from the bucket; the hours logged stay */
export async function deleteHourBucket(
    user: SessionUser,
    clientId: string,
    bucketId: string,
): Promise<ClientHoursDetail> {
    const bucket = await loadBucket(clientId, bucketId)
    check(await supabaseAdmin().from('client_hour_buckets').delete().eq('id', bucketId), 'remove the hours')
    await recordBucketChange(user, clientId, 'deleted', bucket)
    return getClientHoursDetail(clientId)
}
