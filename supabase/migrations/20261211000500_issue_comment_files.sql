-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Files in issue comments: a screenshot pasted into a comment belongs to that comment (comment_id), and goes
-- when the comment goes. Files without a comment are the issue's own (attached before comments could carry
-- them, or uploaded for a comment that was never sent).
--
-- A comment may now be only files (an empty body), so the body check moves into add_client_issue_comment,
-- which adds the comment and claims its files in one transaction.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.client_issue_attachments
    add column comment_id uuid references public.client_issue_comments (id) on delete cascade;
create index client_issue_attachments_comment_idx on public.client_issue_attachments (comment_id)
    where comment_id is not null;

alter table public.client_issue_comments drop constraint client_issue_comments_body_check;
alter table public.client_issue_comments add constraint client_issue_comments_body_check
    check (char_length(body) <= 5000);

-- Adds a comment and makes p_attachment_ids its files: each must be on the issue, uploaded by the author and
-- not already in a comment. A comment needs text or at least one file. Returns the comment's id.
create function public.add_client_issue_comment(
    p_issue_id uuid,
    p_author_id uuid,
    p_body text,
    p_attachment_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    v_id uuid;
    v_body text := btrim(coalesce(p_body, ''));
    v_files uuid[];
    v_claimed integer;
begin
    select coalesce(array_agg(distinct f), '{}') into v_files from unnest(coalesce(p_attachment_ids, '{}')) f;
    if v_body = '' and cardinality(v_files) = 0 then raise exception 'COMMENT_EMPTY'; end if;

    perform 1 from public.client_issues where id = p_issue_id;
    if not found then raise exception 'ISSUE_NOT_FOUND'; end if;

    insert into public.client_issue_comments (issue_id, author_id, body)
    values (p_issue_id, p_author_id, v_body)
    returning id into v_id;

    update public.client_issue_attachments
    set comment_id = v_id
    where id = any (v_files)
      and issue_id = p_issue_id
      and uploaded_by = p_author_id
      and comment_id is null;
    get diagnostics v_claimed = row_count;
    if v_claimed <> cardinality(v_files) then raise exception 'ATTACHMENT_NOT_FOUND'; end if;

    return v_id;
end;
$$;

revoke execute on function public.add_client_issue_comment(uuid, uuid, text, uuid[]) from public, anon, authenticated;
grant execute on function public.add_client_issue_comment(uuid, uuid, text, uuid[]) to service_role;
