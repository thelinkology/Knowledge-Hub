import useSWR, { type SWRConfiguration } from 'swr'
import api from '@/services/api'
import { tryParseDate } from '@/utils/parse'
import type {
    AgentInstructions,
    AgentInstructionsLayers,
    AgentInstructionsRevision,
    SaveInstructionsInput,
} from '@/@types/instructions/AgentInstructions'

const ensureInstructions = (i: AgentInstructions): AgentInstructions => ({ ...i, updatedAt: tryParseDate(i.updatedAt) })

const ensureLayers = (layers: AgentInstructionsLayers): AgentInstructionsLayers => ({
    general: ensureInstructions(layers.general),
    client: layers.client ? ensureInstructions(layers.client) : null,
})

export const getInstructionsUrl = (productId: string, clientId?: string | null) =>
    `/instructions?productId=${productId}${clientId ? `&clientId=${clientId}` : ''}`

export const apiGetInstructions = async (productId: string, clientId?: string | null) =>
    ensureLayers(
        await api.fetchJson<AgentInstructionsLayers>({ method: 'get', url: getInstructionsUrl(productId, clientId) }),
    )

/** The general instructions for the product, and the client's when `clientId` is given (null productId = skip) */
export const useSWRInstructions = (
    productId: string | null,
    clientId?: string | null,
    config?: SWRConfiguration<AgentInstructionsLayers>,
) =>
    useSWR(productId ? getInstructionsUrl(productId, clientId) : null, () => apiGetInstructions(productId!, clientId), {
        revalidateOnFocus: false,
        ...config,
    })

export const apiSaveInstructions = async (input: SaveInstructionsInput) =>
    ensureInstructions(await api.fetchJson<AgentInstructions>({ method: 'put', url: '/instructions', data: input }))

const revisionsUrl = (instructionsId: string) => `/instructions/${instructionsId}/revisions`

export const useSWRInstructionsRevisions = (instructionsId: string | null) =>
    useSWR(instructionsId ? revisionsUrl(instructionsId) : null, async () =>
        (await api.fetchJson<AgentInstructionsRevision[]>({ method: 'get', url: revisionsUrl(instructionsId!) })).map(
            (r) => ({ ...r, createdAt: tryParseDate(r.createdAt) as Date }),
        ),
    )

export const apiRestoreInstructionsRevision = async (instructionsId: string, revisionId: string) =>
    ensureInstructions(
        await api.fetchJson<AgentInstructions>({
            method: 'post',
            url: `${revisionsUrl(instructionsId)}/${revisionId}`,
        }),
    )
