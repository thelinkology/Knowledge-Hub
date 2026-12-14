import { z } from 'zod'

/*
 * "View as" (administrators only): browse the hub as a client account or an editor would see it, to check what
 * each client can see. The choice lives in an httpOnly cookie that the server honours only for administrators;
 * while it's on, the session is that role (and those clients), and nothing can be changed.
 */

export const VIEW_AS_COOKIE = 'athena-view-as'

/** Hours a "view as" lasts before it ends by itself */
export const VIEW_AS_HOURS = 8

/** The roles an administrator can view the hub as */
export const VIEW_AS_ROLES = ['viewer', 'editor'] as const
export type ViewAsRole = (typeof VIEW_AS_ROLES)[number]

/** PUT /api/me/view-as (and the cookie's content) */
export const ViewAsSchema = z
    .object({
        role: z.enum(VIEW_AS_ROLES),
        /** A client account's clients; left empty for an editor (who reads every client) */
        clientIds: z.array(z.string().uuid()).max(20, 'Pick 20 clients at most').default([]),
    })
    .refine((input) => input.role !== 'viewer' || input.clientIds.length > 0, {
        message: 'Pick the client (or clients) to view as',
        path: ['clientIds'],
    })
export type ViewAsInput = z.infer<typeof ViewAsSchema>

/** What the session says while an administrator views as someone else (the banner shows it) */
export interface ViewingAs {
    role: ViewAsRole
    clientIds: string[]
    clientNames: string[]
}
