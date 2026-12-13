import path from "path";
import crypto from "crypto";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";
import { uploadBufferToCloudinary } from "@/lib/cloudinary";

const ALLOWED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".pdf",
]);

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const formData = await req.formData();
    const file = formData.get("file");
    const category = String(formData.get("folder") ?? "uploads")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .toLowerCase();

    if (!file || !(file instanceof File)) {
      return fail("No file provided", 400);
    }

    if (file.size > 10 * 1024 * 1024) {
      return fail("File size exceeds 10MB limit", 400);
    }

    const originalExt = path.extname(file.name).toLowerCase() || ".png";
    if (!ALLOWED_EXTENSIONS.has(originalExt)) {
      return fail(
        "Only image or PDF files (png, jpg, jpeg, webp, gif, svg, pdf) are allowed",
        400
      );
    }

    const tenantFolder = ctx.tenant?.slug ?? "global";
    const folder = `sync360/${tenantFolder}/${category || "uploads"}`;
    const publicIdName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const result = await uploadBufferToCloudinary({
      buffer,
      folder,
      publicId: publicIdName,
      resourceType: originalExt === ".pdf" ? "raw" : "image",
    });

    // Store ONLY Cloudinary's stored file identifier (public_id) in DB
    return ok(
      {
        stored_name: result.public_id,
        public_id: result.public_id,
        format: result.format,
        url: result.secure_url,
        name: file.name,
        size: file.size,
      },
      "File uploaded to Cloudinary"
    );
  } catch (err) {
    return handleApiError(err);
  }
}
