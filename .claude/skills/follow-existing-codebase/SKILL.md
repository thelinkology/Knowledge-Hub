---
name: follow-existing-codebase
description: >-
  Follow the Knowledge Hub (client knowledge management: Next.js 16 App Router + Supabase + Vercel, Ecme UI)
  architecture, coding style, component patterns, security model and design system when implementing new
  features, pages, components, API routes, server actions, SQL migrations or agent (Copilot Studio) endpoints.
  Activate this skill for any development task that adds or modifies code in the repository. It ensures
  consistency, maximum reuse, server-side trust, and that new code looks like a natural extension of the
  existing codebase.
---

# Follow Existing Codebase — Knowledge Hub

The full skill lives in `.agent/follow-existing-codebase/` (shared with other coding agents through `AGENTS.md`),
so there is one source of truth. **Before writing any code, read both files in full:**

1. [`.agent/follow-existing-codebase/SKILL.md`](../../../.agent/follow-existing-codebase/SKILL.md) — rules: decision
   hierarchy (reuse → extend → compose → create), security model, folder structure, component / server / form /
   styling patterns, quality checklist, anti-patterns
2. [`.agent/follow-existing-codebase/references/architecture.md`](../../../.agent/follow-existing-codebase/references/architecture.md)
   — map: data model + migrations, server actions, pure utils, services/stores, components, pages, styles, tests

Then follow them exactly. When you change the architecture (new migration, shared component, util, store, route or
folder), update those two files — not this wrapper.
