import { NextResponse } from "next/server";
import { createClient } from "@/lib/tour/server/supabase";
import { requirePresenter } from "@/lib/tour/server/guard";
import { isValidSessionSlug } from "@/lib/tour/session";

/**
 * The Storage chapter's objects panel. Presenter-only.
 *
 * GET ?slug=<session> → tour.list_objects('tour/<slug>/'), which is a plain
 * select against storage.objects.
 *
 * The chapter has always claimed that file metadata lives in Postgres and
 * that storage policies are therefore row-level security like any other
 * table — but it only said so in the presenter notes, where the room never
 * sees it. This is the same claim as a query result: the bucket listing is
 * rows, with the sizes and MIME types the platform recorded when it took the
 * bytes.
 */
export async function GET(request: Request) {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug || !isValidSessionSlug(slug)) {
    return NextResponse.json(
      { error: "slug must be 8 lowercase alphanumeric characters." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .schema("tour")
    .rpc("list_objects", { prefix: `tour/${slug}/` });

  if (error) {
    return NextResponse.json(
      { error: `list_objects failed: ${error.message}` },
      { status: 500 }
    );
  }

  const rows = (data ?? []) as {
    name: string;
    size_bytes: number | null;
    mime_type: string | null;
    created_at: string;
  }[];

  // A thumbnail per row, so the rows read as the files they describe. The bucket is private: these are short
  // signed URLs, the same kind the upload hands back.
  const signed = rows.length
    ? (await supabase.storage.from("ingest").createSignedUrls(rows.map((r) => r.name), 600)).data ?? []
    : [];
  const thumbOf = new Map(signed.filter((s) => s.path && s.signedUrl).map((s) => [s.path!, s.signedUrl]));

  return NextResponse.json({
    bucket: "ingest",
    prefix: `tour/${slug}/`,
    objects: rows.map((r) => ({
      // The panel shows the leaf, not the whole path — the prefix is already
      // in the query line above it, and a truncated path reads as noise.
      name: r.name.split("/").pop() ?? r.name,
      sizeBytes: r.size_bytes,
      mimeType: r.mime_type,
      createdAt: r.created_at,
      thumbUrl: (r.mime_type ?? "").startsWith("image/") ? thumbOf.get(r.name) ?? null : null,
    })),
  });
}
