import { createKeyedResourceStore } from './createResourceStore'
import type { ClientIssue } from '@/@types/issues/ClientIssue'

/* The issue page (filled by IssueSWRProvider through useSyncResource), one store per issue */

const issueStores = createKeyedResourceStore<ClientIssue>()
export const useIssueStore = issueStores.useKeyedStore
