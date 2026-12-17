import { z } from 'zod'
import { DisplayNameSchema, EmailSchema, NewPasswordSchema } from '@/@types/auth/AuthSchema'
import { ROLES, type Role } from '@/@types/auth/Roles'

export interface UserAccount {
    id: string
    email: string
    displayName: string
    role: Role
    /** The clients they're assigned to: a viewer reads shared knowledge plus these clients' knowledge */
    clients: { id: string; name: string }[]
    createdAt: Date
    /** null = never signed in */
    lastSignInAt: Date | null
    status: AccountStatus
    /** Signs in with a code from an authenticator app as well as their password */
    twoFactorEnabled: boolean
    /** An administrator requires two-factor sign-in of this account (TWO_FACTOR_ENABLED may require it of all) */
    twoFactorRequired: boolean
}

/** active: has signed in at least once · invited: the account exists but its owner never signed in */
export const ACCOUNT_STATUSES = ['active', 'invited'] as const
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export const accountStatusLabel: Record<AccountStatus, string> = {
    active: 'Active',
    invited: 'Not signed in yet',
}

export const accountStatusTagClass: Record<AccountStatus, string> = {
    active: 'bg-success-subtle text-success border-transparent',
    invited: 'bg-gold-subtle text-gold border-transparent',
}

/** GET /api/admin/users/roles: the role cards (how many people, and a few of them) */
export interface RoleSummary {
    role: Role
    count: number
    people: { id: string; name: string }[]
}

/** The clients a viewer is assigned to (several allowed; none = shared knowledge only) */
const ClientIdsSchema = z.array(z.string().uuid()).max(200, 'Pick at most 200 clients')

/** Someone who can be an owner (editors and admins) */
export interface PersonOption {
    id: string
    name: string
}

export const UsersQuerySchema = z.object({
    q: z.string().trim().max(100).optional(),
    role: z.enum(ROLES).optional(),
    status: z.enum(ACCOUNT_STATUSES).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
})
export type UsersQuery = z.infer<typeof UsersQuerySchema>

export const SetRoleSchema = z.object({ role: z.enum(ROLES) })
export type SetRoleInput = z.infer<typeof SetRoleSchema>

/** PUT /api/admin/users/[userId]/two-factor — require (or stop requiring) two-factor sign-in of the account */
export const SetTwoFactorRequiredSchema = z.object({ required: z.boolean() })
export type SetTwoFactorRequiredInput = z.infer<typeof SetTwoFactorRequiredSchema>

/** PUT /api/admin/users/[userId]/clients — replaces the person's clients */
export const SetUserClientsSchema = z.object({ clientIds: ClientIdsSchema })
export type SetUserClientsInput = z.infer<typeof SetUserClientsSchema>

/** How a new account gets in: an emailed invitation, or a password the administrator sets and shares */
export const ACCESS_METHODS = ['email', 'password'] as const
export type AccessMethod = (typeof ACCESS_METHODS)[number]

/** POST /api/admin/users: accounts are only ever created by administrators */
export const InviteUserSchema = z
    .object({
        email: EmailSchema,
        displayName: DisplayNameSchema,
        role: z.enum(ROLES).default('viewer'),
        method: z.enum(ACCESS_METHODS).default('email'),
        password: z.string().max(72).default(''),
        clientIds: ClientIdsSchema.default([]),
    })
    .superRefine((input, ctx) => {
        if (input.method !== 'password') return
        const check = NewPasswordSchema.safeParse(input.password)
        if (!check.success) ctx.addIssue({ code: 'custom', path: ['password'], message: check.error.issues[0].message })
    })
export type InviteUserInput = z.infer<typeof InviteUserSchema>

/** PATCH /api/me/profile */
export const UpdateProfileSchema = z.object({ displayName: DisplayNameSchema })
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>

/** My profile's tabs (the popout from the user menu, and /profile?tab=): Claude Code keys are for editors */
export const PROFILE_TABS = ['profile', 'security', 'keys'] as const
export type ProfileTab = (typeof PROFILE_TABS)[number]

export interface MyProfile {
    displayName: string
    email: string
    role: Role
    /** Two-factor sign-in is required of you (for everyone, or your account by an administrator): it can't be turned off */
    twoFactorRequired: boolean
    /** Two-factor sign-in is on (an authenticator app) */
    twoFactorEnabled: boolean
}
