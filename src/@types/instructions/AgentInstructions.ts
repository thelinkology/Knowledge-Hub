import { z } from 'zod'

/*
 * Agent instructions (Copilot Studio / Claude) in two layers per product: the general instructions (owned by
 * administrators) and each client's additional instructions. An agent gets the general layer first, then
 * the client's. Every save is a numbered version; restoring saves an old version again as a new one.
 */

export const MAX_INSTRUCTIONS_LENGTH = 200_000

/** One layer. `id` null and version 0 = nothing saved yet. */
export interface AgentInstructions {
    id: string | null
    productId: string
    /** null = the general instructions */
    clientId: string | null
    body: string
    version: number
    updatedAt: Date | null
    updatedByName: string | null
}

/** GET /api/instructions: the general layer, and the client's when a client was asked for */
export interface AgentInstructionsLayers {
    general: AgentInstructions
    client: AgentInstructions | null
}

export interface AgentInstructionsRevision {
    id: string
    version: number
    body: string
    note: string
    savedByName: string | null
    createdAt: Date
}

/** GET /api/instructions?productId=&clientId= */
export const InstructionsQuerySchema = z.object({
    productId: z.string().uuid('Pick a product.'),
    clientId: z.string().uuid().optional(),
})
export type InstructionsQuery = z.infer<typeof InstructionsQuerySchema>

/** PUT /api/instructions */
export const SaveInstructionsSchema = z.object({
    productId: z.string().uuid('Pick a product.'),
    /** null = the general instructions (administrators only) */
    clientId: z.string().uuid().nullable(),
    body: z.string().max(MAX_INSTRUCTIONS_LENGTH, 'The instructions are too long (200,000 characters at most).'),
    /** What changed and why ("C2: approval levels"), shown in the version history */
    note: z.string().trim().max(300).default(''),
    /** The version the editor started from (0 = not saved yet); a newer one on the server is a conflict */
    expectedVersion: z.number().int().min(0).nullable(),
})
export type SaveInstructionsInput = z.infer<typeof SaveInstructionsSchema>
