/* all-rows.ts: the API answers at most 1000 rows to one read (max_rows), whatever limit is asked for, so a longer list is
   read in pages. The query must have a stable order (end it with a unique column) or pages can repeat or skip rows. */
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function allRows<T>(page: (from: number, to: number) => Page<T>, max = 50_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
