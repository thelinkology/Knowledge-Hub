-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- A fourth role: 'approver' (shown as "Admin approver"), an administrator who also approves timesheets. Alone in its
-- migration: Postgres can't use a new enum value in the transaction that adds it (20261215000500 does).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter type public.app_role add value 'approver';
