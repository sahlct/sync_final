import { mkdir, writeFile } from "fs/promises";
import path from "path";
import crypto from "crypto";
import { fail, ok } from "@/lib/api-response";
import { handleApiError, requireAuth } from "@/lib/rbac";

const ALLOWED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return fail("No file provided", 400);
    }

    if (file.size > 5 * 1024 * 1024) {
      return fail("File size exceeds 5MB limit", 400);
    }

    const originalExt = path.extname(file.name).toLowerCase() || ".png";
    if (!ALLOWED_EXTENSIONS.has(originalExt)) {
      return fail("Only image files (png, jpg, jpeg, webp, gif, svg) are allowed", 400);
    }

    const tenantFolder = ctx.tenant?.slug ?? "global";
    const uploadDir = path.join(process.cwd(), "public", "uploads", tenantFolder);
    await mkdir(uploadDir, { recursive: true });

    const safeName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${originalExt}`;
    const fullPath = path.join(uploadDir, safeName);
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(fullPath, buffer);

    const url = `/uploads/${tenantFolder}/${safeName}`;
    return ok({ url, name: file.name, size: file.size }, "File uploaded");
  } catch (err) {
    return handleApiError(err);
  }
}
