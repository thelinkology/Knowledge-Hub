# Codebase Architecture Reference

Detailed reference for **Athena**. Read [SKILL.md](../SKILL.md) first for the rules; this file explains
*where things are and how they connect*. Paths are relative to `src/` unless stated otherwise.

---

## 1. Domain in one picture

```
Product (Acterys, BPP, Fabric…) ──┐ milestone templates
                                  ▼
Client ──┬── Articles (in Collections, versioned) ──┐
         ├── Library assets (scripts, flows, ref. architectures, demo assets…) ──┤ linked by IF/ELSE rules
         └── Discovery intakes ── answers ──► evaluateRules ──► matched gotchas / best practices
                                   │
                                   └──► generateBrds ──► Customer BRD  +  Internal delivery brief
Shared knowledge = client_id null.        Published articles/assets ──► /api/v1 ──► Copilot Studio agent
```

---

## 2. Request lifecycle

```
app/(portal)/x/page.tsx (server) ─► server/actions/* (first load + requirePagePermission)
  └─ <XSWRProvider fallbackData> ─► useSWRX() (services/x) ─► api.fetchJson ─► app/api/x/route.ts
                                                                  └─ apiAuthHandler(permission) → zod → server/actions/x
       └─ useSyncResource → store (stores/*) → components read with selectors
Agent:  Copilot Studio ─► app/api/v1/* ─► agentHandler (API key, rate limit) ─► server/actions/integrations/agent.ts
Claude Code (personal key) ─► app/api/v1/clients/[client]/* ─► agentWorkspaceHandler (runs as the key's owner) ─► same actions as the web UI
Claude Code kb_sync.py ─► GET app/api/v1/knowledge/kb/[product] (manifest + signed links) ─► client working folder kb/ (the hub is the only KB source)
Chat page ─► POST app/api/chat (NDJSON stream) ─► actions/chat/agent.ts (Claude tool loop) ─► actions/chat/tools.ts ─► the agent API actions, run as the person
```

---

## 3. Data model (`supabase/migrations`)

| Migration | Contents |
|---|---|
| `20261105000100_foundation.sql` | Enums, every table, RLS policies, `handle_new_user`, `hit_rate_limit`, `save_article`, `search_knowledge`, `knowledge-media` bucket |
| `20261105000200_reference_data.sql` | Products (+ milestone templates), starter intake questions, example IF/ELSE rules |
| `20261106000100_knowledge_tree_diagrams.sql` | `articles.parent_id` (sub-articles), `products.logo_url`, `library_assets.diagram`, asset kinds without 'flow' |
| `20261106000200_article_tree_checks_at_commit.sql` | Tree checks (same collection, no cycle, ≤ 5 levels) run as a deferred constraint trigger; no collection ⇒ no parent |
| `20261106000300_diagram_components.sql` | `diagram_components` (architecture diagram component types), seeded with the 12 built-in types |
| `20261106000400_client_access.sql` | `client_members` (viewers' clients), `can_read_client`, `api_key_clients` + `all_clients`, encrypted key secrets, read policies scoped per client |
| `20261208000100_client_workspace.sql` | Client workspace: `agent_instructions` (+ revisions; general per product, plus per client), `client_builds`, `client_files` + `client_file_versions` (bucket `client-files`, one folder per client), `client_decisions` (+ revisions); `save_agent_instructions`, `add_client_file_version`, `save_client_decision`; editors read, nobody in the browser writes |
| `20261208000200_personal_api_keys.sql` | `api_keys.owner_id`: personal keys (Claude Code) that act as their owner on client workspaces; never revealable, always all clients; deleted with the person |
| `20261208000300_kb_import.sql` | Imported product knowledge bases: `collections.locked` + `collections.source` (product code, one per product), `articles.source_path` / `library_assets.source_path` (the file it came from; unique per collection / product) |
| `20261209000100_kb_files.sql` | `kb_files` + private `kb-files` bucket: a product KB file for file, exactly as imported (any type; bytes at `<product id>/<sha256>`), replaced as a whole by each import in one transaction (`replace_kb_files`, service role only); server-only (no RLS read). What Claude Code copies into `kb/` |
| `20261210000100_claude_code_setup_guide.sql` | Built-in shared guide "Claude Code: first-time setup" (install, key and setx lines, client folder) as an **internal draft** in the draft collection "Consultant guides (internal)" (fixed ids `5e7a0000-…`): drafts reach editors and Claude Code (personal keys) only, never client viewers or Copilot Studio, so keep consultant-only guides there as drafts |
| `20261210000200_client_tasks.sql` | Client task board: `client_tasks` (T-001 … per client, status `todo` / `in_progress` / `in_review` / `done`, kind, priority, due date, optional build, `position` within its column), `client_task_assignees`, `client_task_comments` (author removes; never edited); `save_client_task` (number, bottom of column, assignees replaced), `move_client_task` (renumbers both columns); editors read, nobody in the browser writes |
| `20261210000300_library_folders.sql` | `library_assets.folder` (`''` = top level; up to 4 levels, no empty or padded segments, ≤ 200 characters); imported assets filed by their KB folder (`source_path`) |
| `20261210000400_chat.sql` | Chat: `chat_conversations` (owner, title, preview, the conversation's frozen `system_prompt` and `model`, generated `search`), `chat_messages` (position, role, shown `content`, `api_messages` = the turn's Claude messages as JSON **text** so replay is byte-identical, `sources`, status `pending` / `complete` / `stopped` / `failed`, `usage`); owners read their own, nobody in the browser writes |
| `20261211000100_client_issues.sql` | Issue log: `client_issues` (ISS-001 … per client, status `open` / `in_progress` / `waiting_on_client` / `resolved` / `closed`, priority, labels from a fixed list, `due_on`, reporter, `resolved_at`), `client_issue_assignees`, `client_issue_comments`, `client_issue_attachments` (bucket `client-files`, `<client>/issues/<issue>/…`); `save_client_issue`; read with `can_read_client` (the client's viewers too), nobody in the browser writes |
| `20261211000200_client_events.sql` | Client calendar: `client_events` (kind, `starts_on` / `ends_on` ≤ 366 days, optional same-day `start_time` / `end_time` as wall-clock times, location, repeat `none` / `weekly` / `monthly` until ≤ 2 years); editors read |
| `20261211000300_client_activity.sql` | `client_activity` (actor, area task / issue / file / decision / event / build, snake-case `action`, `subject_id` + `subject_label` kept after deletes, `details` jsonb, `mentions uuid[]`, `shared_with_client`); editors read all, a client's viewers the shared lines |
| `20261211000400_user_accounts.sql` | `list_user_accounts(q, role, status, offset, limit)`: accounts with email and `last_sign_in_at` from `auth.users`, status active / invited, total; service role only |
| `20261211000500_issue_comment_files.sql` | `client_issue_attachments.comment_id` (a file sent in a comment; removed with it), comments may be files only; `add_client_issue_comment` (comment + claims its already-checked files in one transaction; `COMMENT_EMPTY`, `ATTACHMENT_NOT_FOUND`) |
| `20261211000600_task_start_dates.sql` | `client_tasks.starts_on` (the Gantt bar's start; a start never after the due date: `client_tasks_dates_check`); `save_client_task` takes `startsOn` (left out = kept) |
| `20261211000700_record_client_activity.sql` | `record_client_activity(actor, entries)`: all of a save's activity rows in one call, each a microsecond after the one before (one multi-row insert would share one `now()` and lose their order); service role only |
| `20261211000800_activity_for_person.sql` | `activity_for_person(user, client_ids, limit)`: Home's "Updates for you" (entries that mention the person or are about an issue they reported / are assigned to, not their own; `client_ids` null = every entry, a list = only shared entries of those clients), GIN index on `client_activity.mentions`, index on `client_issues.reported_by`; service role only |
| `20261214000200_client_accounts_customer_knowledge.sql` | Client accounts read customer-facing articles only: RLS "read articles" adds `audience = 'customer'` for non-editors; `search_knowledge` gains `p_customer_only` |
| `20261214000100_library_favorites.sql` | `library_favorites` (user, asset, created_at; one star per person and asset; gone with either): each person reads only their own, nobody in the browser writes |
| `20261215000100_subtasks.sql` | `client_tasks.parent_id`: a subtask of a main task (one level, same client, deleted with it; set when it is added, never changed); `save_client_task` takes `parentId`, positions count among main tasks or among siblings, `move_client_task` is for main tasks |
| `20261215000200_time_tracking.sql` | Time tracking: `time_entries`, `time_timers`, `client_hour_buckets`, `stop_time_timer`, `client_hours`, `time_report`; activity area `hours`. Hours go on main tasks only and a person's day holds 24 hours at most (triggers) |
| `20261215000300_subtask_numbers.sql` | Subtasks are numbered under their main task (T-002.1): `client_tasks.parent_number`, `number` unique among a client's main tasks or a main task's subtasks; existing subtasks and their activity labels renumbered; `save_client_task` |
| `20261215000400_approver_role.sql` | Role `approver` (alone: a new enum value can't be used in the transaction that adds it) |
| `20261215000500_timesheet_approvals.sql` | Timesheet approvals: `timesheets`, `time_entries.timesheet_id`, `submit_timesheet`, `list_timesheets`; a trigger refuses any change to the hours of a pending or approved week; `is_admin` / `is_editor` include `approver` |

| Table | Notes |
|---|---|
| `profiles` | role `viewer` / `editor` / `admin` / `approver`; created by `handle_new_user` (always viewer) |
| `products` | code, name, theme (ProductThemeOptions), `logo_url`, `milestone_template` jsonb |
| `clients` | slug, status, `product_ids`, owner |
| `collections` | ordered groups of articles; `client_id` null = shared |
| `articles` | `parent_id` (sub-articles within the collection, ordered by `position`), kind, audience (internal/customer), Markdown body, tags, status, `version`, generated `search` tsvector |
| `article_revisions` | snapshot per saved version (written by `save_article`) |
| `library_assets` | kind, `diagram` jsonb (reference architectures: views of nodes, edges, notes — @types/library/Diagram.ts; a node's `kind` = a `diagram_components` code), Markdown body, `url` (https), `code` + language, status, `search` tsvector, `folder` (browse folders, `utils/folders.ts`) |
| `library_favorites` | A person's starred library assets (`user_id`, `asset_id`); personal, read by their owner only |
| `diagram_components` | code (fixed), name, description, colour key, icon key, `image_url`, position; read by any signed-in user, written by the server only. Deleting a type leaves diagrams untouched: its nodes show a generic “Component” look |
| `knowledge_media` | uploaded images (private bucket, served by `/api/media/[id]`) |
| `kb_files` | product KB files as imported: `path` (unique per product), `sha256`, `size_bytes`, `content_kind` — server-only |
| `intake_questions` | key, section, type, options, required, product scope, position, active |
| `intake_rules` | kind gotcha/best_practice, match all/any, conditions jsonb, guidance, show_to_customer, linked article/asset ids |
| `intakes` | client, products in scope, `answers` jsonb, notes, status |
| `brds` | client, intake, audience, status draft/final, body, milestones jsonb |
| `api_keys` | sha256 `key_hash`, prefix, `all_clients`, AES-GCM `secret_ciphertext` (shown again via `server/security/secretBox`), revoked/last used, `owner_id` (personal key) — server-only (no RLS read) |
| `api_key_clients` | the clients a key reads besides shared knowledge — server-only |
| `client_members` | the clients a person is assigned to; a viewer reads shared knowledge + these clients' (`SessionUser.clientIds`, `utils/clientScope`) |
| `agent_instructions` | Agent (Copilot Studio / Claude) instructions per product: `client_id` null = the general layer (admins), otherwise a client's additional layer (editors); `version`; `agent_instruction_revisions` keeps every version (+ note) |
| `client_builds` | Numbered builds per client (`tag` v01, v02 …), product, summary, status `in_progress` / `delivered` / `superseded` (delivered and superseded builds are frozen) |
| `client_files` | A file in a client's folder: `build_id` (null = project level), relative `path` (safe segments only), generated `is_sync` (project `sync/…`: sync material), `current_version` + `current_version_id`, soft `deleted_at` |
| `client_file_versions` | Every upload: `storage_path` in bucket `client-files` (`<client>/project/…` or `<client>/builds/<tag>/…`, a new object per upload, never overwritten), size, sha256, content kind, note, warnings, `restored_from` |
| `client_decisions` | The decision log: `number` (D-001 …, per client), title, details, who, date, source, status `open` / `agreed` / `superseded` / `withdrawn`, optional build, `version`; `client_decision_revisions` keeps every version. Never deleted |
| `client_tasks` (+ `client_task_assignees`, `client_task_comments`) | The client task board: `number` (T-001; a subtask's counts under its main task, with `parent_number`: T-001.1), title, Markdown details, status column + `position`, kind, priority, `starts_on` + `due_on`, optional build; assignees are editors/admins; comments are plain text |
| `time_entries` | Hours per person, main task and day: whole minutes, note, `scoped` (draws from the client's bucket). No start or end time. A task with hours can't be deleted; entries outlive the person's account (`person_name`). Editors read everyone's |
| `timesheets` | A person's submitted week (its Monday): `pending` / `approved` / `returned` + note, who decided and when. No row = not submitted; withdrawing deletes it, every submission is a new row. Its entries carry `timesheet_id` and are locked while it is pending or approved |
| `time_timers` | The running timer, one per person |
| `client_hour_buckets` | Hours a client bought, a line per purchase; the bucket is their sum, used = all scoped hours ever logged |
| `client_issues` (+ `_assignees`, `_comments`, `_attachments`) | Issues the client and the team report: `number` (ISS-001), title, Markdown description, status, priority, `labels text[]`, `due_on`, `reported_by`; the client's viewers read and report them, change their own issue's title / description / labels / priority; status, due date and assignees are the team's |
| `client_events` | The client calendar's own events (task and issue due dates are added by the server, not stored) |
| `client_activity` | The client's activity log, written only by `recordActivity` |
| `audit_events`, `rate_limit_hits` | ops |

RLS: viewers read published shared collections/articles plus their own clients' (`can_read_client`), their own clients,
products and questions — no library; editors read every client, the library, drafts, revisions, rules, intakes, BRDs;
admins read the audit log. No browser-role writes anywhere. Permissions `library.read` / `clients.read` / `chat.use` are editor+; `issues.use` is every role (viewers: their own clients' issues, shown at `/issues`).

| SQL function | What |
|---|---|
| `save_article(id, fields, saved_by, expected_version)` | Update + revision snapshot in one transaction; `ARTICLE_CHANGED` on a stale version |
| `search_knowledge(q, client, product, types, include_drafts, limit)` | Ranked FTS over articles + assets with `ts_headline` snippets; client scope = that client + shared |
| `hit_rate_limit(key, window, max)` | Fixed-window counter |
| `save_agent_instructions(product, client, body, note, saved_by, expected_version)` | Creates/updates one instructions layer + revision; `INSTRUCTIONS_CHANGED` on a stale version |
| `add_client_file_version(client, build, path, storage_path, …, restored_from, uploaded_by)` | Creates the file on first upload, adds a version and makes it current (also restores and un-deletes); `BUILD_NOT_FOUND`, `BUILD_FROZEN` |
| `save_client_decision(client, decision, fields, saved_by, expected_version)` | New decision (next number, client row locked) or change + revision; `DECISION_NOT_FOUND`, `DECISION_CHANGED` |
| `save_client_task(client, task, fields, assignee_ids, saved_by)` / `move_client_task(client, task, status, index, moved_by)` | New task (next number, client row locked) or change, assignees set exactly; a move renumbers the landing and the left column 0, 1, 2 …; `TASK_NOT_FOUND` |
| `stop_time_timer(user, person_name, spent_on)` | Turns the timer into an entry on the person's own date (1 minute at least; `TIMER_TOO_LONG` after 24 hours) |
| `client_hours(client?)` / `time_report(from, to, client, user)` | Bucket, scoped and other minutes per client, all time / a period's totals by day, client, task and person as jsonb (any argument null = all) |
| `start_chat_turn(conversation, owner, question)` | Adds the question + a pending answer at the next positions (conversation locked); `CONVERSATION_NOT_FOUND`, `CHAT_BUSY` (an answer still running; one pending for over 10 minutes is marked failed) |
| `save_client_issue(client, issue, fields, assignee_ids, saved_by)` | New issue (next number, client row locked) or change; labels de-duplicated, `resolved_at` set / cleared with the status; assignees replaced (null keeps them); `CLIENT_NOT_FOUND`, `ISSUE_NOT_FOUND` |
| `add_client_issue_comment(issue, author, body, attachment_ids)` | Adds an issue comment and makes the author's unclaimed uploads on that issue its files; `COMMENT_EMPTY`, `ATTACHMENT_NOT_FOUND` |
| `list_user_accounts(q, role, status, offset, limit)` | Users & roles table: name / email search, role and status filters, `last_sign_in_at`, `total` |
| `record_client_activity(actor, entries jsonb)` | Several activity rows in one call, in the order given (`recordActivity` with an array) |
| `activity_for_person(user, client_ids, limit)` | "Updates for you": mentions + activity on the person's reported / assigned issues, newest first, own actions left out, viewer scope = shared lines of their clients (`getMyUpdates`) |

---

## 4. Server layer

| Folder | Main exports |
|---|---|
| `actions/auth` | `getCurrentUser` (applies **View as** for administrators: `@types/auth/ViewAs`, cookie `athena-view-as`), `requireUser`, `assertPermission`, `requirePagePermission`, sign in/out (sign-out ends a View as), password reset, `sendSignInLink` (magic link, existing accounts only). No self sign-up. `viewAs.ts`: `startViewAs` / `stopViewAs` (`PUT`/`DELETE /api/me/view-as`, audited `view_as.started` / `view_as.stopped`) |
| `actions/users` | `getUsers` (`list_user_accounts`: status, last sign-in), `getRoleSummaries` (role cards), `getPeople`, `setUserRole`, `inviteUser` (emailed invitation or admin-set password), `sendUserSignInLink`, `deleteUserAccount`, `getMyProfile`, `updateProfile` |
| `actions/products` | `getProducts` (cached), `createProduct`, `updateProduct`, `knownProductIds`, `parseMilestones` |
| `actions/clients` | `getClients`, `getClientOptions`, `getClient(id, viewer)` (counts, one query each, all at once with `allInOrder`: articles, assets, intakes, BRDs, `openTasks`, `overdue` = tasks not done + open issues due before the server's today, `openIssues`, `nextEvent` = first occurrence from today via `nextOccurrence`; 0 / null for what the viewer can't read), `createClient`, `updateClient`, `deleteClient`, `assertClientExists` |
| `actions/knowledge` | collections CRUD + `arrangeCollection` (sub-article tree); `getArticles`, `getArticleView`, `getArticleEditor`, `createArticle`, `saveArticle`, `setArticleStatus`, `publishCollection` ("Publish all", administrators: the collection + its drafts that pass the checklist; the rest returned with the reason; audited), `deleteArticle`, revisions + restore; `searchKnowledge`. Locked collections (imported KBs): writes need `settings.manage` (`assertUnlocked`). `kbImport.ts`: `importKbFile` (one file: article / script / skipped; drafts; re-import = new version; secrets refused), `findKbSourceHref`. `kbFiles.ts`: `prepareKbFilesImport` / `commitKbFilesImport` (the whole KB's files: upload links for new content, bytes read back and checked by `inspectUpload`, missing files removed in one `replace_kb_files` call, audited), `agentGetKbManifest` (personal keys: every file + 15-minute signed links + revision) |
| `actions/library` | `getAssets`, `getAsset`, `getAssetEditor`, `createAsset`, `saveAsset`, `deleteAsset` (imported scripts — `source_path` set — need `settings.manage`), `moveAsset` (folder only; `INVALID_FOLDER`); `favorites.ts`: `getFavoriteAssetIds`, `setAssetFavorite` (`library.read`; the person's own stars only; an asset they can't see is 404; `GET /api/assets/favorites`, `PUT`/`DELETE /api/assets/[id]/favorite`) |
| `actions/diagramComponents` | `getDiagramComponents` (cached), `createDiagramComponent`, `updateDiagramComponent`, `deleteDiagramComponent` (knowledge.manage, audited) |
| `actions/intake` | questions + rules admin CRUD (with key/usage safeguards), `getIntakes`, `getIntakeEditor`, `createIntake`, `saveIntake`, `deleteIntake` |
| `actions/brds` | `getBrds`, `getBrd`, `generateBrds` (draft overwrite, finals kept), `saveBrd`, `deleteBrd` |
| `actions/integrations` | `createApiKey`, `listApiKeys`, `updateApiKey` (not personal keys), `revealApiKey`, `revokeApiKey`; personal keys: `listMyApiKeys`, `createMyApiKey` (≤ 5 active, shown once), `revokeMyApiKey`; `agent.ts`: `agentSearch`, `agentGetArticle`, `agentGetAsset`, `agentListClients`, `resolveAgentClient`, `resolveProductFilter` (personal keys also read drafts); `workspace.ts`: `agentGetWorkspaceContext`, `agentListWorkspaceFiles`, `agentGetFileDownload` |
| `actions/reports` | `getHomeOverview` (one resource for Home: counts, recent articles / clients / BRDs; the team: `myWork` and `companyWork` (Home's Me / Company switch), `comingUp`; client accounts: `issueCounts`; `today` from the server). `home.ts`: `getWork(today, userId | null)` (open tasks and issues assigned to the person — `!inner` on the assignee tables — or, with null, every client's with their assignees; totals and overdue are counted, the first 8 due are listed), `getComingUp` (every client's events + open due dates, next 7 days), `getIssueCounts` (client accounts' issues by status, resolved in 30 days) |
| `actions/instructions` | `getInstructionsLayers`, `saveInstructions` (general: `settings.manage`, client: `clients.manage`), `getInstructionsRevisions`, `restoreInstructionsRevision` (audited) |
| `actions/clientFiles` | `getClientWorkspaceFiles`, `createBuild`, `updateBuild`, `deleteBuild` (in progress only), `prepareClientFileUpload` / `confirmClientFileUpload` (server-chosen path, bytes read back and checked by `inspectUpload`, refused uploads removed), `getClientFileVersions`, `getClientFileDownload` (signed attachment URL; sync downloads audited), `getClientFilePreview` (current version's text for the preview dialog: Markdown / HTML / text ≤ 3 MB; sync reads audited), `moveClientFile` (another folder of the same build or project folder; `checkFileFolder` + `checkFileLocation`; `FILE_EXISTS`; frozen builds refused; audited `client_file.moved`), `restoreClientFileVersion`, `deleteClientFile` (soft, or `permanent`), `undeleteClientFile` |
| `actions/decisions` | `getClientDecisions`, `saveClientDecision`, `getDecisionRevisions`, `restoreDecisionRevision` |
| `actions/tasks` | `getClientTasks`, `saveClientTask` (build must be the client's, assignees editors/admins; client, references and the old task read together with `allInOrder`), `moveClientTask` (returns the board), `deleteClientTask` (audited), `getTaskComments`, `addTaskComment`, `deleteTaskComment` (author or administrator). Saves, moves and comments write their activity after the response (`recordActivityAfterResponse`: the board never reads it back). A subtask is a task with `parentId`; a task with logged hours can’t be deleted (`TASK_HAS_TIME`) |
| `actions/issues` | `issues.use`; viewers only inside `user.clientIds` (others get 404). `getIssues` (view open / resolved / all, `ISS-12` or title search), `getIssue`, `reportIssue` (rate-limited), `updateIssue` (team: everything; the reporter: title, description, labels, priority — `TEAM_ONLY_ISSUE_FIELDS` refused), `deleteIssue` (`clients.manage`, audited, files removed), `getIssueClients`, `getIssuePeople` (team + the client's people, for @mentions), comments (add rate-limited, with the ids of files just uploaded `forComment`; delete: author or administrator, its stored files removed), attachments (`prepareIssueAttachment` → signed upload → `confirmIssueAttachment`: bytes read back, size and `inspectUpload` checks, HAR refused; download via signed URL; delete: uploader or team), `getIssueActivity`. Sub-resources (comments, files, people, history) check access with `assertIssueAccess` (the issue's own row: same scope rule, same 404) and read their data alongside it; only the issue itself and saves use the full `loadIssue`. Comments carry a `previewUrl` per screenshot (signed in one `createSignedUrls` call after the check; `ISSUE_FILE_PREVIEW_SECONDS`). Issue activity is written before the response (the page reads it back), all of a save's entries in one call |
| `actions/events` | `getClientCalendar` (events + task and issue due dates), `createClientEvent`, `updateClientEvent`, `deleteClientEvent` (`clients.manage`) |
| `actions/activity` | `recordActivity(actor, input \| input[])` (never throws; an array = one call via `record_client_activity`; called by tasks, issues, client files / builds, decisions, events), `recordActivityAfterResponse(actor, entries \| () => entries)` (Next's `after()`: for pages that don't read the log back straight away), `getClientActivity` (pages of 50 by `before`, areas, mentioned-only), `getSubjectActivity` (one task or issue), `getMyUpdates` (Home's "Updates for you" via `activity_for_person`, 8 latest, `GET /api/me/activity`) |
| `actions/workload` | `getTeamWorkload` (`clients.read`): every client's tasks and issues, not done or finished in the last 90 days, with the people they can be assigned to |
| `actions/time` | `index.ts` (`time.track`): `getTimeWeek` (own entries), `getTimeTasks` (main tasks to log on), add / update / delete an entry (own; an administrator anyone's, audited), the timer. `report.ts` (`clients.read`): `getTimeReport`, `getTimeEntries`, `exportTime` (xlsx / csv). `timesheets.ts`: `submitTimesheet`, `withdrawTimesheet` (own, while pending), `getTimesheets`, `getTimesheetDetail`, `decideTimesheet` (`time.approve`; audited). `hours.ts`: `getClientHours`, `getClientHoursDetail`, `saveHourBucket`, `deleteHourBucket` (`clients.manage`; audited + activity). Dates come from the browser: the server doesn't know the person's time zone |
| `actions/chat` | The Chat page (`chat.use`: editors + admins). `index.ts`: `getChatConversations` (search), `getChatConversation`, `deleteChatConversation`, `createChatConversation`, `startChatTurn`, `loadChatHistory`, `finishChatTurn` (owner only; others get 404). `prompt.ts`: `composeChatSystemPrompt` (frozen per conversation). `tools.ts`: `CHAT_TOOLS` (never rename or reorder: saved history replays against them), `runChatTool` (runs as the person through the agent API actions with personal-key scope; drafts included; sync-file reads audited; 60k-character results). `agent.ts`: `prepareChatTurn`, `streamChatTurn` (streaming tool loop, ≤ 12 rounds then an answer without tools; refusal, cut-off tool calls, mid-answer fallback and Stop handled; saves the turn) |
| `actions/media` | image library, prepare/confirm upload (byte check), `getMediaViewUrl` |
| `actions/audit`, `actions/theme` | `recordAudit` (pass the `SessionUser` where a personal key can act: `details.apiKeyId` is added), `getAuditEvents`; theme cookie |
| `security/` | `rateLimit.ts` (`enforceRateLimit`, `LIMITS`), `agentAuth.ts` (`authenticateAgent`; a personal key resolves to `owner: SessionUser` with `apiKeyId`, refused once the owner lacks `clients.manage`), `secretBox.ts` (AES-GCM for API key secrets) |
| `observability/reportError.ts` | `reportError(error, context)` → one structured log line + reference id; optional `ERROR_WEBHOOK_URL` (no personal data) |
| `routes/api/` | `apiHandler`, `apiAuthHandler`, `agentHandler`, `agentWorkspaceHandler` (personal keys only, resolves `[client]` slug/id, runs as the owner), `readJsonBody`, `readId`, `readQuery` |
| `integrations/claude.ts` | `claudeClient()` (Anthropic SDK; `CHAT_NOT_CONFIGURED` without `ANTHROPIC_API_KEY`), `chatModel()` (`CHAT_MODEL`, default `claude-opus-5-5`), `isChatConfigured()` |
| `integrations/openapi.ts` | Swagger 2.0 document for Copilot Studio (published knowledge only; the workspace endpoints describe themselves at the end of `GET /api/v1/clients/{client}/context`) |

---

## 5. Pure logic (`utils/`, unit-tested)

| File | Purpose |
|---|---|
| `lessonDoc.ts` | TipTap document ⇄ Markdown for every editor feature (round-trip tested) |
| `markdownEditing.ts`, `media.ts` | Markdown toolbar edits; videos (YouTube/Vimeo), images, callouts, reading stats; `isInternalImage` / `imageHost` (only this app's own images load in outside text) |
| `articleValidation.ts` | `getPublishIssues`, `splitByPublishReadiness` ("Publish all"), `getOutline` (“In this article”: Heading/Subheading = ##/###), `headingId` (same ids as `shared/markdown/rehypeHeadingIds`) |
| `articleTree.ts` | Sub-article tree: `buildTree`, `flattenTree`, `outlineNumbers` (1, 1.1, 1.2…), `ancestorsOf`, `filterTree`, moves (`moveUp`/`moveDown`/`indent`/`outdent`), `validateArrangement` |
| `diagram.ts` | build sequence, diagram editing helpers, `componentResolver`, `diagramToMarkdown` (Download brief + agent API), export helpers (`pdfText`, `exportImageSize`, `markdownToPlainText`), GL planning starter template |
| `intakeRules.ts` | `evaluateRules`, `evaluateCondition`, `visibleQuestions`, `groupBySection`, `missingRequired`, `formatAnswer` |
| `intakeRuleEditing.ts` | operators per question type, readable "IF … THEN" text, answer clean-up |
| `brd.ts` | `buildBrd(input, audience)`, `buildMilestones`, `composeBrdMarkdown` (customer BRD never contains gotchas, internal articles or notes) |
| `apiKeys.ts` | key format, header parsing, `absolutizeMarkdownLinks` |
| `clientFiles.ts` | Client folder rules: `normalizeFilePath`, `checkFileLocation` (build: scripts/ pbip/ docs/ tests/ or top level; project: docs/ sync/; HAR only in sync/; no cache.abf / localSettings.json), `nextBuildTag`, `clientFileStoragePath`, `toSafeSegment`, `formatBytes`, `filePreviewKind` (markdown / html / text / image, or download only), `checkFileFolder` / `fileFolderChoices` (where a file may be moved), `foldersInside` (a folder's subfolders with file count and size; standard folders shown when empty), `fileCountLabel`; upload checks: `scanForSecrets` (passwords, keys, tokens; placeholders ignored; never returns values), `readZipEntries`, `inspectUpload` (text and zipped text; server passes `inflate`) |
| `decisionLog.ts` | `decisionCode` (D-001), `composeDecisionLogMarkdown` (decision_log.md export) |
| `folders.ts` | Slash-separated folders (library assets, client files): `normalizeFolder` (`MAX_FOLDER_DEPTH` 4), `parentFolderOf`, `folderName`, `folderTrail` (breadcrumb), `isInFolder`, `subFolders` (with counts), `allFolders`, `importedFolderOf` |
| `taskBoard.ts` | `taskCode` (T-001, T-001.1), `taskColumns`, `moveTask` (the server's move, applied first in the browser), `dropIndex`, `taskAssignees` + `tasksAssignedTo` (the assignee filter), `boardIndex` (a move on a filtered board in the whole column's terms), `subtasksOf`, `subtaskProgress`, `taskInput` (a task as its save input). Columns hold main tasks only |
| `gantt.ts` | The tasks' Gantt view (weeks start Monday): `taskSpan` (start → due; due only = milestone), `ganttRange`, `monthCells` / `weekCells` (ISO weeks, `isoWeek`), `spanDays`, `workingDays`, `dragSpan` (move / stretch an end), `datesAfterDrag`, `scheduleProgress` (how far through its window today is), `ganttRows` (main tasks with their subtasks under them, folded or not; a main task without dates spans its subtasks) |
| `issues.ts` | `issueCode` (ISS-001), `isIssueOpen`, `isOverdue` |
| `mentions.ts` | @mentions in comments: `findMentions` (who was mentioned, longest name first), `splitMentions` (for `MentionText`), `mentionQueryAt`, `suggestPeople`, `insertMention` |
| `calendar.ts` | The calendar's maths (weeks start Sunday): `viewRange`, `shiftAnchor`, `viewTitle`, `monthGrid`, `weekOf`, `occurrences` (weekly / monthly repeats; a month without the day is skipped), `nextOccurrence` (the first starting today or later: the client's Next event tile), `layoutWeek` (bars in lanes, `continuesBefore/After`), `hiddenPerDay` ("+n more"), `layoutDay` (overlapping timed events side by side), `shortTime`, `timeRange` |
| `workload.ts` | `taskStage`, `issueStage` (both onto To do / In progress / In review / Done), `buildWorkload` (one card per person + Unassigned; overdue; `percentDone` rounded down) |
| `timeTracking.ts` | Hours as text (`parseHours` "7.5" / "7:30", `formatHours`, `hoursLabel`), the week (`timesheetRows`, `entriesByDay`, `placeEntry`), `bucketState` (low from 80 %), report periods and chart bins |
| `spreadsheet.ts` / `timeExport.ts` | `toCsv` (BOM, formula-injection guard), `toXlsx` (fflate) from plain `Sheet`s / the hours report's sheets and file name |
| `activity.ts` | `commentExcerpt`, `groupActivityByDay` (Today / Yesterday / "Sunday, 6 December") |
| `workspaceContext.ts` | `composeWorkspaceContextMarkdown` (instructions general → client, builds, latest build files, project files, decision log, API help), `latestBuild`, `demoteHeadings` (code-fence aware) |
| `home.ts` | Home: `sortMyWork` (due first, undated last), `comingUp` (event occurrences + due dates over `COMING_UP_DAYS`, by day: all day, timed, due), `RESOLVED_WINDOW_DAYS` |
| `productCards.ts` | Built-in product card illustrations (`public/product-cards/<key>.png`, from `src/<key>.svg`): `PRODUCT_CARD_IMAGES`, `productCardImage` (picked → the code's own → an older link → initials), `isBuiltInCardImage` (allowed in `ProductSchema.logoUrl`) |
| `chat.ts` | Chat plumbing: `chatTitleOf`, `truncateForModel`, `answerTextOf`, `withoutDeclinedAttempt` (fallback), `mergeSources`, `readNdjson` (stream lines), `addUsage` |
| `claudeCodeSetup.ts` | The client page's Claude Code panel: `composeSetupScript` (PowerShell: write CLAUDE.md and kb_sync.py, sync kb/ from the hub, open VS Code; a kb/ not from the hub is moved aside; single-quoted paths, names kept on one line), `composeClaudeMd` (the hub is the only source), `composeKbSyncScript` (kb_sync.py: stdlib Python, only changed files, SHA-256 checked, local edits put back, revision in kb/.hub_manifest.json), `composeClaudeCodePrompts` (the build loop, in order). Never holds a key |
| `kbFiles.ts` | KB files as imported: `kbFileProblem`, `kbFileStoragePath`, `planKbImport` (added / changed / removed / unchanged), `kbRevisionSource` + `shortKbRevision` (the KB revision builds record) |
| `kbImport.ts` | KB import rules: `classifyKbFile` (Markdown → article, scripts → library, size limits), `parseKbMarkdown` (front matter / heading title, prose summary, kind), `parseKbScript`, `rewriteKbLinks` → `kbSourceHref`, `kbFolderChain` / `kbFolderDraft` (folders = table of contents), `kbTags` |
| `urlParams.ts` | View choices in the address: `withSearchParams` (the next URL from the current query + changes; other params kept, defaults dropped), `readChoice` (a param's value if allowed, else the fallback). Used through `hooks/useUrlChoice` |
| `promises.ts` | `allInOrder` (independent reads at once; the error thrown is the earliest step's, as if run in sequence), `reuseSignedLink` (keep a signed link already shown while it has time left, so a refetch doesn't reload images) |
| `clientScope.ts` | `ClientScope` (`null` = every client), `inClientScope`, `clientScopeFilter`, `searchClientIds` — viewer and API-key client scoping |
| `returnTo.ts` | `isSafeReturnPath` / `safeReturnPath` (post-sign-in redirects, no open redirects: control characters, whitespace and `\` refused, and the path must still resolve to this site) |
| `queryRoute.ts` | pathname → active navigation key (longest prefix) |
| `classNames.ts`, `focus.ts`, `applyThemeSchema.ts`, `setThemeMode.ts` | class merging (classnames + tailwind-merge), moving focus, runtime theme |
| `tags.ts`, `slugs.ts`, `ids.ts`, `dates.ts`, `fileTypes.ts`, `errors.ts`, `parse.ts` | plumbing |

Hooks (`utils/hooks/`): `useSession` (`can(permission)`), `useSyncResource` (SWR → store, before paint),
`useServerFirstLoad` (a page's server first load: shown, not refetched on mount, then cached), `useUnsavedChangesGuard`,
`useDebouncedValue`, `useMediaQuery` (e.g. docking the knowledge quick view at `xl`), `useUrlChoice` (a view choice kept in the URL with `history.replaceState`; `writeSearchParams` for handlers), `useFullScreen`, `useDiagramComponents`, `useBreadcrumbs`, `useNavigation`, `useTheme`,
`usePageCanvas` (`useMutedCanvas()`: the content pane turns grey while the page is mounted; cards sit on it),
`useToday` (the person's own date; the server's in the first render, so it hydrates).

---

## 6. Client layer

| Services (`services/`) | Stores (`stores/`) |
|---|---|
| `knowledge` (articles, collections, revisions, search), `library`, `clients` (+ products, people), `intake`, `brds`, `integrations`, `home`, `media` (`uploadImage`), `users`, `misc` (auth), `instructions`, `clientFiles` (`uploadClientFile`: prepare → PUT to signed URL → confirm; `useSWRClientFilePreview`), `decisions`, `tasks` (board, move, comments), `chat` (conversations; `streamChatMessage` over `api.streamNdjson`), `issues` (list, issue, comments, `uploadIssueAttachment`, activity, people, clients), `events` (client calendar), `activity` (`useSWRClientActivity`: infinite pages; `useSWRMyUpdates`: Home's updates), `workload`, `time` (own week, timer, reports, buckets; `isTimeKey` for refreshing them) | `AppStores` (products, article editor/view, collection, clients, home), `LibraryStores` (+ `useDiagramComponentsStore`, `useAssetFavoritesStore`: starred asset ids via `AssetFavoritesSWRProvider`, wrapped around anything showing asset tiles or rows; the query's `favorites` = the Favorites tab), `IntakeStores`, `BrdStores`, `SettingsStores` (products admin, API keys), `AdminStores` (users + status filter, role summaries, audit), `IssueStores` (one issue, keyed), `NavSectionsStore` (collapsed side-nav sections), `ClaudeCodeSetupStore` (this laptop's working folder root, browser only), `KnowledgeTocStore` |

| Components | Contents |
|---|---|
| `ui/` | Ecme primitives |
| `shared/` | `editor/MarkdownBodyEditor` (+ visual TipTap editor, Markdown toolbar, image/video dialogs), `MarkdownContent` (+ `markdown/` remark/rehype plugins; `lineBreaks` shows single line breaks as typed, used by decision details; `images="internal"` for text the team doesn't write — Chat answers, issue descriptions — shows outside images as a link naming the host instead of loading them), `DocumentOutline` (“In this article”), `ProductLogo`, `PublishChecklist`, `KnowledgeTags`, `MilestonesEditor`, `PageHeader`, `EmptyState`, `ErrorState`, `Loading`, `PageSkeleton` (route `loading.tsx`), `ConfirmDialog` (an icon for success / warning / danger only), `StatTile` (optional pastel `tone`), `HeroBackdrop` (decorative banner glow/tiles, reduced-motion aware), `ClientsPicker` (multi-select clients), `UserAvatar`, `SetupRequired` (missing Supabase env), `VersionHistoryDialog` (generic version list + restore, used by instructions, decisions and files), `MoveToFolderDialog` (pick or create a folder; caller passes the rules via `check`), `FolderTile` + `BrowserTile` (a folder or file tile in a file browser: lifts on hover, click to open, optional badge and “…” action), `AvatarStack` (overlapping avatars + “+n”), `CommentThread` (comments with @mentions, used by tasks and issues; with `files`, screenshots are pasted, dropped or picked into the box, previewed before sending and shown as thumbnails that open large), `MentionTextarea` (textarea with an @ suggestion list), `MentionText` (a comment with mentions highlighted) |
| `template/` | App shell: side nav (collapsible sections; collapsed = `NavRail`, icon + `shortTitle` from `navigation.config`), header search (→ `/knowledge?q=`), user menu (administrators: “View as…” after Copilot integration → `auth/ViewAsDialog`), theme toggle; `PostLoginLayout` puts `auth/ViewAsBanner` above the header while viewing as someone (who, signed in as, Change, Stop viewing as); `Theme/EmotionRegistry` (root layout) puts react-select's styles in the server's HTML ahead of the content, so a streamed page with a `Select` hydrates cleanly |
| `welcome/`, `profile/` | Public home page for signed-out visitors (+ `HeroPreview`); the profile page (+ `PersonalApiKeysCard`: Claude Code keys, shown once, with setup commands) |
| `knowledge/` | `browse/` (the hero search, then: with `?q=` filters + `SearchResults`; otherwise `RecentDocuments` (the 4 latest as cards with a page preview) and "All documents" — `KnowledgeDocuments`: collections as folders that open in place to their article tree, plus articles in no collection, as a table (`?view=grid` for tiles, `?sort=name`), filters, a row click or the eye opens `ArticleQuickView` (docked beside the list at `xl` — the table goes `compact`: Product and Type move under the name, long names truncate — a right `Drawer` below), Open / Edit in the row's "…"; `ProductCards`: built-in images, no upload), `collection/` (CollectionTree: outline-numbered, collapsed until opened; administrators get "Publish all"), `reader/` (ArticleReader + ArticleToc: Learn-style tree with filter, In this section, outline; on the muted canvas the contents, article and outline are three cards), `editor/` |
| `library/` | browse (`LibraryClientPage`: header, a search card with product/client filters and a grid/list switch, kind tabs with counts; the folder and view live in the URL (`?folder=&view=list`); any search or product/client filter shows a flat list with folder paths; picking a tab (even the open one, `TabNav onPick`) returns to the top level; a Favorites tab beside All (a flat set like search results); at the top level, under the tabs, two `AssetTileShelf`s drawn like the loose assets (a `TileSectionToggle` line + file tiles, 8 at most): Favorites (See all → the tab) and Recently updated (hidden while the kind holds 8 or fewer). `AssetFolderView`: breadcrumb, folder tiles or one list (`view`); at the top level, assets filed nowhere wait behind a collapsed “n assets not in a folder” line; New folder; an asset's “…” menu (open, move); `AssetRow` is the list row; used by the Library page and the client's Library tab. `AssetFileTile`: an asset in the grid as a file-explorer icon (large `AssetTypeIcon` + the name, a dot when not published, a `FavoriteButton` star top left, the “…” menu on hover/focus) in `ASSET_TILE_GRID`; `AssetRow` carries the star too; resting on it or focusing it opens a details tooltip (summary, type, product, client, folder, diagram, status, updated). `AssetTypeIcon` / `assetFileType`: an asset drawn as a `FileTypeIcon` page — its snippet's language (SQL, DAX, M, PY, PS1, JSON…) or, without one, its kind's glyph and colour), reader (`AssetReader`: on the grey canvas, a white card with Print / Edit beside the tags and the details card right beside it; the section heading hides when the instructions open with their own), reader extras (code snippet with copy, AssetDiagram), editor (+ `editor/diagram/`: palette, inspector, notes, `DiagramComponentsDialog`), `diagram/` (React Flow canvas, loaded client-only; `DiagramDownloadMenu` + `downloadDiagram`: PNG / JPG / PDF via html-to-image and jsPDF, loaded on demand) |
| `clients/` | list, detail (overview/edit/delete; the tiles above the tabs: Open tasks, Overdue (rose tone when > 0), Open issues, Next event, each opening its tab; the tasks and calendar tabs recount them (`getClientState(id).refresh()`) after a change; `ClientOverview`: summary, account notes, the 5 latest activity entries by day (`ActivityTimeline`, See all → Activity), and a "Get started" panel (add a task, start an intake, set up Claude Code via `onClaudeCode`) when there are no notes and hardly any activity; tab view choices in the URL: `?tasks=gantt`, `?who=me|<id>`, `?cal=week`, `?state=resolved`, `?files=list`, kept across tab switches; every section, the edit form and ClaudeCodeDialog load on demand through `lazyClientSections` (`next/dynamic`), and hovering or focusing a tab preloads its code; `ClientSectionNav`: the tabs in groups — Overview · Work (tasks, issues, calendar, activity) · Delivery (instructions, decision log, builds & files) · Requirements (intakes, BRDs) · Resources (knowledge, library) — with the open group's sections as pills), `tabs/` (tasks, issues, time, calendar, activity, instructions, intakes, BRDs, decision log, builds & files, knowledge, library), `calendar/` (MonthView: weeks with event bars in 3 lanes + “+n more”; TimeGridView: week / day with an all-day row and a 24-hour grid; CalendarChip; EventDialog; `calendarItems` turns events + due dates into occurrences), `tasks/` (the Tasks tab switches Board / Gantt. TaskBoard: four columns, native drag and drop with a drop line, and a card "…" menu (Open, Move to …: the keyboard way); an assignee filter (Everyone / Me / a person) for Board and Gantt; TaskGantt: task list + timeline (week / month / quarter, Today, Fit, show done), solid gradient bars in the status colour (`others/_gantt.css`) with a thin line for the elapsed part, the title inside when it fits, an overdue task trailing a dashed red line to today and an “nd late” chip, milestones as diamonds, the hovered row lit on both sides, drag to move or stretch (saved at once, put back on failure), unscheduled tasks scheduled by clicking a day; GanttTaskCard: the details card a bar opens; TaskDialog: fields (start and due dates) + TaskComments), `workspace/` (the Builds & files tab is a file manager: the top shows RecentFiles (the latest uploads as tiles) and Project files + each build as folders; inside one, a breadcrumb, then FileBrowser: Folders and Files as tiles (grid) or ClientFileTable (list), folders open by clicking; FileTypeIcon: a coloured page with a folded corner marked PDF / SQL / a glyph (`text-file-*` tokens; by `path`, or a caller's `type`; sizes sm / md / lg; also used by the library and issues); FileActionsMenu: a file's “…” menu (open, download, versions, new version, move, delete); FileTypeIcon; FilePreviewDialog: Markdown rendered, HTML in a scripts-only sandboxed iframe, text, images, browser full screen; UploadFilesDialog (defaults to the folder being browsed; a deleted file's toast offers Undo), BuildDialog, FileVersionsDialog, DecisionDialog, ClaudeCodeDialog: the header's "Claude Code" button for editors — key status, working-folder setup script, step prompts) |
| `instructions/` | `InstructionsEditor` (one layer, versioned, history), `ProductInstructions` (general layer, or a client's on top of it), `ProductSwitcher` |
| `intakes/` | list, new intake, `editor/` (questions by section, live guidance panel, generate BRDs) |
| `brds/` | list, document view (print/download/copy), editor (body + milestones, regenerate) |
| `admin/` | users (`RoleCards`: the four roles with counts and faces, filter the accounts table; accounts: status, last signed in, role, clients), audit, products, intake (questions + rules), integrations (API keys + Copilot setup guide), instructions (general agent instructions per product) |
| `home/` | home overview (client accounts: `HomeIssueTiles` → `/issues?state=waiting|in_progress|resolved`, open issues + updates, products, customer articles; the team: a Me / Company switch (`?scope=company`, `HOME_SCOPES`) over the figures (open tasks, open issues, overdue, drafts, clients) and `HomeMyWorkCard` (“My work” or “Company work” with assignees, Unassigned in amber), updates, `HomeComingUpCard`, then (everyone) Browse by product (`ProductCards`, built-in images), recent articles, quick actions (article, asset, issue, Chat, client, intake), clients, BRDs; no library on Home); `HomeUpdatesCard` ("Updates for you": `ActivityTimeline` by day; client users beside their issues, the team at the top of the side column), `HomeOpenIssuesCard` (client users: `IssueList` of their clients' open issues + Report an issue) |
| `issues/` | `IssuesClientPage` + `IssueList` (search, client filter, open / waiting / in progress / resolved / all (`?state=`); refresh every list with `mutate(isIssueListKey)`), `ReportIssueDialog` (no one is notified: the toast says where the issue is; `notifyReported` replaces it, e.g. the client's Issues tab stays put and links "Open ISS-00x"), `IssueClientPage` (the issue: fields, description, comments with screenshots, Activity), `IssueAttachments` (the issue's own older files; hidden when none), `IssueTags`, `IssueSWRProvider` |
| `activity/` | `ActivityTimeline` (on `ui/Timeline`, optionally by day) + `ActivityItem` (one sentence per area and action, comment excerpts in a quote box; issues link to their page, tasks to the client's Tasks tab; `clientName` shown when set) |
| `workload/` | `WorkloadClientPage` (filters, totals, chart, person cards), `WorkloadChart` (a not done + done bar per person), `PersonWorkloadCard` (progress ring, stage bar, the items) |
| `time/` | `TimeClientPage` (`?view=` timesheet / tracker / reports / approvals, `?week=`): `TimesheetView` + `HoursCell` (saves as a cell is left), `TrackerView` + `TimerBar`, `HoursReport` (filters in the URL, `HoursCharts`, `EntriesTable`, `ExportHours`; also the client page's Time tab, with `ClientBucketCard`), `SubmitTimesheet` + `TimesheetNotice` (the week's approval), `ApprovalsView` + `ReviewTimesheetDialog` (`TimesheetSummary`) for approvers, `BucketMeter`, `TaskPicker`, `EntryDialog`. `useTimeChanges` saves entries and updates every view |
| `chat/` | `ChatClientPage` (conversation + history panel; streams the answer, Stop, URL becomes `/chat/[id]`), `ChatWelcome` (greeting + suggestions), `ChatMessageList` (Markdown answers, sources, copy), `ChatComposer` (Enter sends), `ChatHistoryPanel` (search, New chat, delete) |

### Pages (`app/(portal)`)
`/` home · `/knowledge` · `/knowledge/collections/[id]` · `/knowledge/articles/[id]` (+ `/edit`) · `/library` ·
`/library/[id]` (+ `/edit`) · `/clients` · `/clients/[id]?tab=` (overview, tasks, issues, time, calendar, activity, instructions, intakes, brds, decisions, files, knowledge, library) · `/issues` (+ `/issues/[id]`; viewers too) · `/workload` · `/time?view=` · `/intakes` · `/intakes/[id]` · `/brds` ·
`/brds/[id]` (+ `/edit`) · `/chat` (+ `/chat/[id]`) · `/profile` (+ Claude Code keys for editors) · `/knowledge/source/[product]/[...path]` (imported-KB link → article/script) · `/admin/users` · `/admin/products` · `/admin/intake` · `/admin/integrations` · `/admin/instructions` ·
`/admin/audit`. Public: `/` for signed-out visitors (proxy rewrite to `/welcome`), `/login`, `/forgot-password`, `/reset-password`, `/privacy`.

---

## 7. Styling

```
assets/styles/
├── app.css         manifest
├── tailwind/       _tokens.css (colour variables, light + .dark; dark = KINETIQ violet-navy; primary-solid for fills), _base.css
├── components/     Ecme primitive styles (don't fork; extend via tokens); _dialog.css also sets the calmer fields and labels of every popout
├── template/       Ecme shell styles
├── knowledge/      _diagram.css (component colours `.diagram-color-*`, canvas, export overrides), _content.css (reader + editor: figures, callouts, video facade, editor tables),
│                   _products.css (product themes, print rules)
├── vendors/        simplebar
└── others/         _animations.css (reduced-motion aware; page skeleton), _hero.css (HeroBackdrop), _welcome.css, _calendar.css (days outside the month), _gantt.css (Gantt bars: status gradients, hover lift, grow-in, overdue slip line), _brand.css (the logo's app-icon tile `brand-tile`; side-nav tones `nav-tone-*`, `nav-icon` / `nav-icon-active`, `nav-ink`, `nav-bar`)
```

---

## 8. Testing & verification

```bash
npm test              # vitest: src/**/*.test.ts + tests/db/*.test.ts (PGlite runs every migration)
npm run typecheck
npm run lint
npm run format:check
npm run db:types      # after changing a migration
npm run build
```

`tests/db/testDb.ts` shims Supabase (`auth.users` with `last_sign_in_at`, `auth.uid()`, roles) and offers `createUser`, `asUser`,
`createClient`, `createArticle`, `createAsset`, `productId`. `tests/db/foundation.test.ts` covers the sign-up
trigger, RLS, `save_article` versioning and `search_knowledge` scoping; `clientAccess.test.ts` viewer/API-key client
scoping; `articleTree.test.ts` the sub-article tree checks; `diagramComponents.test.ts`; `sampleData.test.ts` seed data;
`clientWorkspace.test.ts` instructions versioning, file versions / frozen builds / safe paths, decision numbering and
revisions, and that client viewers see none of a client's workspace; `clientAccess.test.ts` also personal keys;
`kbImport.test.ts` imported-KB keys and path checks; `kbFiles.test.ts` KB files (one per path, safe paths, server-only). `claudeCodeSetupGuide.test.ts` the built-in guide (internal draft; editors read it, viewers don't); `libraryFolders.test.ts` the folder check and the import backfill; `clientTasks.test.ts` task numbering, moves, assignees, comments, start dates and editor-only reads; `subtasks.test.ts` one level, numbering (and the renumbering), positions, deletes; `timeTracking.test.ts` who reads hours, main tasks only, 24 hours a day, the timer, buckets and the report; `timesheetApprovals.test.ts` submitting, the locked week, who reads timesheets; `chat.test.ts` turn order, `CHAT_BUSY`, stale answers and owner-only reads; `clientIssues.test.ts` issue numbering, labels, `resolved_at`, files in comments, and that a client's viewers read their own issues only; `libraryFavorites.test.ts` one star per person and asset, own-only reads, no browser writes, cascades; `activityForPerson.test.ts` Home's updates (relevance, own actions left out, viewer scope); `clientEventsActivity.test.ts` event checks, who reads activity and `record_client_activity` order; `userAccounts.test.ts` `list_user_accounts` filters and status. `src/server/actions/chat/agent.test.ts` runs the Chat loop against a scripted Claude (no key, no network).

Import a product KB (administrator's personal key): `KH_API=https://<hub>/api/v1 KH_API_KEY=kh_… node scripts/import-kb.mjs <folder> --product=acterys [--dry-run]`. It makes the articles / library scripts, then replaces the hub's copy of the files (`POST /knowledge/kb/<product>/prepare` → PUT new content → `POST /knowledge/kb/<product>`). Consultants never read the KB from anywhere else.
