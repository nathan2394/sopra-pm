import {
  QA_KATEGORI_LABEL,
  QA_KATEGORI_PENGALI,
  QA_KATEGORI_TONE,
  QA_TONE,
} from "@/lib/constants";
import { summarizeProject } from "@/lib/qaScore";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const COUNTED = ["NOK", "Blm Retest"];

/**
 * Why the score is what it is: every finding still open at NOK / Blm Retest and
 * the points it takes off, biggest first. Tapping a row opens that ticket.
 */
export default function ScoreBreakdown({
  open,
  onOpenChange,
  findings,
  onOpenTicket,
}) {
  const sum = summarizeProject(findings);
  const deductions = findings
    .filter((f) => COUNTED.includes(f.retest_status))
    .map((f) => ({ f, points: QA_KATEGORI_PENGALI[f.kategori] || 0 }))
    .filter((row) => row.points > 0)
    .sort((a, b) => b.points - a.points);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[80dvh] overflow-y-auto rounded-t-2xl"
        data-testid="mobile-score-breakdown"
      >
        <SheetHeader className="text-left">
          <SheetTitle>Score details</SheetTitle>
          <SheetDescription>
            The score starts at 100, minus the points of every unresolved
            finding.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-2">
          {deductions.length === 0 ? (
            <p className="rounded-xl bg-green-50 p-3 text-sm text-green-700">
              No deductions. Full score.
            </p>
          ) : (
            deductions.map(({ f, points }) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onOpenTicket(f.id)}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold text-slate-500">
                    {f.bug_ref}
                  </span>
                  <span className="block truncate text-sm font-medium text-slate-900">
                    {f.title}
                  </span>
                  <span
                    className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      QA_TONE[QA_KATEGORI_TONE[f.kategori]] || QA_TONE.gray
                    }`}
                  >
                    {QA_KATEGORI_LABEL[f.kategori] || f.kategori}
                  </span>
                </span>
                <span className="text-base font-bold tabular-nums text-red-600">
                  −{points}
                </span>
              </button>
            ))
          )}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          {sum.closed} of {sum.total} findings closed. Suggestion and Data are
          worth 0 points.
        </p>
      </SheetContent>
    </Sheet>
  );
}
