import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    [key: string]: unknown;
  };
  errors?: unknown;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<ApiEnvelope<T>> {
  const isFormData = options.body instanceof FormData;
  const res = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(options.headers ?? {}),
    },
  });

  const json = (await res.json().catch(() => ({
    success: false,
    message: `Request failed with status ${res.status}`,
    data: null,
  }))) as ApiEnvelope<T>;

  if (!res.ok || !json.success) {
    throw new Error(json.message || `Request failed (${res.status})`);
  }

  return json;
}

export async function apiSubmitWithFile<T>(params: {
  url: string;
  method: "POST" | "PUT" | "PATCH";
  payload: Record<string, unknown>;
  file: File | null;
  folder: string;
}): Promise<ApiEnvelope<T>> {
  const { url, method, payload, file, folder } = params;
  if (!file) {
    return apiRequest<T>(url, {
      method,
      body: JSON.stringify(payload),
    });
  }

  const fd = new FormData();
  fd.append("payload", JSON.stringify(payload));
  fd.append("file", file);
  fd.append("folder", folder);

  return apiRequest<T>(url, {
    method,
    body: fd,
  });
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}
