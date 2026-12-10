import { z } from 'zod'
import { BUILD_TAG_PATTERN, MAX_CLIENT_FILE_BYTES } from '@/utils/clientFiles'

/*
 * A client's folder in the hub: numbered builds (v01, v02 …, each with scripts/, pbip/, docs/, tests/ and
 * BUILD_MANIFEST.md) and project-level files (docs/, and sync/ for sync material). Every file keeps all its
 * versions; any of them can be made current again. A delivered build is frozen.
 */

export const BUILD_STATUSES = ['in_progress', 'delivered', 'superseded'] as const
export type BuildStatus = (typeof BUILD_STATUSES)[number]

export const buildStatusLabel: Record<BuildStatus, string> = {
    in_progress: 'In progress',
    delivered: 'Delivered',
    superseded: 'Superseded',
}

export const buildStatusTagClass: Record<BuildStatus, string> = {
    in_progress: 'bg-info-subtle text-info border-transparent',
    delivered: 'bg-success-subtle text-success border-transparent',
    superseded: 'bg-gray-100 text-gray-500 border-transparent dark:bg-gray-700 dark:text-gray-300',
}

export interface ClientBuild {
    id: string
    tag: string
    productId: string | null
    summary: string
    status: BuildStatus
    createdByName: string | null
    createdAt: Date
    updatedAt: Date
}

export type ContentKind = 'text' | 'zip' | 'binary'

export interface ClientFile {
    id: string
    /** null = a project-level file */
    buildId: string | null
    path: string
    /** Sync material (project-level sync/ folder) */
    isSync: boolean
    currentVersion: number
    sizeBytes: number
    sha256: string
    contentKind: ContentKind
    /** What the uploader of the current version was told (e.g. HAR handling) */
    warnings: string[]
    updatedAt: Date
    updatedByName: string | null
    /** Deleted files keep their versions and can be brought back */
    deletedAt: Date | null
}

export interface ClientFileVersion {
    id: string
    version: number
    sizeBytes: number
    sha256: string
    contentKind: ContentKind
    note: string
    warnings: string[]
    /** The version this one restored, or null for an upload */
    restoredFrom: number | null
    uploadedByName: string | null
    createdAt: Date
}

/** POST /api/clients/[clientId]/files/[fileId]/move: the folder in the same build or project ('' = top level) */
export const MoveClientFileSchema = z.object({
    folder: z.string().max(300),
})
export type MoveClientFileInput = z.infer<typeof MoveClientFileSchema>

/** GET /api/clients/[clientId]/files/[fileId]/preview: the current version's text, for the preview dialog */
export interface ClientFilePreview {
    path: string
    version: number
    kind: 'markdown' | 'html' | 'text'
    text: string
}

/** GET /api/clients/[clientId]/files */
export interface ClientWorkspaceFiles {
    builds: ClientBuild[]
    files: ClientFile[]
}

/** POST /api/clients/[clientId]/builds */
export const CreateBuildSchema = z.object({
    /** Empty = the next number (v01, v02 …) */
    tag: z
        .string()
        .trim()
        .refine((tag) => !tag || BUILD_TAG_PATTERN.test(tag), 'Build tags are v01, v02 … (v and 2 or 3 digits).')
        .default(''),
    productId: z.string().uuid().nullable(),
    summary: z.string().trim().max(500).default(''),
})
export type CreateBuildInput = z.infer<typeof CreateBuildSchema>

/** PUT /api/clients/[clientId]/builds/[buildId] */
export const UpdateBuildSchema = z.object({
    summary: z.string().trim().max(500),
    status: z.enum(BUILD_STATUSES),
})
export type UpdateBuildInput = z.infer<typeof UpdateBuildSchema>

/** POST /api/clients/[clientId]/files/prepare */
export const PrepareClientFileSchema = z.object({
    /** null = project level */
    buildId: z.string().uuid().nullable(),
    path: z.string().trim().min(1, 'Give the file a name.').max(300),
    sizeBytes: z
        .number()
        .int()
        .positive('That file is empty.')
        .max(MAX_CLIENT_FILE_BYTES, 'That file is too big. The limit is 50 MB.'),
})
export type PrepareClientFileInput = z.infer<typeof PrepareClientFileSchema>

export interface PreparedClientFile {
    path: string
    storagePath: string
    uploadUrl: string
}

/** POST /api/clients/[clientId]/files (after the bytes were uploaded to the prepared URL) */
export const ConfirmClientFileSchema = z.object({
    buildId: z.string().uuid().nullable(),
    path: z.string().trim().min(1).max(300),
    storagePath: z.string().min(1).max(500),
    note: z.string().trim().max(300).default(''),
})
export type ConfirmClientFileInput = z.infer<typeof ConfirmClientFileSchema>

export interface UploadedClientFile {
    file: ClientFile
    /** Things to tell the uploader (the file was kept) */
    warnings: string[]
}
