'use client'

import { toastError } from '@/components/ui/toast/toast'
import { FavoriteFilledIcon, FavoriteIcon } from '@/configs/icons.config'
import { apiSetAssetFavorite } from '@/services/library'
import { useAssetFavoritesStore } from '@/stores/LibraryStores'
import classNames from '@/utils/classNames'
import type { AssetSummary } from '@/@types/library/Asset'

interface FavoriteButtonProps {
    asset: Pick<AssetSummary, 'id' | 'title'>
    className?: string
}

/** Whether the signed-in person starred this asset (needs an AssetFavoritesSWRProvider above) */
export const useIsFavorite = (assetId: string) => useAssetFavoritesStore((s) => s.data?.includes(assetId) ?? false)

/**
 * The star on an asset tile or row: adds it to (or takes it out of) the signed-in person's favorites. The star
 * changes at once and goes back if the server says no. A starred asset always shows its star; an unstarred one
 * shows it on hover and focus (put `group/fav` on the hovered element).
 */
export default function FavoriteButton({ asset, className }: FavoriteButtonProps) {
    const favorite = useIsFavorite(asset.id)

    const toggle = async () => {
        const { data, setData, refresh } = useAssetFavoritesStore.getState()
        const before = data ?? []
        setData(favorite ? before.filter((id) => id !== asset.id) : [asset.id, ...before])
        try {
            await apiSetAssetFavorite(asset.id, !favorite)
        } catch (error) {
            toastError(
                favorite
                    ? `Couldn’t remove ${asset.title} from your favorites. Try again in a moment.`
                    : `Couldn’t add ${asset.title} to your favorites. Try again in a moment.`,
                error,
            )
            void refresh()
        }
    }

    const label = favorite ? `Remove ${asset.title} from favorites` : `Add ${asset.title} to favorites`
    return (
        <button
            type="button"
            onClick={() => void toggle()}
            aria-pressed={favorite}
            aria-label={label}
            title={favorite ? 'Remove from favorites' : 'Add to favorites'}
            className={classNames(
                'flex h-7 w-7 items-center justify-center rounded-lg text-lg transition duration-150 ease-out hover:bg-gray-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none dark:hover:bg-gray-700',
                favorite
                    ? 'text-warning'
                    : 'text-gray-400 opacity-0 group-focus-within/fav:opacity-100 group-hover/fav:opacity-100 hover:text-warning pointer-coarse:opacity-100',
                className,
            )}
        >
            {favorite ? <FavoriteFilledIcon aria-hidden /> : <FavoriteIcon aria-hidden />}
        </button>
    )
}
