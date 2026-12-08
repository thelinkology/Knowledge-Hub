import useSWR, { type SWRConfiguration } from 'swr'
import api from '@/services/api'
import { tryParseDate } from '@/utils/parse'
import type { ClientDecision, DecisionRevision, SaveDecisionInput } from '@/@types/decisions/Decision'

const ensureDecision = (d: ClientDecision): ClientDecision => ({ ...d, updatedAt: tryParseDate(d.updatedAt) as Date })

export const getDecisionsUrl = (clientId: string) => `/clients/${clientId}/decisions`

/** The client's decision log (page-local: the Decision log tab reads it directly) */
export const useSWRDecisions = (clientId: string, config?: SWRConfiguration<ClientDecision[]>) =>
    useSWR(
        getDecisionsUrl(clientId),
        async () =>
            (await api.fetchJson<ClientDecision[]>({ method: 'get', url: getDecisionsUrl(clientId) })).map(
                ensureDecision,
            ),
        config,
    )

export const apiSaveDecision = async (clientId: string, decisionId: string | null, input: SaveDecisionInput) =>
    ensureDecision(
        await api.fetchJson<ClientDecision>(
            decisionId
                ? { method: 'put', url: `${getDecisionsUrl(clientId)}/${decisionId}`, data: input }
                : { method: 'post', url: getDecisionsUrl(clientId), data: input },
        ),
    )

const revisionsUrl = (clientId: string, decisionId: string) => `${getDecisionsUrl(clientId)}/${decisionId}/revisions`

export const useSWRDecisionRevisions = (clientId: string, decisionId: string | null) =>
    useSWR(decisionId ? revisionsUrl(clientId, decisionId) : null, async () =>
        (await api.fetchJson<DecisionRevision[]>({ method: 'get', url: revisionsUrl(clientId, decisionId!) })).map(
            (r) => ({ ...r, createdAt: tryParseDate(r.createdAt) as Date }),
        ),
    )

export const apiRestoreDecisionRevision = async (clientId: string, decisionId: string, revisionId: string) =>
    ensureDecision(
        await api.fetchJson<ClientDecision>({
            method: 'post',
            url: `${revisionsUrl(clientId, decisionId)}/${revisionId}`,
        }),
    )
