import { z } from 'zod'
import type { Role } from '@/@types/auth/Roles'

export interface AuditEvent {
    id: string
    action: string
    entityType: string
    entityId: string | null
    details: Record<string, unknown>
    actorName: string | null
    actorRole: Role | null
    createdAt: Date
}

export const AuditQuerySchema = z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    entityType: z.string().max(40).optional(),
})
export type AuditQuery = z.infer<typeof AuditQuerySchema>

/** Human wording for audit actions */
export const auditActionLabel: Record<string, string> = {
    'user.role_changed': 'Changed a role',
    'user.invited': 'Invited someone',
    'user.created': 'Created an account',
    'user.sign_in_link_sent': 'Emailed a sign-in link',
    'user.deleted': 'Deleted an account',
    'user.two_factor_enabled': 'Turned on two-factor sign-in',
    'user.two_factor_disabled': 'Turned off two-factor sign-in',
    'user.two_factor_reset': 'Reset someone’s two-factor sign-in',
    'user.two_factor_required': 'Required two-factor sign-in for someone',
    'user.two_factor_not_required': 'Stopped requiring two-factor sign-in for someone',
    'client.created': 'Created a client',
    'client.deleted': 'Deleted a client',
    'hour_bucket.added': 'Added hours to a client’s bucket',
    'hour_bucket.changed': 'Changed a client’s hours bucket',
    'hour_bucket.deleted': 'Removed hours from a client’s bucket',
    'time_entry.corrected': 'Corrected someone’s hours',
    'time_entry.deleted': 'Deleted someone’s hours',
    'timesheet.approved': 'Approved a timesheet',
    'timesheet.returned': 'Sent a timesheet back',
    'collection.created': 'Created a collection',
    'collection.deleted': 'Deleted a collection',
    'article.published': 'Published an article',
    'article.draft': 'Unpublished an article',
    'article.archived': 'Archived an article',
    'article.deleted': 'Deleted an article',
    'article.restored': 'Restored an article version',
    'asset.published': 'Published a library asset',
    'asset.deleted': 'Deleted a library asset',
    'product.created': 'Created a product',
    'product.updated': 'Updated a product',
    'diagram_component.created': 'Added a diagram component type',
    'diagram_component.updated': 'Changed a diagram component type',
    'diagram_component.deleted': 'Deleted a diagram component type',
    'intake.deleted': 'Deleted an intake',
    'brd.generated': 'Generated BRDs',
    'brd.finalized': 'Finalised a BRD',
    'brd.deleted': 'Deleted a BRD',
    'settings.intake_question': 'Changed an intake question',
    'settings.intake_rule': 'Changed an intake rule',
    'api_key.created': 'Created an agent API key',
    'api_key.revoked': 'Revoked an agent API key',
}
