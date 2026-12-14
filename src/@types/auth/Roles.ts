export const ROLES = ['viewer', 'editor', 'admin'] as const
export type Role = (typeof ROLES)[number]

/**
 * What each role may do. API routes check these with `apiAuthHandler(permission, …)`; the UI hides
 * actions with `useSession().can(permission)` — the server check is the one that counts.
 */
export const PERMISSIONS = [
    'knowledge.read', // read published knowledge (viewers: shared knowledge and their own clients' only)
    'library.read', // the library (scripts, components, reference architectures)
    'clients.read', // the client pages, and every client's knowledge
    'knowledge.manage', // write and publish articles, collections and library assets
    'clients.manage', // create and edit clients
    'requirements.manage', // discovery intakes and BRDs
    'settings.manage', // products, intake questions, IF/ELSE rules, agent API keys
    'users.manage', // invite people and change roles
    'audit.view',
    'chat.use', // the Chat page: ask Claude about everything in the hub (knowledge, library, client data)
    'issues.use', // the issue log: read, report and comment on issues (viewers: their own clients' only)
] as const
export type Permission = (typeof PERMISSIONS)[number]

export const rolePermissions: Record<Role, readonly Permission[]> = {
    viewer: ['knowledge.read', 'issues.use'],
    editor: [
        'knowledge.read',
        'library.read',
        'clients.read',
        'knowledge.manage',
        'clients.manage',
        'requirements.manage',
        'chat.use',
        'issues.use',
    ],
    admin: [
        'knowledge.read',
        'library.read',
        'clients.read',
        'knowledge.manage',
        'clients.manage',
        'requirements.manage',
        'settings.manage',
        'users.manage',
        'audit.view',
        'chat.use',
        'issues.use',
    ],
}

export const roleLabel: Record<Role, string> = {
    viewer: 'Client',
    editor: 'Editor',
    admin: 'Administrator',
}

/** What each role can do (the role cards on Users & roles, and the role-change confirmation) */
export const roleDescription: Record<Role, string> = {
    viewer: 'Client accounts read the customer-facing knowledge that’s published, shared or for the clients they’re assigned to (never internal articles), and report and follow those clients’ issues. They don’t see the library, client pages or delivery work, and can’t edit knowledge.',
    editor: 'Editors write and publish knowledge and library assets, manage clients, and run discovery intakes and BRDs.',
    admin: 'Administrators can also invite people, change roles, edit products and intake rules, and issue Copilot API keys. Only give this to people who run the hub.',
}

export const roleTagClass: Record<Role, string> = {
    viewer: 'bg-gray-100 text-gray-700 border-transparent dark:bg-gray-700 dark:text-gray-200',
    editor: 'bg-primary-subtle text-primary border-transparent',
    admin: 'bg-success-subtle text-success border-transparent',
}

export const hasPermission = (role: Role, permission: Permission) => rolePermissions[role].includes(permission)
