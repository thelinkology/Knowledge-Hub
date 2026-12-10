/*
 * Folders made of paths ("Power BI/Templates", "docs/call-notes"): a folder exists while something is in it.
 * Used by the library (assets.folder) and by a client's builds & files (the folder part of a file's path).
 */

/** Library folders: up to this many levels */
export const MAX_FOLDER_DEPTH = 4
export const MAX_FOLDER_LENGTH = 200
const MAX_SEGMENT_LENGTH = 60
const CONTROL_CHARACTERS = /\p{Cc}/u

export type FolderCheck = { ok: true; folder: string } | { ok: false; reason: string }

/**
 * A library folder as typed: "  Power BI / Templates " → "Power BI/Templates". '' is the top level. Segments
 * are trimmed and their spaces collapsed; empty segments are dropped.
 */
export function normalizeFolder(raw: string): FolderCheck {
    const segments = raw
        .replace(/\\/g, '/')
        .split('/')
        .map((segment) => segment.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
    const folder = segments.join('/')
    if (segments.length > MAX_FOLDER_DEPTH) {
        return { ok: false, reason: `Folders can be ${MAX_FOLDER_DEPTH} levels deep at most.` }
    }
    if (segments.some((segment) => segment.length > MAX_SEGMENT_LENGTH)) {
        return { ok: false, reason: `Keep each folder name under ${MAX_SEGMENT_LENGTH} characters.` }
    }
    if (CONTROL_CHARACTERS.test(folder)) return { ok: false, reason: 'Folder names can’t hold control characters.' }
    if (folder.length > MAX_FOLDER_LENGTH) return { ok: false, reason: 'That folder path is too long.' }
    return { ok: true, folder }
}

/** "docs/notes/call.md" → "docs/notes"; a top-level path → '' */
export const parentFolderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')

/** The last part of a folder: "Power BI/Templates" → "Templates" */
export const folderName = (folder: string) => folder.slice(folder.lastIndexOf('/') + 1)

/** Each step down to a folder, for a breadcrumb: "a/b/c" → ["a", "a/b", "a/b/c"] */
export const folderTrail = (folder: string) =>
    folder ? folder.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/')) : []

/** Whether `folder` is `parent` or inside it */
export const isInFolder = (folder: string, parent: string) =>
    !parent || folder === parent || folder.startsWith(`${parent}/`)

export interface SubFolder {
    /** The full path, e.g. "Power BI/Templates" */
    path: string
    name: string
    /** Items in it and in its subfolders */
    count: number
}

/** The folders directly inside `parent` (by name), with how many items each holds in all */
export function subFolders(itemFolders: readonly string[], parent: string): SubFolder[] {
    const found = new Map<string, SubFolder>()
    for (const folder of itemFolders) {
        if (!folder || folder === parent || !isInFolder(folder, parent)) continue
        const rest = parent ? folder.slice(parent.length + 1) : folder
        const name = rest.split('/')[0]
        const path = parent ? `${parent}/${name}` : name
        const entry = found.get(path) ?? { path, name, count: 0 }
        entry.count += 1
        found.set(path, entry)
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

/** Every folder in use and each of its parents, sorted ("a", "a/b", "c") */
export function allFolders(itemFolders: readonly string[]): string[] {
    const every = new Set<string>()
    for (const folder of itemFolders) for (const step of folderTrail(folder)) every.add(step)
    return [...every].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

/** Where an imported knowledge-base file is filed in the library: its folder, at most MAX_FOLDER_DEPTH deep */
export const importedFolderOf = (path: string) =>
    parentFolderOf(path).split('/').filter(Boolean).slice(0, MAX_FOLDER_DEPTH).join('/')
