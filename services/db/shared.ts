// Shared utilities for the DB layer — not exported outside services/db/
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (value?: string): boolean => !!value && UUID_PATTERN.test(value);
export const asUuidOrNull = (value?: string): string | null => (value && UUID_PATTERN.test(value) ? value : null);

export type SupabaseErrorLike = {
    code?: string;
    status?: number;
    message?: string;
    details?: string;
    hint?: string;
};

/**
 * Supabase (PostgREST) never returns more than 1000 rows for one request, whatever
 * `.limit()` or `.range()` asks for, and it doesn't say that rows were left out.
 * Reports that add up a month or "all time" must read every page.
 *
 * `build(from, to)` makes a fresh query for rows from..to (inclusive). The query
 * needs a stable order (add a unique tie-breaker such as `id`) so pages don't
 * overlap or skip rows. `max` stops early (e.g. a caller that wants 5000 rows).
 */
export const PAGE_SIZE = 1000;
export async function fetchAllPages<T>(
    build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
    max: number = Number.POSITIVE_INFINITY,
    pageSize: number = PAGE_SIZE,
): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; from < max; from += pageSize) {
        const to = Math.min(from + pageSize, max) - 1;
        const { data, error } = await build(from, to);
        if (error) throw error;
        const page = data ?? [];
        rows.push(...page);
        if (page.length < to - from + 1) break; // last page
    }
    return rows;
}
