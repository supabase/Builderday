/* The text pages' content (the FAQ and the rules) as plain data, drawn by components/info/. A block is a paragraph, a
   list or a two-column table. A paragraph may hold links written as [words](address); an address starting with / is
   one of this site's own pages. `when: 'mcp'` keeps a block or a question to the times the agent way is on. */

export type Block = string | { list: string[] } | { table: { head: [string, string]; rows: [string, string][] } } | { when: 'mcp'; then: Block };
export type Question = { q: string; a: Block[]; when?: 'mcp' };
export type Group = { id: string; title: string; lede?: string; items: Question[] };
export type Section = { id: string; title: string; lede?: string; body: Block[] };

/* the prizes, said the same way on both pages */
export const PRIZE_TABLE: Block = {
  table: {
    head: ['Who', 'What they get'],
    rows: [
      ['Global winner', 'A MacBook Pro, Supabase credits and $3,000 in Stripe credits'],
      ['Global 2nd', 'A Mac mini, Supabase credits and $2,000 in Stripe credits'],
      ['Global 3rd', 'A MacBook Neo, Supabase credits and $1,000 in Stripe credits'],
      ['City winners (14)', 'A Meta Quest 3, exclusive swag and Supabase credits'],
      ['City finalists', 'Exclusive swag and Supabase credits'],
    ],
  },
};
