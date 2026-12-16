"use client";

import { useEffect, useState } from "react";

export function usePagedList<T>(items: T[], resetKey: string, size = 10) {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [resetKey]);
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pageCount);
  const rows = items.slice((current - 1) * size, current * size);
  const pager = items.length > size ? <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0eaed] px-5 py-3 text-xs text-[#6c5962]"><span>{(current - 1) * size + 1}–{Math.min(current * size, items.length)} / {items.length}</span><div className="flex gap-1"><button type="button" disabled={current <= 1} onClick={() => setPage(current - 1)} className="h-8 rounded-lg border border-[#eadfe4] px-3 font-semibold disabled:opacity-40">Trước</button><button type="button" disabled={current >= pageCount} onClick={() => setPage(current + 1)} className="h-8 rounded-lg border border-[#eadfe4] px-3 font-semibold disabled:opacity-40">Sau</button></div></div> : null;
  return { rows, pager };
}
