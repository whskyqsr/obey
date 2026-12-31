import type { ReactNode } from "react";
import { cx } from "./ui";

/** Round 3: a titled group of rows. A small grey title, an optional count on the right, then a card. */
export function WarmGroup({
  title,
  count,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("mx-4 mb-6 md:mx-6", className)}>
      {(title || count != null || action) && (
        <div className="mb-2 flex items-baseline gap-3 px-1">
          {title && <h2 className="flex-1 text-[13px] font-semibold text-outline">{title}</h2>}
          {action}
          {count != null && <span className="text-[13px] text-outline tabular-nums">{count}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Round 3 card: cream on the page colour, a hairline border, rows split by hairlines. */
export function WarmCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cx("overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest px-4", "divide-y divide-outline-variant", className)}
    >
      {children}
    </div>
  );
}

/** The main action on a row: a small filled accent button. */
export const warmRowButton = "h-9 shrink-0 rounded-lg bg-primary px-4 text-label-large text-on-primary state-layer disabled:opacity-40";
/** A quiet second action: a hairline button. */
export const warmGhostButton =
  "h-9 shrink-0 rounded-lg border border-[var(--md-outline-strong,var(--md-outline-variant))] px-4 text-label-large text-on-surface state-layer disabled:opacity-40";
