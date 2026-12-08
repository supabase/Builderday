import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/tour/server/supabase";
import { requirePresenter } from "@/lib/tour/server/guard";
import { isValidSessionSlug } from "@/lib/tour/session";

/**
 * Storage beat: upload an image, get a signed URL back. Presenter-only.
 *
 * POST multipart/form-data { file, sessionSlug }
 * → uploads to the private ingest bucket under tour/<slug>/<timestamp>-<name>
 *   (session-namespaced so cleanup can remove the whole prefix), returns a
 *   10-minute signed URL.
 */

const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
]);
const MAX_BYTES = 1024 * 1024; // 1 MB
const SIGNED_URL_SECONDS = 600; // 10 minutes

export async function POST(request: Request) {
  const guard = await requirePresenter();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.message }, { status: guard.status });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with { file, sessionSlug }." },
      { status: 400 }
    );
  }

  const file = form.get("file");
  const sessionSlug = form.get("sessionSlug");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "A file is required." }, { status: 400 });
  }
  if (typeof sessionSlug !== "string" || !isValidSessionSlug(sessionSlug)) {
    return NextResponse.json(
      { error: "sessionSlug must be 8 lowercase alphanumeric characters." },
      { status: 400 }
    );
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Only PNG, JPEG, WebP or SVG images are allowed." },
      { status: 400 }
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "That image is over the 1 MB tour-upload limit." },
      { status: 400 }
    );
  }

  const safeName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "upload";
  const path = `tour/${sessionSlug}/${Date.now()}-${safeName}`;

  const admin = await createAdminClient();
  const { error: uploadError } = await admin.storage
  // <explain:tour-storage-upload>
    .from("ingest")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) {
    return NextResponse.json(
      { error: `Upload failed: ${uploadError.message}` },
      { status: 500 }
    );
  }

  const { data: signed, error: signError } = await admin.storage
    .from("ingest")
    .createSignedUrl(path, SIGNED_URL_SECONDS);
  // </explain:tour-storage-upload>
  if (signError || !signed) {
    return NextResponse.json(
      { error: `Could not sign the URL: ${signError?.message}` },
      { status: 500 }
    );
  }

  /* the wire shows the file by its plain name (HTTP headers are ASCII only) */
  return NextResponse.json({ signedUrl: signed.signedUrl, path }, { headers: { "x-tour-call": `POST /storage/v1/object/ingest/${path.split("/").pop()?.replace(/^\d+-/, "") ?? ""}` } });
}
