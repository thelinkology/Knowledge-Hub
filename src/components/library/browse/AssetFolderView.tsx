'use client'

import { useId, useState, type ReactNode } from 'react'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { FormItem } from '@/components/ui/Form'
import { toastSuccess } from '@/components/ui/toast/toast'
import ConfirmDialog from '@/components/shared/ConfirmDialog'
import MoveToFolderDialog from '@/components/shared/MoveToFolderDialog'
import FolderTile from '@/components/shared/FolderTile'
import Breadcrumbs from '@/components/ui/Breadcrumbs'
import AssetCard from '@/components/library/AssetCard'
import { AddIcon, MoveRightIcon } from '@/configs/icons.config'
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
                    className="text-base font-semibold"
                    items={[
                        { label: rootLabel, onSelect: () => onFolderChange('') },
                        ...folderTrail(folder).map((path) => ({
                            label: folderName(path),
                            onSelect: () => onFolderChange(path),
                        })),
                    ]}
                />
                {canManage && (
                    <Button size="sm" icon={<AddIcon />} onClick={() => setNaming(true)}>
                        New folder
                    </Button>
                )}
            </div>

            {inside.length > 0 && (
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Folders here">
                    {inside.map((sub) => (
                        <li key={sub.path}>
                            <FolderTile
                                name={sub.name}
                                meta={
                                    sub.count === 0 ? 'Empty' : `${sub.count} ${sub.count === 1 ? 'asset' : 'assets'}`
                                }
                                onOpen={() => onFolderChange(sub.path)}
                            />
                        </li>
                    ))}
                </ul>
            )}

            {here.length > 0 ? (
                <ul
                    className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
                    aria-label={`Assets in ${folder || rootLabel}`}
                >
                    {here.map((asset) => (
                        <li key={asset.id}>
                            <AssetCard
                                asset={asset}
                                products={products}
                                showScope={showScope}
                                action={
                                    canManage && (
                                        <Button
                                            size="xs"
                                            variant="plain"
                                            icon={<MoveRightIcon />}
                                            title="Move to folder"
                                            aria-label={`Move ${asset.title} to a folder`}
                                            onClick={() => setMoving(asset)}
                                        />
                                    )
                                }
                            />
                        </li>
                    ))}
                </ul>
            ) : (
                <p
                    className={classNames(
                        'rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400',
                    )}
                >
                    {inside.length
                        ? 'No assets directly in this folder: open a folder above.'
                        : canManage
                          ? 'This folder is empty. Move assets here with their Move button, or create a new asset while you’re in it.'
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
