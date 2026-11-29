import { authenticateAdmin, authenticateResident } from "$api/services/auth-service";
import { serverError } from "$api/services/server-service";
import {
  deleteImageFromStorage,
  getImageFromStorage,
  isImageOwnedByResident
} from "$api/services/storage-service";
import { json } from "@sveltejs/kit";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

async function canAccessImage(request: Request, id: string) {
  const auth = await authenticateResident(request);
  if (auth.error) {
    return { error: auth.error };
  }

  if (auth.isInstanceAdmin) {
    return { ok: true };
  }

  const adminCheck = await authenticateAdmin(request);
  if (!adminCheck.error) {
    return { ok: true };
  }

  if (auth.residentId && (await isImageOwnedByResident(id, auth.residentId))) {
    return { ok: true };
  }

  return { error: json({ error: "Forbidden" }, { status: 403 }) };
}

export async function GET({ params, request }) {
  const { id } = params;
  if (!UUID_REGEX.test(id)) {
    return json({ error: "Invalid image ID" }, { status: 400 });
  }

  const access = await canAccessImage(request, id);
  if (access.error) {
    return access.error;
  }

  try {
    const file = await getImageFromStorage(id);
    if (!file) {
      return new Response("Image Not Found", { status: 404 });
    }

    const isSafeImage = SAFE_IMAGE_TYPES.has(file.contentType);
    const headers: Record<string, string> = {
      "Content-Type": isSafeImage ? file.contentType : "application/octet-stream",
      "Cache-Control": "private, max-age=3600",
      "Content-Length": file.data.byteLength.toString(),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'"
    };
    if (!isSafeImage) {
      headers["Content-Disposition"] = "attachment";
    }

    return new Response(file.data, { headers });
  } catch (err: any) {
    return serverError(err.message, "Image Fetch");
  }
}

export async function DELETE({ params, request }) {
  const { id } = params;
  if (!UUID_REGEX.test(id)) {
    return json({ error: "Invalid image ID" }, { status: 400 });
  }

  const access = await canAccessImage(request, id);
  if (access.error) {
    return access.error;
  }

  try {
    await deleteImageFromStorage(id);
    return json({ success: true });
  } catch (err: any) {
    return serverError(err.message, "Image Delete");
  }
}
