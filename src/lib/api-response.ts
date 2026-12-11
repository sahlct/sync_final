import { NextResponse } from "next/server";

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  [key: string]: unknown;
}

export function ok<T>(
  data: T,
  message = "Success",
  meta?: ApiMeta,
  status = 200
) {
  return NextResponse.json(
    {
      success: true,
      message,
      data,
      ...(meta ? { meta } : {}),
    },
    { status }
  );
}

export function fail(
  message = "Something went wrong",
  status = 400,
  errors?: unknown
) {
  return NextResponse.json(
    {
      success: false,
      message,
      ...(errors !== undefined ? { errors } : {}),
    },
    { status }
  );
}

export function parseTableQuery(searchParams: URLSearchParams) {
  const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number(searchParams.get("limit") ?? 10) || 10)
  );
  const search = (searchParams.get("search") ?? "").trim();
  const statusParam = searchParams.get("status");
  const status =
    statusParam === "0" || statusParam === "1" ? Number(statusParam) : undefined;
  const sortBy = searchParams.get("sortBy") ?? "created_at";
  const sortDir = searchParams.get("sortDir") === "asc" ? "asc" : "desc";

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    search,
    status,
    sortBy,
    sortDir,
  } as const;
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number
): ApiMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
