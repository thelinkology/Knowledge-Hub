import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createTestDb, createUser, type TestDb } from './testDb'

/*
 * Migration 20261210000400_chat: Chat conversations. start_chat_turn adds the question and a pending answer at
 * the end, one turn at a time per conversation; each person reads only their own conversations; nobody in the
 * browser writes.
 */

let db: TestDb
let editor: string
let other: string
let viewer: string
let conversation: string

beforeAll(async () => {
    db = await createTestDb()
    editor = await createUser(db, 'editor@example.com', 'editor')
    other = await createUser(db, 'other@example.com', 'admin')
    viewer = await createUser(db, 'viewer@example.com', 'viewer')
})

beforeEach(async () => {
    const { rows } = await db.query<{ id: string }>(
        `insert into public.chat_conversations (owner_id, title, system_prompt, model)
         values ($1, 'Open decisions', 'You are the hub assistant.', 'claude-opus-5-5') returning id`,
        [editor],
    )
    conversation = rows[0].id
})

afterAll(async () => {
    await db.close()
})

const start = (question: string, owner = editor) =>
    db.query<{ id: string }>(`select public.start_chat_turn($1, $2, $3) as id`, [conversation, owner, question])

const finish = (messageId: string) =>
    db.query(`update public.chat_messages set status = 'complete', content = 'Answer' where id = $1`, [messageId])

const messages = async () =>
    (
        await db.query<{ position: number; role: string; status: string; content: string }>(
            `select position, role, status, content from public.chat_messages where conversation_id = $1 order by position`,
            [conversation],
        )
    ).rows

describe('start_chat_turn', () => {
    it('adds the question and a pending answer at the end, and sets the preview from the first question', async () => {
        const first = (await start('What   decisions\nare open?')).rows[0].id
        await finish(first)
        await start('And for Contoso?')
        expect(await messages()).toEqual([
            { position: 0, role: 'user', status: 'complete', content: 'What   decisions\nare open?' },
            { position: 1, role: 'assistant', status: 'complete', content: 'Answer' },
            { position: 2, role: 'user', status: 'complete', content: 'And for Contoso?' },
            { position: 3, role: 'assistant', status: 'pending', content: '' },
        ])
        const { rows } = await db.query<{ preview: string }>(
            `select preview from public.chat_conversations where id = $1`,
            [conversation],
        )
        expect(rows[0].preview).toBe('What decisions are open?')
    })

    it('refuses a second question while an answer is being written', async () => {
        await start('First')
        await expect(start('Second')).rejects.toThrow(/CHAT_BUSY/)
    })

    it('marks an answer cut off more than 10 minutes ago as failed and carries on', async () => {
        const stale = (await start('First')).rows[0].id
        await db.query(`alter table public.chat_messages disable trigger chat_messages_updated_at`)
        await db.query(`update public.chat_messages set updated_at = now() - interval '11 minutes' where id = $1`, [
            stale,
        ])
        await db.query(`alter table public.chat_messages enable trigger chat_messages_updated_at`)
        await start('Second')
        const all = await messages()
        expect(all.map((m) => m.status)).toEqual(['complete', 'failed', 'complete', 'pending'])
    })

    it('treats someone else’s conversation as missing', async () => {
        await expect(start('Hello', other)).rejects.toThrow(/CONVERSATION_NOT_FOUND/)
    })
})

describe('chat access', () => {
    it('lets each person read only their own conversations and messages', async () => {
        await start('Mine')
        const count = (userId: string, table: string) =>
            asUser(db, userId, async () => (await db.query(`select 1 from public.${table}`)).rows.length)
        expect(await count(editor, 'chat_conversations')).toBeGreaterThan(0)
        expect(await count(editor, 'chat_messages')).toBeGreaterThan(0)
        for (const someoneElse of [other, viewer]) {
            expect(await count(someoneElse, 'chat_conversations')).toBe(0)
            expect(await count(someoneElse, 'chat_messages')).toBe(0)
        }
    })

    it('lets nobody in the browser write or start a turn', async () => {
        await expect(
            asUser(db, editor, () =>
                db.query(`insert into public.chat_conversations (owner_id, title, system_prompt, model)
                          values ('${editor}', 'x', 'y', 'z')`),
            ),
        ).rejects.toThrow(/permission denied/)
        await expect(
            asUser(db, editor, () => db.query(`select public.start_chat_turn('${conversation}', '${editor}', 'Hi')`)),
        ).rejects.toThrow(/permission denied/)
    })
})
