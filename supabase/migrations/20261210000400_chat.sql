-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Chat (editors and administrators): conversations with Claude about everything in the hub. Each person reads
-- only their own conversations. Nobody in the browser writes: the server starts a turn with start_chat_turn
-- (the question and a pending answer, one turn at a time per conversation) and saves the answer when Claude
-- is done.
--
-- The system prompt and model are frozen when a conversation starts, and each answer keeps the exact API
-- messages it added (thinking, tool calls, tool results) as JSON text: replayed byte for byte, the history
-- stays valid for Claude's preserved thinking and its prompt cache.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create type public.chat_role as enum ('user', 'assistant');
create type public.chat_message_status as enum ('pending', 'complete', 'stopped', 'failed');

create table public.chat_conversations (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references public.profiles (id) on delete cascade,
    title text not null check (char_length(title) between 1 and 120),
    -- The first question, shortened: shown under the title in the list
    preview text not null default '' check (char_length(preview) <= 300),
    system_prompt text not null check (char_length(system_prompt) <= 50000),
    model text not null check (char_length(model) between 1 and 100),
    search text generated always as (lower(title || ' ' || preview)) stored,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index chat_conversations_owner_idx on public.chat_conversations (owner_id, updated_at desc);

create trigger chat_conversations_updated_at before update on public.chat_conversations
    for each row execute function public.set_updated_at();

create table public.chat_messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
    position integer not null check (position >= 0),
    role public.chat_role not null,
    -- What the person sees: their question, or the answer (Markdown)
    content text not null default '' check (char_length(content) <= 200000),
    -- Answers: the API messages the turn added, as JSON text (not jsonb, which would reorder keys)
    api_messages text not null default '[]' check (char_length(api_messages) <= 5000000),
    -- What the answer read: [{ type, title, path }]
    sources jsonb not null default '[]'::jsonb,
    status public.chat_message_status not null default 'complete',
    error text check (char_length(error) <= 1000),
    -- Tokens used by the turn (all model calls): { model, calls, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens }
    usage jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (conversation_id, position)
);

create trigger chat_messages_updated_at before update on public.chat_messages
    for each row execute function public.set_updated_at();

-- Adds the person's question and a pending answer at the end of their conversation and returns the answer's
-- id. One turn at a time: CHAT_BUSY while an answer started in the last 10 minutes is still pending (an older
-- one was cut off, so it is marked failed). CONVERSATION_NOT_FOUND for someone else's conversation.
create function public.start_chat_turn(p_conversation_id uuid, p_owner_id uuid, p_question text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    v_owner uuid;
    v_next integer;
    v_id uuid;
begin
    select owner_id into v_owner from public.chat_conversations where id = p_conversation_id for update;
    if not found or v_owner <> p_owner_id then raise exception 'CONVERSATION_NOT_FOUND'; end if;

    if exists (
        select 1 from public.chat_messages
        where conversation_id = p_conversation_id and status = 'pending' and updated_at > now() - interval '10 minutes'
    ) then
        raise exception 'CHAT_BUSY';
    end if;
    update public.chat_messages
    set status = 'failed', error = 'The answer was cut off.'
    where conversation_id = p_conversation_id and status = 'pending';

    select coalesce(max(position) + 1, 0) into v_next from public.chat_messages where conversation_id = p_conversation_id;
    insert into public.chat_messages (conversation_id, position, role, content)
    values (p_conversation_id, v_next, 'user', p_question);
    insert into public.chat_messages (conversation_id, position, role, status)
    values (p_conversation_id, v_next + 1, 'assistant', 'pending')
    returning id into v_id;

    update public.chat_conversations
    set updated_at = now(),
        preview = case when preview = '' then left(regexp_replace(p_question, '\s+', ' ', 'g'), 300) else preview end
    where id = p_conversation_id;
    return v_id;
end;
$$;

alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

create policy "people read their own conversations" on public.chat_conversations for select to authenticated
    using (owner_id = auth.uid());
create policy "people read their own chat messages" on public.chat_messages for select to authenticated
    using (exists (
        select 1 from public.chat_conversations c where c.id = conversation_id and c.owner_id = auth.uid()
    ));

revoke insert, update, delete, truncate on public.chat_conversations, public.chat_messages from anon, authenticated;
revoke all on public.chat_conversations, public.chat_messages from anon;

revoke execute on function public.start_chat_turn(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.start_chat_turn(uuid, uuid, text) to service_role;
