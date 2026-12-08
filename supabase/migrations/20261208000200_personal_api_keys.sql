-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Personal API keys (Claude Code and other consultant tools)
--
-- A consultant (editor or administrator) makes their own key on My profile. It acts as them: through
-- /api/v1/clients/{client}/… it reads and writes the client workspace (instructions, builds, files,
-- decisions) exactly as they can in the web UI, and everything it does is recorded under their name.
-- Copilot Studio keys (owner_id null) are unchanged: read-only, published knowledge only.
--
--   • owner_id: the person the key acts as. Deleting the person deletes their keys.
--   • A personal key is never stored for showing again (secret_ciphertext stays null): only its owner
--     ever sees it, once. Administrators can list and revoke it, nothing more.
--   • It reads every client (all_clients) — like its owner. If the owner stops being an editor, the key
--     stops working (checked on every request in server/security/agentAuth.ts).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.api_keys
    add column owner_id uuid references public.profiles (id) on delete cascade,
    add constraint api_keys_personal_check check (
        owner_id is null or (secret_ciphertext is null and all_clients)
    );

create index api_keys_owner_idx on public.api_keys (owner_id) where owner_id is not null;
