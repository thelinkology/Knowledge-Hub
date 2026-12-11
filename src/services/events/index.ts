import useSWR, { type SWRConfiguration } from 'swr'
import api from '@/services/api'
import { tryParseDate } from '@/utils/parse'
import type { ClientCalendar, ClientEvent, SaveEventInput } from '@/@types/calendar/ClientEvent'

const ensureEvent = (e: ClientEvent): ClientEvent => ({ ...e, updatedAt: tryParseDate(e.updatedAt) as Date })

const eventsUrl = (clientId: string) => `/clients/${clientId}/events`

/** The client's calendar: events and the due dates of its tasks and issues (page-local: the Calendar tab) */
export const useSWRClientCalendar = (clientId: string, config?: SWRConfiguration<ClientCalendar>) =>
    useSWR(
        eventsUrl(clientId),
        async () => {
            const calendar = await api.fetchJson<ClientCalendar>({ method: 'get', url: eventsUrl(clientId) })
            return { ...calendar, events: calendar.events.map(ensureEvent) }
        },
        config,
    )

export const apiSaveEvent = async (clientId: string, eventId: string | null, input: SaveEventInput) =>
    ensureEvent(
        await api.fetchJson<ClientEvent>(
            eventId
                ? { method: 'put', url: `${eventsUrl(clientId)}/${eventId}`, data: input }
                : { method: 'post', url: eventsUrl(clientId), data: input },
        ),
    )

export const apiDeleteEvent = (clientId: string, eventId: string) =>
    api.fetchJson<void>({ method: 'delete', url: `${eventsUrl(clientId)}/${eventId}` })
