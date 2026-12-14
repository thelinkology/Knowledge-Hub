import 'server-only'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { check, unwrap, unwrapMaybe } from '@/server/data/supabase/errors'
import { hasPermission } from '@/@types/auth/Roles'
import { NotFoundError } from '@/@types/errors'
import type { SessionUser } from '@/@types/auth/SessionUser'

/*
 * Library favorites (migration 20261214000100): the assets a person has starred. Personal, so every read and
 * write is scoped to the signed-in person; starring needs only `library.read` (the routes check it).
 */

/** The ids of the person's starred assets, last starred first */
export async function getFavoriteAssetIds(user: SessionUser): Promise<string[]> {
    const rows = unwrap(
        await supabaseAdmin()
            .from('library_favorites')
            .select('asset_id')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false }),
        'load your favorites',
    )
    return rows.map((r) => r.asset_id)
}

/** Stars or unstars an asset the person can see (others get 404, as for the asset itself); returns the new list */
export async function setAssetFavorite(user: SessionUser, assetId: string, favorite: boolean): Promise<string[]> {
    if (favorite) {
        const asset = unwrapMaybe(
            await supabaseAdmin().from('library_assets').select('status').eq('id', assetId).maybeSingle(),
            'find the asset',
        )
        if (!asset || (!hasPermission(user.role, 'knowledge.manage') && asset.status !== 'published')) {
            throw new NotFoundError('That asset doesn’t exist (or isn’t published yet).', 'ASSET_NOT_FOUND')
        }
        check(
            await supabaseAdmin()
                .from('library_favorites')
                .upsert(
                    { user_id: user.id, asset_id: assetId },
                    { onConflict: 'user_id,asset_id', ignoreDuplicates: true },
                ),
            'add it to your favorites',
        )
    } else {
        check(
            await supabaseAdmin().from('library_favorites').delete().eq('user_id', user.id).eq('asset_id', assetId),
            'remove it from your favorites',
        )
    }
    return getFavoriteAssetIds(user)
}
