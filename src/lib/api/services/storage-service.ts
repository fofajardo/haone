import { getSupabaseAdmin } from "$api/services/server-service";

const STORAGE_BUCKET = "uploads";

/**
 * Uploads an image file to Supabase Storage.
 */
export async function uploadImageToStorage(
  id: string,
  data: ArrayBuffer,
  contentType: string,
  ownerId?: string
) {
  const supabase = getSupabaseAdmin();

  const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(id, data, {
    contentType,
    upsert: true,
    metadata: ownerId ? { ownerId } : undefined
  });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  return id;
}

/**
 * Checks whether a resident owns the uploaded image (via storage metadata or payment_requests).
 */
export async function isImageOwnedByResident(id: string, residentId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();

  const { data: info } = await supabase.storage.from(STORAGE_BUCKET).info(id);
  const metaOwner = (info as any)?.metadata?.ownerId;
  if (metaOwner && metaOwner === residentId) {
    return true;
  }

  const { data: pr } = await supabase
    .from("payment_requests")
    .select("id")
    .eq("resident_id", residentId)
    .ilike("proof_link", `%/api/image/${id}%`)
    .limit(1)
    .maybeSingle();

  return Boolean(pr);
}

/**
 * Retrieves an image from Supabase Storage.
 */
export async function getImageFromStorage(id: string) {
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(id);

  if (error) {
    if (error.message.includes("not found") || error.message.includes("Object not found")) {
      return null;
    }
    throw new Error(`Supabase Storage download failed: ${error.message}`);
  }

  return {
    data: await data.arrayBuffer(),
    contentType: data.type || "application/octet-stream"
  };
}

/**
 * Deletes an image from Supabase Storage.
 */
export async function deleteImageFromStorage(id: string) {
  const supabase = getSupabaseAdmin();

  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([id]);

  if (error) {
    throw new Error(`Supabase Storage delete failed: ${error.message}`);
  }

  return true;
}
