-- The vector chapter's own corpus.
--
-- The beat used to call rag.hybrid_search over rag.chunks — it demonstrated the
-- RAG demo's corpus, which worked only because one project held every demo. A
-- tour instance has no corpus, so the chapter had nothing to search.
--
-- It now searches material about Supabase itself, which is what the tour is
-- about anyway: the presentation searching its own subject matter is a truer
-- version of the beat than the presentation searching a fictional asset
-- manager's compliance manual.
--
-- Deliberately smaller than rag's: no packs (one corpus per instance), no
-- visibility column (the admin-only RLS contrast is the RAG demo's beat, not
-- this one). Same hybrid shape, so the explain card still shows real RRF.

create table if not exists tour.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists tour.chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references tour.documents (id) on delete cascade,
  chunk_index int not null,
  content text not null,
  embedding extensions.vector(1536),
  fts tsvector generated always as (to_tsvector('english', content)) stored
);

create index if not exists tour_chunks_fts_idx on tour.chunks using gin (fts);
create index if not exists tour_chunks_embedding_idx on tour.chunks
  using hnsw (embedding extensions.vector_cosine_ops);
create index if not exists tour_chunks_document_id_idx
  on tour.chunks (document_id);

alter table tour.documents enable row level security;
alter table tour.chunks enable row level security;

drop policy if exists "tour documents readable" on tour.documents;
create policy "tour documents readable"
  on tour.documents for select to authenticated using (true);

drop policy if exists "tour chunks readable" on tour.chunks;
create policy "tour chunks readable"
  on tour.chunks for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- tour.hybrid_search — pgvector cosine + full-text, fused with RRF.
--
-- No pack parameter: this instance has exactly one corpus, so there is nothing
-- to scope to. SECURITY INVOKER (the default) so RLS still applies, same as
-- the RAG demo's copy.
-- ---------------------------------------------------------------------------
-- Superseded by 20260824000200, which adds the similarity column. Untagged
-- there so the explain card shows the function this instance actually runs.
create or replace function tour.hybrid_search(
  query_text text,
  query_embedding extensions.vector(1536),
  match_count int default 3,
  rrf_k int default 50
)
returns table (
  chunk_id bigint,
  doc_title text,
  chunk_index int,
  content text,
  score double precision
)
language sql stable
as $$
  with vec as (
    select c.id, row_number() over (
      order by c.embedding operator(extensions.<=>) query_embedding
    ) as rank
    from tour.chunks c
    where c.embedding is not null
    order by c.embedding operator(extensions.<=>) query_embedding
    limit least(match_count * 5, 60)
  ),
  kw as (
    select c.id, row_number() over (
      order by ts_rank_cd(c.fts, websearch_to_tsquery('english', query_text)) desc
    ) as rank
    from tour.chunks c
    where c.fts @@ websearch_to_tsquery('english', query_text)
    limit least(match_count * 5, 60)
  )
  select
    c.id as chunk_id,
    d.title as doc_title,
    c.chunk_index,
    c.content,
    coalesce(1.0 / (rrf_k + vec.rank), 0) + coalesce(1.0 / (rrf_k + kw.rank), 0) as score
  from vec
  full outer join kw on vec.id = kw.id
  join tour.chunks c on c.id = coalesce(vec.id, kw.id)
  join tour.documents d on d.id = c.document_id
  order by score desc
  limit match_count
$$;

grant select on tour.documents, tour.chunks to authenticated;
grant all on tour.documents, tour.chunks to service_role;
grant usage, select on all sequences in schema tour to authenticated, service_role;
grant execute on function tour.hybrid_search(text, extensions.vector, int, int)
  to authenticated, service_role;
