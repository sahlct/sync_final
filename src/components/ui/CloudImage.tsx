"use client";

import { CldImage } from "next-cloudinary";
import { useAuth } from "@/components/providers/AppProviders";

interface CloudImageProps {
  src: string | null | undefined;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  cloudNameOverride?: string;
}

export function CloudImage({
  src,
  alt,
  width = 400,
  height = 400,
  className = "",
  cloudNameOverride,
}: CloudImageProps) {
  const { session } = useAuth();
  if (!src) return null;

  const isLocalOrExternal =
    src.startsWith("/") ||
    (src.startsWith("http") && !src.includes("res.cloudinary.com"));

  if (isLocalOrExternal) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={src} alt={alt} className={className} />
    );
  }

  const cloudName =
    cloudNameOverride ||
    session?.cloudinaryCloudName ||
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
    "";

  if (!cloudName) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={`/api/files/${src}`} alt={alt} className={className} />
    );
  }

  return (
    <CldImage
      src={src}
      alt={alt}
      width={width}
      height={height}
      crop={{ type: "auto", source: true }}
      config={{ cloud: { cloudName } }}
      className={className}
    />
  );
}
