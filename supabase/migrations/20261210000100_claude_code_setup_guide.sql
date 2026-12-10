-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Built-in guide: "Claude Code: first-time setup", for consultants with no technical background.
--
-- Who can read it: it is a DRAFT article in a DRAFT collection on purpose. Drafts are read by editors and
-- administrators on the web and by Claude Code (personal keys read drafts), never by client viewers (RLS:
-- "read articles" / "read collections") or Copilot Studio keys (agent API: published only). Publishing it
-- would show it to clients' Copilot agents, so the page itself says to keep it a draft.
--
-- Shared knowledge (no client, no product). Fixed ids, so running it again changes nothing; edits made
-- in the hub afterwards are kept.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

insert into public.collections (id, client_id, product_id, title, summary, status, position)
values (
    '5e7a0000-0000-4000-8000-000000000001',
    null,
    null,
    'Consultant guides (internal)',
    'How-to guides for our consultants. Keep this collection and its pages as drafts: drafts are never shown to clients or to Copilot Studio.',
    'draft',
    0
)
on conflict (id) do nothing;

insert into public.articles (id, collection_id, client_id, product_id, kind, audience, title, summary, body, tags, status, position)
values (
    '5e7a0000-0000-4000-8000-000000000002',
    '5e7a0000-0000-4000-8000-000000000001',
    null,
    null,
    'tutorial',
    'internal',
    'Claude Code: first-time setup',
    'Step by step, no technical background needed: install the programs, connect Claude Code to the Knowledge Hub with your key (the setx lines), and set up a client''s working folder. Internal only: keep as a draft.',
    $md$> **Internal guide: keep this page as a draft.** Drafts are visible to our consultants and to Claude Code, but never to clients or their Copilot agents. Don't publish it.

This guide takes you from a laptop with nothing installed to Claude Code ready to work on a client. You don't need any technical background: follow the steps in order and compare what you see with the **You should see** lines.

**Time:** about 30 minutes the first time. After that, setting up a new client takes about 5 minutes.

## What you're setting up

| Name | What it is, in plain words |
|---|---|
| **Knowledge Hub** | This website. It holds each client's instructions, decisions and builds, and the product knowledge base (for example Acterys). |
| **VS Code** | A free program for working with files. Claude Code runs inside it. |
| **Claude Code** | Claude, working on your laptop. It reads the hub, builds the files (SQL scripts, Power BI reports, documents) and uploads them back to the hub. |
| **Python** | A free program that runs the knowledge base's tools (for example the Power BI generator). Claude Code uses it; you won't have to. |
| **Your Claude Code key** | A personal password that lets Claude Code use the hub as you. You save it on your laptop once. |
| **PowerShell** | The Windows window where you paste commands. You'll only paste what this guide or the hub gives you. |
| **A client working folder** | One folder per client on your laptop, for example `C:\Work\clients\contoso`. Claude Code works there. |

### How to use PowerShell

1. Click **Start**, type `PowerShell`, and click **Windows PowerShell**. A window with a blinking cursor opens.
2. To paste a command, **right-click** inside the window (or press **Ctrl+V**).
3. Press **Enter** to run it.
4. Always copy commands with the hub's copy buttons or from this page. Don't retype them: a missing quote mark or an extra space breaks them.

## Part 1: Install the programs (once per laptop)

### 1.1 VS Code

1. Go to <https://code.visualstudio.com> and click **Download for Windows**.
2. Open the downloaded file and click **Next** through the installer, keeping the default choices. Leave **Add to PATH** ticked.
3. Click **Finish**. VS Code opens.

### 1.2 The Claude Code extension

1. In VS Code, click the **Extensions** icon on the left (four small squares), or press **Ctrl+Shift+X**.
2. In the search box, type `Claude Code`.
3. Choose **Claude Code** published by **Anthropic** and click **Install**.
4. Click the Claude icon that appears and **sign in with your work account** (the company's Claude seat). Don't use a personal Claude account: client work must stay on the company's seat.

**You should see:** a Claude Code panel where you can type a message.

### 1.3 Python

1. Open PowerShell and paste:

   ```
   python --version
   ```

   - If it shows `Python 3.` followed by numbers, Python is already installed: go to step 5.
   - If the Microsoft Store opens, or you see an error, Python isn't installed: close the Store and continue.
2. Go to <https://www.python.org/downloads/> and click **Download Python 3** (the big yellow button).
3. Open the downloaded file. **On the first screen, tick "Add python.exe to PATH"** at the bottom. This is the step people most often miss.
4. Click **Install Now**, wait, then click **Close**. Close PowerShell and open a new one.
5. Install the two add-ons the knowledge base tools need. Paste:

   ```
   python -m pip install openpyxl pillow
   ```

**You should see:** `Successfully installed …` or `Requirement already satisfied` (both are fine).

## Part 2: Connect Claude Code to the hub (once per laptop)

### 2.1 Create your Claude Code key

1. In the hub, click your name or picture at the top right, then **My profile**.
2. Find the **Claude Code keys** card and click **Create key**.
3. **Name:** something that says which laptop it's for, for example `Work laptop`. Click **Create key**.
4. A window called **Copy your key now** opens. **This is the only time the key is shown.** Keep this window open until step 2.2 is done.

Treat the key like your password: never put it in an email, Teams, a document, a project file or a chat with Claude. If you think someone has seen it, go to **My profile → Claude Code keys**, revoke it and create a new one.

### 2.2 Save the key on your laptop (the setx lines)

The **Set up Claude Code** box in that window holds two `setx` lines. `setx` saves a setting on your Windows account, so every program you open later can read it. That's how Claude Code finds the hub and your key without you typing them each time.

They look like this, with your real key between the first pair of quote marks:

```
setx KH_API_KEY "<your key>"
setx KH_API "https://knowledgehub.link-ui.com/api/v1"
```

1. Open PowerShell.
2. In the hub window, click the copy button of the **Set up Claude Code** box.
3. Paste into PowerShell and press **Enter**.
   - Use the lines from the hub, not the example above: this page doesn't contain your key.
   - The box also has lines starting with `#` (notes) and `export` (for Mac). On Windows, PowerShell shows a red error for each `export` line. That's harmless: only the `setx` lines matter.
4. Back in the hub, click **I've copied it**.

**You should see:** `SUCCESS: Specified value was saved.` twice, once for each `setx` line.

### 2.3 Restart VS Code and PowerShell

Programs that were already open don't see the new settings.

1. In VS Code, click **File → Exit**. Close every VS Code window.
2. Close every PowerShell window.
3. Open VS Code again.

### 2.4 Check that it worked

Open a **new** PowerShell window and paste these two lines, one at a time:

```
$env:KH_API
```

**You should see:** `https://knowledgehub.link-ui.com/api/v1`, starting right at the left edge with no space in front.

```
if ($env:KH_API_KEY) { 'Key is set' } else { 'Key is missing' }
```

**You should see:** `Key is set`. This checks the key without showing it on screen.

If either check fails, see **Problems and fixes** at the end.

## Part 3: Set up a client (once per client, on each laptop)

### 3.1 Create the client in the hub

Skip this if the client already exists in the hub.

1. Click **Clients** in the left menu, then **New client**.
2. Fill in **Name** and **Industry**.
3. **Products:** choose the product you'll build, for example **Acterys**. This is required: the instructions, the knowledge base and the Claude Code panel all depend on it.
4. Click **Add client**.

### 3.2 Write the client's instructions

Claude Code reads these at the start of every session, so it knows the client without you repeating yourself.

1. On the client's page, open the **Instructions** tab.
2. Click **Edit** and write or paste the client brief: who they are, what they're buying, the agreed names (database, prefix), the people and their roles, colours, and deadlines.
3. **Never write passwords or keys** here: everyone who works on the client, and Claude Code, reads these instructions.
4. Click **Save** and type a change note, for example `First version`.

**You should see:** the instructions with **version 1**.

### 3.3 Create the client's working folder

1. On the client's page, click **Claude Code** at the top.
2. In the **Set up** tab:
   - **1. Your key** should say you have an active key. If it doesn't, do Part 2 first.
   - **2. This client's working folder:** in **Client working folders go in**, type the folder that holds all your client folders, for example `C:\Work\clients`. The window then shows this client's own folder, for example `C:\Work\clients\contoso`. The hub remembers it in this browser.
   - Click the copy button of the setup script.
3. Open a **new** PowerShell window, paste the script and press **Enter**.
4. **Wait, and don't close the window.** The first time, it downloads the whole knowledge base, which can take several minutes. It:
   - creates the folder;
   - writes `CLAUDE.md` (Claude's instructions for this folder) and `kb_sync.py` (the tool that downloads the knowledge base);
   - copies the knowledge base from the hub into the `kb` folder;
   - opens the folder in VS Code.

**You should see:** a line like `KB revision 45960d48fd65 (Acterys, 275 files, …): 275 added …` (your numbers may differ), then VS Code opening on the client's folder.

What's in the folder:

| Item | What it is | Can you change it? |
|---|---|---|
| `CLAUDE.md` | Claude's instructions for this folder | No: run the setup script again to refresh it |
| `kb_sync.py` | Downloads the knowledge base from the hub | No |
| `kb` | The hub's copy of the knowledge base | **No.** It's put back to the hub's copy at every session |
| `spec` | The client's settings files Claude writes | Claude manages it |
| `out` | Each build Claude makes, before it's uploaded | Claude manages it |
| `sync` | Material from the client (schema exports, transcripts, their report) | Yes, put client material here |

### 3.4 Start working with Claude Code

1. In VS Code, open the **Claude Code** panel.
2. In the hub, keep the client's **Claude Code → Prompts** tab open next to it. Every prompt you need is there, in order.
3. Copy **Start a session**, paste it into Claude Code, and press **Enter**. Replace anything in `<angle brackets>` with your own words.

**You should see:** Claude reports the KB revision, the instructions it loaded (with versions), the latest build, the open decisions, and only the questions the hub doesn't already answer.

Claude stops and waits for you at the points that need a decision: after the intake questions, after the mock-up, after a change list, and before delivery. Read what it shows you before you answer.

## Every time you work on a client afterwards

1. Open the client's folder in VS Code (**File → Open Folder**).
2. Open the Claude Code panel and paste **Start a session** (or **Pick up where you left off**).

Claude refreshes the knowledge base from the hub by itself at the start of each session. You don't need to run the setup script again, unless the hub tells you to or you're on a new laptop.

## Problems and fixes

| What you see | What it means | What to do |
|---|---|---|
| `WARNING: KH_API should be https://…` | The hub address on your laptop is wrong, often because a space slipped in when it was pasted | Paste `setx KH_API "https://knowledgehub.link-ui.com/api/v1"` into PowerShell, then do 2.3 and 2.4 again |
| `WARNING: KH_API_KEY is not set` | Your key isn't saved on this laptop, or the window was opened before you saved it | Close PowerShell and open a new one. Still there? Do 2.1 to 2.4 again with a new key |
| `WARNING: Python is not installed` | Python is missing or wasn't added to PATH | Do 1.3 again and make sure **Add python.exe to PATH** is ticked |
| The Microsoft Store opens when you type `python` | Python isn't installed | Do 1.3 |
| Red errors that mention `export` | The Mac lines from the key box | Nothing: ignore them |
| The knowledge base download stops with an error partway | The download links expire after 15 minutes, which a slow connection can run past | In the client folder's PowerShell, paste `python kb_sync.py`. It fetches only what's missing |
| The hub says your key isn't valid | The key was revoked or mistyped | Create a new key (2.1) and save it (2.2 to 2.4) |
| `code` is not recognized | VS Code wasn't added to PATH | Open VS Code yourself and use **File → Open Folder** on the client's folder |

Still stuck? Copy the exact message from the screen (never your key) and ask a colleague, or ask Claude Code itself: it can read this page.

## For administrators (once per product)

Claude Code also reads the product's general instructions. They're set once for each product, by an administrator:

1. **Admin → Agent instructions →** the product (for example **Acterys**).
2. Paste the instructions, save, and check the version number at the top.

Then import the product's knowledge base into the hub with `scripts/import-kb.mjs` (dry run first). Consultants get it automatically from then on.

## For Claude Code

When a consultant asks for help with setup, walk them through the steps above one at a time and ask what they see after each. Never ask them to paste their key into the chat, and never print it. If a step in this page no longer matches the hub, say so.
$md$,
    array['claude-code', 'setup', 'onboarding', 'internal'],
    'draft',
    0
)
on conflict (id) do nothing;

insert into public.article_revisions (article_id, version, title, summary, body)
select id, 1, title, summary, body
from public.articles
where id = '5e7a0000-0000-4000-8000-000000000002'
on conflict (article_id, version) do nothing;
