import path from "path";
import crypto from "crypto";
import { uploadBufferToCloudinary } from "./cloudinary";

const ALLOWED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".pdf",
]);

export async function parseRequestWithFile(req: Request): Promise<{
  body: Record<string, unknown>;
  pendingFile: File | null;
  folderHint: string;
}> {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const rawPayload = formData.get("payload");
    let body: Record<string, unknown> = {};

    if (typeof rawPayload === "string" && rawPayload.trim()) {
      body = JSON.parse(rawPayload) as Record<string, unknown>;
    } else {
      for (const [key, val] of formData.entries()) {
        if (key !== "file" && key !== "folder" && typeof val === "string") {
          body[key] = val;
        }
      }
    }

    const fileEntry = formData.get("file");
    const pendingFile =
      fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;
    const folderHint = String(formData.get("folder") ?? "uploads")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .toLowerCase();

    return { body, pendingFile, folderHint: folderHint || "uploads" };
  }

  const body = (await req.json()) as Record<string, unknown>;
  return { body, pendingFile: null, folderHint: "uploads" };
}

export async function uploadPendingFileToCloudinary(params: {
  file: File;
  tenantSlug?: string | null;
  folder: string;
}): Promise<string> {
  const { file, tenantSlug, folder } = params;

  if (file.size > 10 * 1024 * 1024) {
    throw new Error("File size exceeds 10MB limit");
  }

  const originalExt = path.extname(file.name).toLowerCase() || ".png";
  if (!ALLOWED_EXTENSIONS.has(originalExt)) {
    throw new Error(
      "Only image or PDF files (png, jpg, jpeg, webp, gif, svg, pdf) are allowed"
    );
  }

  const cleanTenant = tenantSlug || "global";
  const cleanFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase() || "uploads";
  const targetFolder = `sync360/${cleanTenant}/${cleanFolder}`;
  const publicIdName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const result = await uploadBufferToCloudinary({
    buffer,
    folder: targetFolder,
    publicId: publicIdName,
    resourceType: originalExt === ".pdf" ? "raw" : "image",
  });

  return result.public_id;
}
