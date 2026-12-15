import 'server-only'
import { cookies } from 'next/headers'
import { supabaseAdmin } from '@/server/data/supabase/admin'
import { unwrap } from '@/server/data/supabase/errors'
import { recordAudit } from '@/server/actions/audit'
import { DataError, ForbiddenError } from '@/@types/errors'
import { isAdminRole } from '@/@types/auth/Roles'
import { VIEW_AS_COOKIE, VIEW_AS_HOURS, type ViewAsInput } from '@/@types/auth/ViewAs'
import type { SessionUser } from '@/@types/auth/SessionUser'

/*
 * "View as": an administrator browses the hub as a client account (for chosen clients) or an editor, to check
 * what each can see. getCurrentUser applies it (administrators only); routes refuse every change while it's on.
 */

/** Only an administrator (who may already be viewing as someone) starts or changes a view */
function assertAdministrator(user: SessionUser) {
    if (!isAdminRole(user.role) && !user.viewingAs) {
        throw new ForbiddenError('Only administrators can view the hub as someone else.', 'NOT_ADMIN')
    }
}

export async function startViewAs(user: SessionUser, input: ViewAsInput): Promise<void> {
    assertAdministrator(user)
    const clientIds = input.role === 'viewer' ? [...new Set(input.clientIds)] : []
    const clients = clientIds.length
        ? unwrap(await supabaseAdmin().from('clients').select('id, name').in('id', clientIds), 'find the clients')
        : []
    if (clients.length !== clientIds.length) {
        throw new DataError('One of those clients doesn’t exist any more. Pick again.', 'CLIENT_NOT_FOUND')
    }
    ;(await cookies()).set(VIEW_AS_COOKIE, JSON.stringify({ role: input.role, clientIds }), {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: VIEW_AS_HOURS * 60 * 60,
    })
    await recordAudit(user, 'view_as.started', 'user', user.id, {
        role: input.role,
        clients: clients.map((c) => c.name),
    })
}

export async function stopViewAs(user: SessionUser): Promise<void> {
    assertAdministrator(user)
    ;(await cookies()).delete(VIEW_AS_COOKIE)
    if (user.viewingAs) await recordAudit(user, 'view_as.stopped', 'user', user.id, { role: user.viewingAs.role })
}
