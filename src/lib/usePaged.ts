"use client";

import { useState } from "react";

export const PAGE_SIZES = [25, 50, 75, 100] as const;

/** Client-side pagination over an already-loaded (and filtered) list. */
export function usePaged<T>(items: T[], sizes: readonly number[] = PAGE_SIZES) {
  const [size, setSize] = useState(sizes[0]);
  const [page, setPage] = useState(1);

  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / size));

  // Stays in range when the list shrinks (search, filter, size change).
  const current = Math.min(page, pageCount);

  const start = (current - 1) * size;
  const pageItems = items.slice(start, start + size);

  return {
    pageItems,
    page: current,
    setPage,
    size,
    setSize: (n: number) => {
      setSize(n);
      setPage(1);
    },
    sizes,
    pageCount,
    total,
    start,
  };
}
