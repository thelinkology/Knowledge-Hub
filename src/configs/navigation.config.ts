import {
    adminAuditPath,
    adminInstructionsPath,
    adminIntakePath,
    adminIntegrationsPath,
    adminProductsPath,
    adminUsersPath,
    brdsPath,
    chatPath,
    clientsPath,
    homePath,
    intakesPath,
    issuesPath,
    knowledgePath,
    libraryPath,
    timePath,
    workloadPath,
} from './app.config'
import { NAV_ITEM_TYPE_ITEM, NAV_ITEM_TYPE_TITLE } from '@/constants/navigation.constant'
import type { NavigationTree } from '@/@types/navigation'
import type { Permission } from '@/@types/auth/Roles'
import type { NavigationIconKey } from './icons.config'

const item = (
    key: string,
    path: string,
    title: string,
    icon: NavigationIconKey,
    authority: Permission[] = [],
    shortTitle?: string,
): NavigationTree => ({
    key,
    path,
    title,
    shortTitle,
    icon,
    type: NAV_ITEM_TYPE_ITEM,
    authority,
    subMenu: [],
})

const section = (
    key: string,
    title: string,
    subMenu: NavigationTree[],
    authority: Permission[] = [],
): NavigationTree => ({
    key,
    path: '',
    title,
    icon: 'dashboard',
    type: NAV_ITEM_TYPE_TITLE,
    authority,
    subMenu,
})

/** Side navigation. `useNavigation` hides items the user lacks permission for, and empty sections. */
const navigationConfig: NavigationTree[] = [
    section('workspace', 'Workspace', [
        item('home', homePath, 'Home', 'dashboard'),
        item('knowledge', knowledgePath, 'Knowledge', 'knowledge', ['knowledge.read']),
        item('library', libraryPath, 'Library', 'library', ['library.read']),
        item('clients', clientsPath, 'Clients', 'clients', ['clients.read']),
        item('issues', issuesPath, 'Issues', 'issues', ['issues.use']),
        item('workload', workloadPath, 'Team workload', 'workload', ['clients.read'], 'Workload'),
        item('time', timePath, 'Time tracking', 'time', ['time.track'], 'Time'),
        item('chat', chatPath, 'Chat', 'chat', ['chat.use']),
    ]),
    section('requirements', 'Requirements', [
        item('intakes', intakesPath, 'Discovery intakes', 'intake', ['requirements.manage'], 'Intakes'),
        item('brds', brdsPath, 'BRDs', 'brd', ['requirements.manage']),
    ]),
    section('admin', 'Administration', [
        item('users', adminUsersPath, 'Users & roles', 'users', ['users.manage'], 'Users'),
        item('products', adminProductsPath, 'Products', 'products', ['settings.manage']),
        item('admin-intake', adminIntakePath, 'Intake & rules', 'rules', ['settings.manage'], 'Rules'),
        item(
            'agent-instructions',
            adminInstructionsPath,
            'Agent instructions',
            'agent',
            ['settings.manage'],
            'Instructions',
        ),
        item(
            'integrations',
            adminIntegrationsPath,
            'Copilot integration',
            'integrations',
            ['settings.manage'],
            'Copilot',
        ),
        item('audit', adminAuditPath, 'Audit log', 'audit', ['audit.view'], 'Audit'),
    ]),
]

/** A nav item's colour (others/_brand.css): grey at rest, its tone on hover and on the current page */
export type NavTone = 'blue' | 'violet' | 'teal' | 'amber' | 'rose' | 'green' | 'pink' | 'cyan' | 'indigo' | 'slate'

export const navigationTone: Record<string, NavTone> = {
    home: 'blue',
    knowledge: 'violet',
    library: 'teal',
    clients: 'amber',
    issues: 'rose',
    workload: 'green',
    time: 'teal',
    chat: 'pink',
    intakes: 'cyan',
    brds: 'indigo',
    users: 'blue',
    products: 'amber',
    'admin-intake': 'teal',
    'agent-instructions': 'violet',
    integrations: 'cyan',
    audit: 'slate',
}

/** The tone's class for an item (slate for one not listed) */
export const navToneClass = (key: string) => `nav-tone-${navigationTone[key] ?? 'slate'}`

export default navigationConfig
