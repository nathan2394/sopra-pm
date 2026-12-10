import { useState } from "react";
import { Button } from "@/components/ui/button";

const SIZE = 10;

// resetKey berisi filter aktif: kalau berubah, kembali ke halaman 1.
export function usePagination(rows, resetKey) {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  const pages = Math.max(1, Math.ceil(rows.length / SIZE));
  const page = state.key === resetKey ? Math.min(state.page, pages) : 1;
  const start = (page - 1) * SIZE;

  return {
    pageRows: rows.slice(start, start + SIZE),
    page,
    pages,
    total: rows.length,
    from: rows.length ? start + 1 : 0,
    to: Math.min(start + SIZE, rows.length),
    setPage: (next) => setState({ key: resetKey, page: next }),
  };
}

export default function TablePager({ page, pages, total, from, to, setPage }) {
  if (total <= SIZE) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-500">
      <span>
        Menampilkan {from}–{to} dari {total}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Sebelumnya
        </Button>
        <span>
          {page} / {pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page === pages}
          onClick={() => setPage(page + 1)}
        >
          Berikutnya
        </Button>
      </div>
    </div>
  );
}
