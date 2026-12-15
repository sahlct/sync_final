"use client";

import { useEffect, useState } from "react";
import { ImageIcon, Upload, X } from "lucide-react";
import { CloudImage } from "@/components/ui/CloudImage";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/providers/AppProviders";

interface ImageUploadFieldProps {
  label: string;
  value: string;
  file?: File | null;
  onChange: (storedName: string) => void;
  onFileChange?: (file: File | null) => void;
}

export function ImageUploadField({
  label,
  value,
  file = null,
  onChange,
  onFileChange,
}: ImageUploadFieldProps) {
  const { toast } = useToast();
  const [loadedPreview, setLoadedPreview] = useState<{
    file: File;
    url: string;
  } | null>(null);

  // Reload local Data URL whenever mounted with a selected File (persists across tab switches)
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    const reader = new FileReader();
    reader.onload = () => {
      if (!cancelled && typeof reader.result === "string") {
        setLoadedPreview({ file, url: reader.result });
      }
    };
    reader.readAsDataURL(file);
    return () => {
      cancelled = true;
    };
  }, [file]);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (selected.size > 10 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Maximum image size is 10MB.",
        variant: "error",
      });
      e.target.value = "";
      return;
    }

    onFileChange?.(selected);
    e.target.value = "";
  }

  function handleClear() {
    setLoadedPreview(null);
    onFileChange?.(null);
    onChange("");
  }

  const localPreview =
    file && loadedPreview?.file === file ? loadedPreview.url : "";
  const hasNewPreview = !!file && !!localPreview;
  const hasAnyImage = hasNewPreview || !!value || !!file;

  return (
    <div className="space-y-1.5">
      <Label className="block">{label}</Label>
      <div className="flex items-center gap-3">
        <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
          {hasNewPreview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={localPreview}
                alt={label}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={handleClear}
                title="Remove selected image"
                className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white hover:bg-black"
              >
                <X className="h-3 w-3" />
              </button>
            </>
          ) : value ? (
            <>
              <CloudImage
                src={value}
                alt={label}
                width={160}
                height={160}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={handleClear}
                title="Remove image"
                className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white hover:bg-black"
              >
                <X className="h-3 w-3" />
              </button>
            </>
          ) : (
            <ImageIcon className="h-6 w-6 text-muted-foreground" />
          )}
        </div>

        <div className="flex flex-1 flex-col gap-1">
          <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted">
            <Upload className="h-3.5 w-3.5" />
            {hasAnyImage ? "Change Image" : "Choose Image"}
            <input
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>
          <p className="truncate text-[11px] text-muted-foreground">
            {file
              ? `Selected: ${file.name}`
              : value
              ? `Stored: ${value}`
              : "PNG, JPG, WebP up to 10MB"}
          </p>
        </div>
      </div>
    </div>
  );
}
