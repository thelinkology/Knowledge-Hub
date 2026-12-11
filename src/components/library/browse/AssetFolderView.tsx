'use client'

import { useId, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import Dropdown from '@/components/ui/Dropdown'
import Input from '@/components/ui/Input'
import { FormItem } from '@/components/ui/Form'
import { toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import MoveToFolderDialog from '@/components/shared/MoveToFolderDialog'
import FolderTile from '@/components/shared/FolderTile'
import Breadcrumbs from '@/components/ui/Breadcrumbs'
import AssetCard from '@/components/library/AssetCard'
import { ProductTag, PublishStatusTag } from '@/components/shared/KnowledgeTags'
import navigationIcon, {
    AddIcon,
    ExpandIcon,
    FolderIcon,
    MoreIcon,
    MoveRightIcon,
    PreviewIcon,
} from '@/configs/icons.config'
import { getAssetPath } from '@/configs/app.config'
import { formatDate } from '@/utils/dates'
import { assetKindIcon, assetKindLabel } from '@/@types/library/Asset'
import { apiMoveAsset } from '@/services/library'
import { allFolders, folderName, folderTrail, normalizeFolder, subFolders } from '@/utils/folders'
import classNames from '@/utils/classNames'
import type { AssetSummary } from '@/@types/library/Asset'
import type { Product } from '@/@types/products/Product'

interface AssetFolderViewProps {
    assets: AssetSummary[]
    products: Product[] | undefined
    showScope?: boolean
    canManage: boolean
    /** The top level's name in the breadcrumb: "Library", "Contoso" */
    rootLabel: string
    /** Shown when the top level holds nothing at all */
    empty: ReactNode
    /** After an asset moved */
    onMoved: () => void
    /** The folder being browsed changed (so "New asset" can make it there) */
    folder: string
    onFolderChange: (folder: string) => void
    /** Cards (default) or one quiet list: folders first, then assets */
    view?: 'grid' | 'list'
}

/**
 * Library assets by folder: a breadcrumb, the folders inside the current one (with how many assets each
 * holds), then the assets filed here. Editors make folders and move assets between them.
 */
export default function AssetFolderView({
    assets,
    products,
    showScope = true,
    canManage,
    rootLabel,
    empty,
    onMoved,
    folder,
    onFolderChange,
    view = 'grid',
}: AssetFolderViewProps) {
    const id = useId()
    // Folders made here and still empty: they exist only until something is moved in (or the page reloads)
    const [madeFolders, setMadeFolders] = useState<string[]>([])
    const [naming, setNaming] = useState(false)
    const [newName, setNewName] = useState('')
    const [moving, setMoving] = useState<AssetSummary | null>(null)

    const folders = [...assets.map((a) => a.folder), ...madeFolders]
    const inside = subFolders(folders, folder).map((sub) => ({
        ...sub,
        // A made folder counted itself; it holds nothing yet
        count: sub.count - madeFolders.filter((made) => made === sub.path || made.startsWith(`${sub.path}/`)).length,
    }))
    const here = assets.filter((a) => a.folder === folder)
    // At the top level the folders lead; assets filed nowhere wait behind one line until asked for
    const [looseOpen, setLooseOpen] = useState(false)
    const collapsible = folder === '' && inside.length > 0 && here.length > 0
    const shown = collapsible && !looseOpen ? [] : here
    const looseToggle = collapsible && (
        <button
            type="button"
            onClick={() => setLooseOpen(!looseOpen)}
            aria-expanded={looseOpen}
            className="flex w-full items-center gap-2 rounded-xl px-1 py-2 text-left text-sm font-semibold text-gray-600 transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-primary dark:text-gray-300"
        >
            <ExpandIcon aria-hidden className={classNames('transition-transform', !looseOpen && '-rotate-90')} />
            {here.length} {here.length === 1 ? 'asset' : 'assets'} not in a folder
        </button>
    )
    const newFolder = normalizeFolder(`${folder ? `${folder}/` : ''}${newName}`)

    const makeFolder = () => {
        if (!newFolder.ok || !newName.trim()) return
        setMadeFolders((current) => [...new Set([...current, newFolder.folder])])
        setNaming(false)
        setNewName('')
        onFolderChange(newFolder.folder)
    }

    const move = async (asset: AssetSummary, target: string) => {
        await apiMoveAsset(asset.id, { folder: target })
        setMadeFolders((current) => current.filter((made) => !(target === made || target.startsWith(`${made}/`))))
        toastSuccess(`${asset.title} moved to ${target || rootLabel}.`)
        onMoved()
    }

    if (!assets.length && !madeFolders.length) return <>{empty}</>

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Breadcrumbs
                    className="text-sm font-semibold"
                    items={[
                        { label: rootLabel, onSelect: () => onFolderChange('') },
                        ...folderTrail(folder).map((path) => ({
                            label: folderName(path),
                            onSelect: () => onFolderChange(path),
                        })),
                    ]}
                />
                {canManage && (
                    <Button size="sm" variant="plain" icon={<AddIcon />} onClick={() => setNaming(true)}>
                        New folder
                    </Button>
                )}
            </div>

            {view === 'list' ? (
                (inside.length > 0 || here.length > 0) && (
                    <ul
                        className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-800"
                        aria-label={`In ${folder || rootLabel}`}
                    >
                        {inside.map((sub) => (
                            <li key={sub.path}>
                                <button
                                    type="button"
                                    onClick={() => onFolderChange(sub.path)}
                                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:hover:bg-gray-700/40 dark:focus-visible:bg-gray-700/40"
                                >
                                    <FolderIcon aria-hidden className="shrink-0 text-2xl text-folder" />
                                    <span className="min-w-0 flex-1 truncate font-semibold text-gray-900 dark:text-gray-100">
                                        {sub.name}
                                    </span>
                                    <span className="text-xs text-gray-500 tabular-nums dark:text-gray-400">
                                        {folderCount(sub.count)}
                                    </span>
                                </button>
                            </li>
                        ))}
                        {looseToggle && <li className="px-3">{looseToggle}</li>}
                        {shown.map((asset) => (
                            <AssetRow
                                key={asset.id}
                                asset={asset}
                                products={products}
                                onMove={canManage ? () => setMoving(asset) : undefined}
                            />
                        ))}
                    </ul>
                )
            ) : (
                <>
                    {inside.length > 0 && (
                        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Folders here">
                            {inside.map((sub) => (
                                <li key={sub.path}>
                                    <FolderTile
                                        name={sub.name}
                                        meta={folderCount(sub.count)}
                                        onOpen={() => onFolderChange(sub.path)}
                                    />
                                </li>
                            ))}
                        </ul>
                    )}
                    {looseToggle}
                    {shown.length > 0 && (
                        <ul
                            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
                            aria-label={`Assets in ${folder || rootLabel}`}
                        >
                            {shown.map((asset) => (
                                <li key={asset.id}>
                                    <AssetCard
                                        asset={asset}
                                        products={products}
                                        showScope={showScope}
                                        action={
                                            canManage && (
                                                <AssetActionsMenu asset={asset} onMove={() => setMoving(asset)} />
                                            )
                                        }
                                    />
                                </li>
                            ))}
                        </ul>
                    )}
                </>
            )}

            {here.length === 0 && inside.length === 0 && (
                <p
                    className={classNames(
                        'rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400',
                    )}
                >
                    {canManage
                        ? 'This folder is empty. Move assets here from their “…” menu, or create a new asset while you’re in it.'
                        : 'This folder is empty.'}
                </p>
            )}

            {moving && (
                <MoveToFolderDialog
                    itemName={moving.title}
                    currentFolder={moving.folder}
                    folders={allFolders(folders)}
                    rootLabel={`${rootLabel} (no folder)`}
                    onMove={(target) => move(moving, target)}
                    onClose={() => setMoving(null)}
                />
            )}
            <ConfirmDialog
                isOpen={naming}
                onClose={() => setNaming(false)}
                type="info"
                title={folder ? `New folder in ${folderName(folder)}` : 'New folder'}
                confirmText="Create folder"
                onConfirm={makeFolder}
                confirmButtonProps={{ disabled: !newName.trim() || !newFolder.ok }}
            >
                <FormItem
                    label="Folder name"
                    htmlFor={`${id}-name`}
                    invalid={!newFolder.ok}
                    errorMessage={newFolder.ok ? undefined : newFolder.reason}
                    className="mb-2"
                >
                    <Input
                        id={`${id}-name`}
                        autoFocus
                        maxLength={60}
                        value={newName}
                        placeholder="e.g. Power BI templates"
                        onChange={(e) => setNewName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault()
                                makeFolder()
                            }
                        }}
                    />
                </FormItem>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                    A folder is kept once something is in it: move assets in, or create a new asset while you’re in it.
                </p>
            </ConfirmDialog>
        </div>
    )
}

const folderCount = (count: number) => (count === 0 ? 'Empty' : `${count} ${count === 1 ? 'asset' : 'assets'}`)

/** An asset's "…" menu for editors: open it, or move it to another folder */
function AssetActionsMenu({ asset, onMove }: { asset: AssetSummary; onMove: () => void }) {
    const router = useRouter()
    const item = (icon: ReactNode, label: string) => (
        <span className="flex items-center gap-2">
            <span aria-hidden className="text-lg">
                {icon}
            </span>
            {label}
        </span>
    )
    return (
        <Dropdown
            placement="bottom-end"
            renderTitle={
                <Button
                    size="xs"
                    variant="plain"
                    icon={<MoreIcon />}
                    aria-label={`Actions for ${asset.title}`}
                    title="Actions"
                />
            }
        >
            <Dropdown.Item eventKey="open" onClick={() => router.push(getAssetPath(asset.id))}>
                {item(<PreviewIcon />, 'Open')}
            </Dropdown.Item>
            <Dropdown.Item eventKey="move" onClick={onMove}>
                {item(<MoveRightIcon />, 'Move to folder')}
            </Dropdown.Item>
        </Dropdown>
    )
}

/** An asset as one row of the list view (a folder's list, or flat search results with `showFolder`) */
export function AssetRow({
    asset,
    products,
    showFolder = false,
    onMove,
}: {
    asset: AssetSummary
    products: Product[] | undefined
    showFolder?: boolean
    /** Editors: offers the "…" menu */
    onMove?: () => void
}) {
    return (
        <li className="group/row relative flex items-center gap-3 px-4 py-3 transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/40">
            <span
                aria-hidden
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-base text-primary"
            >
                {navigationIcon[assetKindIcon[asset.kind]]}
            </span>
            <span className="min-w-0 flex-1">
                <Link
                    href={getAssetPath(asset.id)}
                    className="block truncate font-semibold text-gray-900 group-hover/row:text-primary after:absolute after:inset-0 focus-visible:underline focus-visible:outline-none dark:text-gray-100"
                >
                    {asset.title}
                </Link>
                <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                    {[assetKindLabel[asset.kind], showFolder ? asset.folder : '', asset.summary]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
            </span>
            {asset.status !== 'published' && <PublishStatusTag status={asset.status} />}
            <span className="hidden sm:block">
                <ProductTag productId={asset.productId} products={products} />
            </span>
            <span className="hidden w-24 shrink-0 text-right text-xs text-gray-500 tabular-nums md:block dark:text-gray-400">
                {formatDate(asset.updatedAt)}
            </span>
            {onMove && (
                <span className="relative w-7 shrink-0">
                    <AssetActionsMenu asset={asset} onMove={onMove} />
                </span>
            )}
        </li>
    )
}
