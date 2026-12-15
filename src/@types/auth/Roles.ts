export const ROLES = ['viewer', 'editor', 'admin', 'approver'] as const
export type Role = (typeof ROLES)[number]

/** Who works on clients: task and issue assignees, owners, people who can be mentioned */
export const TEAM_ROLES = ['editor', 'admin', 'approver'] as const satisfies readonly Role[]

/** An administrator, whether or not they also approve timesheets */
export const isAdminRole = (role: Role | undefined) => role === 'admin' || role === 'approver'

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
    'time.track', // log hours on clients' tasks (the hours reports need clients.read)
    'time.approve', // approve the team's timesheets, or send them back
    'requirements.manage', // discovery intakes and BRDs
    'settings.manage', // products, intake questions, IF/ELSE rules, agent API keys
    'users.manage', // invite people and change roles
    'audit.view',
    'chat.use', // the Chat page: ask Claude about everything in the hub (knowledge, library, client data)
    'issues.use', // the issue log: read, report and comment on issues (viewers: their own clients' only)
] as const
export type Permission = (typeof PERMISSIONS)[number]

const ADMIN_PERMISSIONS: readonly Permission[] = [
    'knowledge.read',
    'library.read',
    'clients.read',
    'knowledge.manage',
    'clients.manage',
    'time.track',
    'requirements.manage',
    'settings.manage',
    'users.manage',
    'audit.view',
    'chat.use',
    'issues.use',
]

export const rolePermissions: Record<Role, readonly Permission[]> = {
    viewer: ['knowledge.read', 'issues.use'],
    editor: [
        'knowledge.read',
        'library.read',
        'clients.read',
        'knowledge.manage',
        'clients.manage',
        'time.track',
        'requirements.manage',
        'chat.use',
        'issues.use',
    ],
    admin: ADMIN_PERMISSIONS,
    approver: [...ADMIN_PERMISSIONS, 'time.approve'],
}

export const roleLabel: Record<Role, string> = {
    viewer: 'Client',
    editor: 'Editor',
    admin: 'Administrator',
    approver: 'Admin approver',
}

/** "an administrator", "a client" */
export const roleWithArticle = (role: Role) => {
    const label = roleLabel[role].toLowerCase()
    return `${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}`
}

/** What each role can do (the role cards on Users & roles, and the role-change confirmation) */
export const roleDescription: Record<Role, string> = {
    viewer: 'Client accounts read the customer-facing knowledge that’s published, shared or for the clients they’re assigned to (never internal articles), and report and follow those clients’ issues. They don’t see the library, client pages or delivery work, and can’t edit knowledge.',
    editor: 'Editors write and publish knowledge and library assets, manage clients, log their hours, and run discovery intakes and BRDs.',
    admin: 'Administrators can also invite people, change roles, edit products and intake rules, and issue Copilot API keys. Only give this to people who run the hub.',
    approver:
        'Admin approvers can do everything administrators can, and also approve the team’s timesheets or send them back.',
}

export const roleTagClass: Record<Role, string> = {
    viewer: 'bg-gray-100 text-gray-700 border-transparent dark:bg-gray-700 dark:text-gray-200',
    editor: 'bg-primary-subtle text-primary border-transparent',
    admin: 'bg-success-subtle text-success border-transparent',
    approver: 'bg-gold-subtle text-gold border-transparent',
}

export const hasPermission = (role: Role, permission: Permission) => rolePermissions[role].includes(permission)
