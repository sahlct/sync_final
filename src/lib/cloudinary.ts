import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";

function ensureConfigured() {
  const cloud_name =
    process.env.CLOUDINARY_CLOUD_NAME ||
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const api_key = process.env.CLOUDINARY_API_KEY;
  const api_secret = process.env.CLOUDINARY_API_SECRET;

  if (!cloud_name || !api_key || !api_secret) {
    throw new Error(
      "Cloudinary environment variables (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured"
    );
  }

  cloudinary.config({
    cloud_name,
    api_key,
    api_secret,
    secure: true,
  });

  return cloud_name;
}

export async function uploadBufferToCloudinary(params: {
  buffer: Buffer;
  folder: string;
  publicId: string;
  resourceType?: "image" | "video" | "raw" | "auto";
}): Promise<UploadApiResponse> {
  ensureConfigured();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: params.folder,
        public_id: params.publicId,
        resource_type: params.resourceType ?? "auto",
        overwrite: true,
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary upload failed"));
          return;
        }
        resolve(result);
      }
    );
    stream.end(params.buffer);
  });
}

export async function deleteFromCloudinary(publicId: string) {
  if (!publicId || publicId.startsWith("http") || publicId.startsWith("/")) {
    return;
  }
  ensureConfigured();
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch {
    // Non-fatal cleanup
  }
}

export function getCloudinaryDeliveryUrl(storedName: string | null | undefined): string {
  if (!storedName) return "";
  if (storedName.startsWith("http://") || storedName.startsWith("https://") || storedName.startsWith("/")) {
    return storedName;
  }
  const cloudName =
    process.env.CLOUDINARY_CLOUD_NAME ||
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  if (!cloudName) return storedName;
  return `https://res.cloudinary.com/${cloudName}/image/upload/f_auto,q_auto/${storedName}`;
}
