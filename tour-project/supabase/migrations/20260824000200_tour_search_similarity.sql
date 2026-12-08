-- Report how good each match actually is.
--
-- hybrid_search returned only its reciprocal-rank-fusion score, which is not
-- interpretable by anyone: with a small corpus every result lands within a
-- rounding error of every other (0.0196, 0.0192, 0.0189), so a screen full of
-- them says "these are all about equally relevant" — the opposite of the
-- chapter's claim, and precisely the doubt it needs to avoid.
--
-- Cosine similarity against the query embedding is the number a room can read.
-- It comes free: the distance was already computed to do the ranking.
--
-- RRF still decides the ORDER, because it is what fuses the semantic and
-- keyword rankings. Similarity only describes the result.

-- Adding an OUT column changes the row type, which `create or replace` cannot
-- do — Postgres rejects it outright. The drop is guarded so this is still safe
-- on a fresh instance where the old signature never existed.
drop function if exists tour.hybrid_search(text, extensions.vector, int, int);

-- <explain:tour-hybrid-search>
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
  score double precision,
  similarity double precision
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
    coalesce(1.0 / (rrf_k + vec.rank), 0) + coalesce(1.0 / (rrf_k + kw.rank), 0) as score,
    -- pgvector's <=> is cosine DISTANCE, so similarity is one minus it.
    case
      when c.embedding is null then null
      else 1 - (c.embedding operator(extensions.<=>) query_embedding)
    end as similarity
  from vec
  full outer join kw on vec.id = kw.id
  join tour.chunks c on c.id = coalesce(vec.id, kw.id)
  join tour.documents d on d.id = c.document_id
  order by score desc
  limit match_count
$$;
-- </explain:tour-hybrid-search>

grant execute on function tour.hybrid_search(text, extensions.vector, int, int)
  to authenticated, service_role;
