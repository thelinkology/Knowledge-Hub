import 'server-only'
import type { PostgrestError, PostgrestSingleResponse } from '@supabase/supabase-js'
import { AppError, ConflictError, DataError, NotFoundError, ServiceUnavailableError } from '@/@types/errors'

/** A database failure we don't have a friendlier error for (502: the dependency failed, not the request). */
export class DatabaseError extends AppError {
    constructor(message: string, extra?: Record<string, unknown>) {
        super(message, 502, 'DATABASE_ERROR', extra)
    }
}

/**
 * Messages raised by our SQL functions (`raise exception 'CODE'`) → typed errors with friendly
 * wording. Anything else becomes a DatabaseError (details logged, not sent to the browser).
 */
const KNOWN_ERRORS: Record<string, () => AppError> = {
    ARTICLE_NOT_FOUND: () => new NotFoundError('That article no longer exists.', 'ARTICLE_NOT_FOUND'),
    ARTICLE_CHANGED: () =>
        new ConflictError(
            'Someone else saved this article while you were editing. Copy your changes, reload the page, and apply them again.',
            'ARTICLE_CHANGED',
        ),
    // Sub-articles (public.check_article_parent)
    PARENT_NOT_FOUND: () =>
        new DataError('The parent article no longer exists. Reload the page and pick another one.', 'PARENT_NOT_FOUND'),
    PARENT_ELSEWHERE: () =>
        new DataError(
            'A sub-article must be in the same collection as its parent. Pick a parent from that collection, or none.',
            'PARENT_ELSEWHERE',
        ),
    ARTICLE_CYCLE: () =>
        new DataError(
            'An article can’t sit under itself or one of its own sub-articles. Pick a different parent.',
            'ARTICLE_CYCLE',
        ),
    ARTICLE_TOO_DEEP: () =>
        new DataError(
            'Sub-articles can only be nested 5 levels deep. Pick a parent higher up in the table of contents.',
            'ARTICLE_TOO_DEEP',
        ),
    // Client workspace (migration 20261208000100)
    INSTRUCTIONS_CHANGED: () =>
        new ConflictError(
            'Someone else saved these instructions while you were editing. Copy your changes, reload, and apply them again.',
            'INSTRUCTIONS_CHANGED',
        ),
    BUILD_NOT_FOUND: () => new NotFoundError('That build doesn’t exist any more. Reload the page.', 'BUILD_NOT_FOUND'),
    BUILD_FROZEN: () =>
        new ConflictError(
            'That build is delivered (or superseded), so its files can’t change. Start the next build for changes.',
            'BUILD_FROZEN',
        ),
    DECISION_NOT_FOUND: () =>
        new NotFoundError('That decision doesn’t exist any more. Reload the page.', 'DECISION_NOT_FOUND'),
    DECISION_CHANGED: () =>
        new ConflictError(
            'Someone else changed this decision while you were editing. Reload it and apply your change again.',
            'DECISION_CHANGED',
        ),
    CLIENT_NOT_FOUND: () => new NotFoundError('That client doesn’t exist.', 'CLIENT_NOT_FOUND'),
    TASK_NOT_FOUND: () => new NotFoundError('That task doesn’t exist any more. Reload the board.', 'TASK_NOT_FOUND'),
    SUBTASK_PARENT_MISSING: () =>
        new NotFoundError(
            'The task this belongs under doesn’t exist any more. Reload the board.',
            'SUBTASK_PARENT_MISSING',
        ),
    SUBTASK_TOO_DEEP: () =>
        new DataError('A subtask can’t have subtasks of its own. Add it under the main task.', 'SUBTASK_TOO_DEEP'),
    // Time tracking (migration 20261215000200)
    TIME_ON_SUBTASK: () =>
        new DataError('Hours go on main tasks. Pick the main task this subtask belongs to.', 'TIME_ON_SUBTASK'),
    TIME_DAY_FULL: () =>
        new DataError('That would put more than 24 hours on one day. Check the hours and the date.', 'TIME_DAY_FULL'),
    TIMER_NOT_RUNNING: () =>
        new ConflictError('Your timer isn’t running any more. Reload the page.', 'TIMER_NOT_RUNNING'),
    TIMER_TOO_LONG: () =>
        new ConflictError(
            'This timer has been running for more than 24 hours. Discard it and add the time you worked by hand.',
            'TIMER_TOO_LONG',
        ),
    // Timesheet approvals (migration 20261215000500)
    TIME_WEEK_PENDING: () =>
        new ConflictError(
            'That week’s timesheet is waiting for approval, so its hours can’t change. Withdraw it first, or ask an approver to send it back.',
            'TIME_WEEK_PENDING',
        ),
    TIME_WEEK_APPROVED: () =>
        new ConflictError(
            'That week’s timesheet is approved, so its hours can’t change. Ask an approver to send it back first.',
            'TIME_WEEK_APPROVED',
        ),
    TIMESHEET_SUBMITTED: () =>
        new ConflictError(
            'That week is already submitted. Reload the page to see where it stands.',
            'TIMESHEET_SUBMITTED',
        ),
    TIMESHEET_EMPTY: () => new DataError('That week has no hours yet. Add some, then submit it.', 'TIMESHEET_EMPTY'),
    // Issue log (public.save_client_issue)
    ISSUE_NOT_FOUND: () =>
        new NotFoundError('That issue doesn’t exist any more. Reload the issue log.', 'ISSUE_NOT_FOUND'),
    // Issue comments (public.add_client_issue_comment)
    COMMENT_EMPTY: () => new DataError('Write a comment or add a screenshot first.', 'COMMENT_EMPTY'),
    ATTACHMENT_NOT_FOUND: () =>
        new NotFoundError(
            'One of the files was removed or is already in another comment. Attach it again.',
            'ATTACHMENT_NOT_FOUND',
        ),
    // Chat (public.start_chat_turn)
    CONVERSATION_NOT_FOUND: () =>
        new NotFoundError('That conversation doesn’t exist any more. Start a new chat.', 'CONVERSATION_NOT_FOUND'),
    CHAT_BUSY: () =>
        new ConflictError(
            'Claude is still answering your last question in this conversation. Wait for it to finish, or stop it.',
            'CHAT_BUSY',
        ),
}

export function toAppError(error: PostgrestError | Error, context: string): AppError {
    const message = error.message ?? ''
    const known = Object.keys(KNOWN_ERRORS).find((code) => message.includes(code))
    if (known) return KNOWN_ERRORS[known]()

    const code = 'code' in error ? error.code : undefined
    if (code === '23505') return new ConflictError('That already exists.', 'DUPLICATE')
    if (code === '23503') return new DataError('That refers to something that doesn’t exist.', 'INVALID_REFERENCE')
    if (code === '23514' || code === '22023' || code === '22P02') {
        return new DataError('Some of the values aren’t allowed. Check the form and try again.', 'INVALID_DATA')
    }
    if (code === 'PGRST301' || /fetch failed|ECONNREFUSED|ENOTFOUND/i.test(message)) {
        return new ServiceUnavailableError('The database can’t be reached right now. Please try again shortly.')
    }
    console.error(`[db] ${context}:`, error)
    return new DatabaseError(`Couldn’t ${context}. Please try again.`)
}

/** Supabase responses (or a hand-made `{ data, error: null }` for skipped queries) */
type SupabaseResult<T> = PostgrestSingleResponse<T> | { data: T; error: null }

/**
 * Unwraps a Supabase response that must have data (lists, `.single()`, inserts with `.select()`):
 * throws a typed error, otherwise returns the data. `context` completes "Couldn’t …" in the message the
 * user sees (e.g. 'load the course').
 */
export function unwrap<T>(result: SupabaseResult<T>, context: string): T {
    if (result.error) throw toAppError(result.error, context)
    if (result.data === null) throw toAppError(new Error('No data returned'), context)
    return result.data
}

/** For `.maybeSingle()` and writes without `.select()`: null when there is no row. */
export function unwrapMaybe<T>(result: SupabaseResult<T>, context: string): T | null {
    if (result.error) throw toAppError(result.error, context)
    return result.data
}

/** For writes whose result isn't needed: throws a typed error on failure. */
export function check(result: { error: PostgrestError | null }, context: string): void {
    if (result.error) throw toAppError(result.error, context)
}
