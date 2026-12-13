"use client";

import React, { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AppSelect } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/api-client";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  className?: string;
  render: (row: T, rowIndex: number) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;

  // Search
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;

  // Top filters & actions
  filters?: React.ReactNode;
  actions?: React.ReactNode;

  // Pagination
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  showSerialNo?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  isLoading = false,
  emptyTitle = "No records found",
  emptyDescription = "Try adjusting your search or filter criteria, or create a new record.",
  search = "",
  onSearchChange,
  searchPlaceholder = "Search records...",
  filters,
  actions,
  page,
  limit,
  total,
  totalPages,
  onPageChange,
  onLimitChange,
  showSerialNo = true,
}: DataTableProps<T>) {
  const [localSearch, setLocalSearch] = useState(search);

  useEffect(() => {
    if (!onSearchChange) return;
    const timer = setTimeout(() => {
      if (localSearch !== search) {
        onSearchChange(localSearch);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearch, search, onSearchChange]);

  const startEntry = total === 0 ? 0 : (page - 1) * limit + 1;
  const endEntry = Math.min(total, page * limit);

  return (
    <div className="rounded-2xl border border-border bg-card shadow-xs">
      {(onSearchChange || filters || actions) && (
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {onSearchChange && (
              <div className="relative w-full sm:w-64 md:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="pl-9 pr-8"
                />
                {localSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalSearch("");
                      onSearchChange("");
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
            {filters}
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          )}
        </div>
      )}

      {/* shadcn Table */}
      <Table>
        <TableHeader>
          <TableRow>
            {showSerialNo && <TableHead className="w-16">Sl. No</TableHead>}
            {columns.map((col) => (
              <TableHead key={col.key} className={col.className}>
                {col.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            Array.from({ length: Math.min(limit, 6) }).map((_, i) => (
              <TableRow key={i} className="animate-pulse">
                {showSerialNo && (
                  <TableCell>
                    <div className="h-4 w-8 rounded bg-muted" />
                  </TableCell>
                )}
                {columns.map((col) => (
                  <TableCell key={col.key}>
                    <div className="h-4 w-24 rounded bg-muted" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : data.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={columns.length + (showSerialNo ? 1 : 0)}
                className="py-12 text-center"
              >
                <p className="text-sm font-semibold text-foreground">
                  {emptyTitle}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {emptyDescription}
                </p>
              </TableCell>
            </TableRow>
          ) : (
            data.map((row, idx) => (
              <TableRow key={rowKey(row)}>
                {showSerialNo && (
                  <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                    {(page - 1) * limit + idx + 1}
                  </TableCell>
                )}
                {columns.map((col) => (
                  <TableCell key={col.key} className={cn(col.className)}>
                    {col.render(row, idx)}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {/* Bottom Pagination */}
      <div className="flex flex-col gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <AppSelect
              value={String(limit)}
              onValueChange={(val) => onLimitChange(Number(val))}
              className="h-8 w-20 text-xs"
              aria-label="Rows per page"
              options={[10, 25, 50, 100].map((opt) => ({
                value: String(opt),
                label: String(opt),
              }))}
            />
          </div>
          <span>
            Showing <strong className="text-foreground">{startEntry}</strong>–
            <strong className="text-foreground">{endEntry}</strong> of{" "}
            <strong className="text-foreground">{total}</strong>
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <span className="mr-2">
            Page <strong className="text-foreground">{page}</strong> of{" "}
            <strong className="text-foreground">{Math.max(1, totalPages)}</strong>
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={page <= 1}
              onClick={() => onPageChange(1)}
              className="h-8 w-8"
              title="First page"
            >
              <ChevronsLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="h-8 w-8"
              title="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="h-8 w-8"
              title="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={page >= totalPages}
              onClick={() => onPageChange(totalPages)}
              className="h-8 w-8"
              title="Last page"
            >
              <ChevronsRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
