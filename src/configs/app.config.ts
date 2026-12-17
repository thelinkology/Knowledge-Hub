/** App-wide names and every route path. Components never hard-code URLs — they use these. */

export const portalName = 'Athena'
export const portalShortName = 'Athena'
export const portalTagline = 'Find it. Reuse it. Deliver it.'

// ── Public ──
export const signInPath = '/login'
export const forgotPasswordPath = '/forgot-password'
export const resetPasswordPath = '/reset-password'
/** The sign-in's second step: the code from an authenticator app (two-factor sign-in) */
export const twoFactorPath = '/two-factor'
export const privacyPath = '/privacy'
export const privacyPolicyUrl = privacyPath
export const termsOfUseUrl = `${privacyPath}#terms`

// ── Auth API (full page loads / form posts) ──
export const signOutUrl = '/api/auth/sign-out'

// ── Portal ──
export const homePath = '/'
export const profilePath = '/profile'
/** My profile as a page, on one tab (the user menu opens it as a popout instead) */
export const getProfilePath = (tab: 'profile' | 'security' | 'keys') =>
    tab === 'profile' ? profilePath : `${profilePath}?tab=${tab}`

// Knowledge (Microsoft Learn-style browse → collection → article)
export const knowledgePath = '/knowledge'
/** HeaderSearch opens the knowledge browser with ?q= */
export const searchPath = knowledgePath
export const getKnowledgeSearchPath = (q: string) => `${knowledgePath}?q=${encodeURIComponent(q)}`
export const getCollectionPath = (collectionId: string) => `${knowledgePath}/collections/${collectionId}`
export const getArticlePath = (articleId: string) => `${knowledgePath}/articles/${articleId}`
export const getArticleEditPath = (articleId: string) => `${knowledgePath}/articles/${articleId}/edit`

// Library (scripts, flows, reference architectures, demo assets)
export const libraryPath = '/library'
export const getAssetPath = (assetId: string) => `${libraryPath}/${assetId}`
export const getAssetEditPath = (assetId: string) => `${libraryPath}/${assetId}/edit`

// Clients
export const clientsPath = '/clients'
export type ClientTab =
    | 'overview'
    | 'tasks'
    | 'issues'
    | 'calendar'
    | 'time'
    | 'activity'
    | 'knowledge'
    | 'library'
    | 'intakes'
    | 'brds'
    | 'instructions'
    | 'files'
    | 'decisions'
export const getClientPath = (clientId: string, tab?: ClientTab) =>
    tab && tab !== 'overview' ? `${clientsPath}/${clientId}?tab=${tab}` : `${clientsPath}/${clientId}`

// Issue log: issues clients report (viewers see their own clients'; the team sees every client's)
export const issuesPath = '/issues'
export const getIssuePath = (issueId: string) => `${issuesPath}/${issueId}`

// Team workload: everyone's tasks and issues across clients
export const workloadPath = '/workload'

// Time tracking: the timesheet, the timer and the hours reports
export const timePath = '/time'

// Chat: ask Claude about everything in the hub
export const chatPath = '/chat'
export const getChatPath = (conversationId: string) => `${chatPath}/${conversationId}`

// Requirements: discovery intakes → BRDs
export const intakesPath = '/intakes'
export const getIntakePath = (intakeId: string) => `${intakesPath}/${intakeId}`
export const brdsPath = '/brds'
export const getBrdPath = (brdId: string) => `${brdsPath}/${brdId}`
export const getBrdEditPath = (brdId: string) => `${brdsPath}/${brdId}/edit`

// ── Admin ──
export const adminUsersPath = '/admin/users'
export const adminProductsPath = '/admin/products'
export const adminIntakePath = '/admin/intake'
export const adminIntegrationsPath = '/admin/integrations'
export const adminInstructionsPath = '/admin/instructions'
export const adminAuditPath = '/admin/audit'
export const rolesPath = adminUsersPath

// ── Agent API (Copilot Studio) ──
export const agentApiBasePath = '/api/v1'
export const agentOpenApiPath = `${agentApiBasePath}/openapi.json`
