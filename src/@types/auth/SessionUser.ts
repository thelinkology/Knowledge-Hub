import type { Permission, Role } from './Roles'
import type { ViewingAs } from './ViewAs'

/** The signed-in user, resolved on the server from the Supabase session + profile. */
export interface SessionUser {
    id: string
    email: string
    name: string
    role: Role
    permissions: Permission[]
    /**
     * The clients whose knowledge this person may read, besides shared knowledge. null = every client
     * (editors and administrators); viewers: the clients an administrator assigned them to.
     */
    clientIds: string[] | null
    /**
     * Set when the person is acting through one of their personal API keys (Claude Code) rather than the
     * web UI: what they do is audited under their name, with this key id.
     */
    apiKeyId?: string
    /**
     * Set while an administrator views the hub as another role ("View as"): `role`, `permissions` and
     * `clientIds` are then that role's, `id`/`name`/`email` stay the administrator's, and nothing can be changed
     */
    viewingAs?: ViewingAs
}
