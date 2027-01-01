/**
 * The round 3 kit: every pattern the new screens repeat, built only from theme tokens so the same screen works in Warm
 * and in Classic (design/WARM.md, "Components"). New screens use these instead of their own versions; the design check
 * fails on raw colours, px sizes and corner sizes in screen files. Android mirrors each one in ui/kit/Kit.kt with the
 * same name.
 *
 * Changes to this file go through the build thread (design/WARM.md, "Who edits what").
 */
import { Children, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Diamond, Icon, IconButton, Spinner, cx } from "./ui";
import { warmLook } from "../lib/design";
import { useMediaQuery } from "../lib/useMediaQuery";

// ---------- Page

/**
 * The header's switch between a page's two views (Week/Month, Rules/Protocols, Notes/Journal): one icon button that
 * shows the view you'd switch to. Goes in PageHeader's `tools`.
 */
export function ViewToggle<T extends string>({ value, views, onChange }: { value: T; views: [ToggleView<T>, ToggleView<T>]; onChange(v: T): void }) {
  const other = views[0].id === value ? views[1] : views[0];
  return <IconButton icon={other.icon} label={`Show ${other.label.toLowerCase()}`} onClick={() => onChange(other.id)} />;
}
export type ToggleView<T extends string> = { id: T; icon: string; label: string };

/** The page's main figure in a card: a big number, what it counts, and one action or icon on the right (boards 061, 064). */
export function Summary({ value, label, action, children }: { value: ReactNode; label: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mx-4 mb-6 rounded-xl border border-outline-variant bg-surface-container-lowest px-5 py-5 md:mx-6">
      <div className="flex items-center gap-3">
        <span className="font-serif text-stat text-on-surface tabular-nums">{value}</span>
        <span className="flex-1 self-end pb-1 text-row-sub text-outline">{label}</span>
        {action}
      </div>
      {children}
    </div>
  );
}

/** Up to three small figures side by side, each in its own card: "91%" over "on time" (board 100). */
export function Figures({ children }: { children: ReactNode }) {
  return <div className="mx-4 mb-6 grid auto-cols-fr grid-flow-col gap-3 md:mx-6">{children}</div>;
}

export function Figure({ value, label }: { value: ReactNode; label: ReactNode }) {
  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3.5">
      <span className="block font-serif text-panel-title leading-tight text-on-surface tabular-nums">{value}</span>
      <span className="block text-row-sub text-outline">{label}</span>
    </div>
  );
}

/**
 * The round 3 tick box (6px corners): hairline when off; filled accent with a white check when on; filled red with "!"
 * when missed; grey with a dash when let off. Use as a `ListRow` lead, or inside a button that ticks it.
 */
export function Check({ on, tone = "accent", size = 22 }: { on: boolean; tone?: "accent" | "missed" | "off"; size?: number }) {
  // Classic (design/WARM.md): the current design's diamond in the same place.
  if (!warmLook) {
    const state = tone === "missed" ? "owed" : tone === "off" ? "off" : on ? "done" : "open";
    return (
      <span className="grid shrink-0 place-items-center" style={{ width: size, height: size }}>
        <Diamond state={state} size={Math.round(size * 0.6)} />
      </span>
    );
  }
  const filled = on || tone === "missed" || tone === "off";
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cx(
        "grid shrink-0 place-items-center rounded-[6px]",
        !filled && "border-[1.5px] border-outline-strong",
        filled && tone === "accent" && "bg-primary text-on-primary",
        tone === "missed" && "bg-error text-on-error",
        tone === "off" && "border-[1.5px] border-outline bg-surface-container-high text-on-surface-variant",
      )}
    >
      {filled && <Icon name={tone === "missed" ? "priority_high" : tone === "off" ? "remove" : "check"} size={Math.round(size * 0.75)} />}
    </span>
  );
}

// ---------- Lists

/** A titled group: a small grey title, an optional count or action on the right, then its content (usually `Rows` of `ListRow`). */
export function Group({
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
        <div className="mb-2 flex min-h-5 items-baseline gap-3 px-1">
          {title && <h2 className="flex-1 text-group text-outline">{title}</h2>}
          {action}
          {count != null && <span className="text-group text-outline tabular-nums">{count}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * How many columns a row of action tiles gets: up to five share one row, six or more split into even rows (6 as 3 + 3,
 * 7 as 4 + 3, 8 as 4 + 4), so no tile is ever left alone on a row. Android's `tileColumns` is the same rule.
 */
export function tileColumns(n: number): number {
  return n <= 5 ? Math.max(n, 1) : Math.ceil(n / 2);
}

const TILE_COLS = ["grid-cols-1", "grid-cols-1", "grid-cols-2", "grid-cols-3", "grid-cols-4", "grid-cols-5"];

/** A panel's action tiles (board 014): one row of equal tiles, or even rows when there are more than five. Put each label in a `data-tile-label` span. */
export function TileGrid({ children }: { children: ReactNode }) {
  const n = Children.toArray(children).filter(Boolean).length;
  // With large text or a very narrow screen a label may not fit five across; then it splits evenly (5 as 3 + 2)
  // rather than cutting or breaking a word.
  const ref = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || n < 4 || n > 5) return;
    const check = () => {
      // The room each tile would have five across, against each label's own width (labels never wrap).
      const room = (el.clientWidth - (parseFloat(getComputedStyle(el).columnGap) || 0) * (n - 1)) / n;
      const widest = Math.max(...[...el.querySelectorAll<HTMLElement>("[data-tile-label]")].map((l) => l.offsetWidth));
      setSplit(widest > room - 2); // 2: the tile's border
    };
    check();
    document.fonts?.ready.then(check);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);
  const cols = split && n <= 5 ? Math.ceil(n / 2) : tileColumns(n);
  return (
    <div ref={ref} className={cx("grid gap-1 md:gap-2", TILE_COLS[cols])}>
      {children}
    </div>
  );
}

/** A plain card with no rows of its own: a desktop day column, a block of text. `active` outlines it in the accent. */
export function Tile({ children, className, active, tint }: { children?: ReactNode; className?: string; active?: boolean; tint?: boolean }) {
  return (
    <div
      className={cx(
        "rounded-xl border",
        tint ? "border-transparent bg-primary-container" : "bg-surface-container-lowest",
        !tint && (active ? "border-2 border-primary/40" : "border-outline-variant"),
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * One thing waiting on someone in Today's Needs you (boards 029–033): who it's from and when on a quiet line, then the
 * sentence, anything they sent, and the buttons. `missed` tints it for a miss.
 */
export function NeedsCard({ avatar, name, meta, missed, children }: { avatar: ReactNode; name: string; meta?: ReactNode; missed?: boolean; children: ReactNode }) {
  return (
    <div className={cx("flex flex-col gap-3 rounded-xl border p-4", missed ? "border-transparent bg-error-container/60" : "border-outline-variant bg-surface-container-lowest")}>
      <div className="flex min-w-0 items-center gap-2.5 text-row-sub text-on-surface-variant">
        {avatar}
        <span className="truncate">{[name, meta].filter(Boolean).join(" · ")}</span>
      </div>
      {children}
    </div>
  );
}

/** A card of rows split by hairlines. */
export function Rows({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("divide-y divide-outline-variant overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest px-4", className)}>
      {children}
    </div>
  );
}

/**
 * One row in `Rows`: an optional lead (icon, avatar, checkbox), a title with a grey line under it, and a trailing part
 * (a `RowButton`, a value, or nothing). With `onClick` the whole row is a button and gets a chevron unless `trailing` is
 * given. `dim` greys it out (can't afford it yet, ended, paused).
 */
export function ListRow({
  title,
  sub,
  lead,
  trailing,
  onClick,
  label,
  dim,
  chevron,
  leadSeparate,
  danger,
}: {
  title: ReactNode;
  sub?: ReactNode;
  lead?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  /** The row's accessible name when it's a button and the title alone isn't enough ("Edit “Breakfast in bed”"). */
  label?: string;
  dim?: boolean;
  /** Show the chevron even with a trailing part. */
  chevron?: boolean;
  /** A row that ends or removes something ("End the dynamic", "Delete for me"): title in the error colour. */
  danger?: boolean;
  /** The lead is its own button (a checkbox to tick off); only the rest of the row opens it, with no chevron unless asked. */
  leadSeparate?: boolean;
}) {
  const body = (
    <>
      {lead && <span className="flex shrink-0 items-center text-primary">{lead}</span>}
      <span className="min-w-0 flex-1">
        <span className={cx("block text-row", danger ? "text-error" : dim ? "text-outline" : "text-on-surface")}>{title}</span>
        {sub && <span className={cx("block text-row-sub tabular-nums", dim ? "text-outline/70" : "text-outline")}>{sub}</span>}
      </span>
      {trailing}
      {onClick && (chevron || !trailing) && <Icon name="chevron_right" size={20} className="text-outline" />}
    </>
  );
  if (onClick && leadSeparate && lead)
    return (
      <div className="flex min-h-14 items-center gap-1">
        <span className="-ml-2 flex shrink-0 items-center">{lead}</span>
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          className="state-layer -mr-4 flex min-h-14 min-w-0 flex-1 items-center gap-3 py-3 pr-4 pl-1 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className={cx("block text-row", danger ? "text-error" : dim ? "text-outline" : "text-on-surface")}>{title}</span>
            {sub && <span className={cx("block text-row-sub tabular-nums", dim ? "text-outline/70" : "text-outline")}>{sub}</span>}
          </span>
          {trailing}
          {chevron && <Icon name="chevron_right" size={20} className="text-outline" />}
        </button>
      </div>
    );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="state-layer -mx-4 flex min-h-14 w-[calc(100%+2rem)] items-center gap-3 px-4 py-3 text-left"
    >
      {body}
    </button>
  ) : (
    <div className="flex min-h-14 items-center gap-3 py-3">{body}</div>
  );
}

/** A plain value at the end of a row ("On", "3 days", "Jan 4"). */
/** One row in `Rows` that ticks on and off: a checkbox, its words and nothing else ("Everyone in it is 18 or over"). */
export function TickRow({ on, onChange, title, sub }: { on: boolean; onChange(on: boolean): void; title: ReactNode; sub?: ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={() => onChange(!on)} className="state-layer flex min-h-14 w-full items-center gap-3 py-3 text-left">
      <Check on={on} />
      <span className="min-w-0 flex-1">
        <span className="block text-row text-on-surface">{title}</span>
        {sub && <span className="block text-row-sub text-outline">{sub}</span>}
      </span>
    </button>
  );
}

export function RowValue({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-row-sub text-outline">{children}</span>;
}

/** Status words in a row or a sub line, coloured by what they mean. */
export function Status({ tone = "muted", children }: { tone?: "done" | "missed" | "waiting" | "muted" | "accent"; children: ReactNode }) {
  return (
    <span
      className={cx(
        tone === "done" && "text-primary",
        tone === "missed" && "text-error",
        tone === "waiting" && "text-warn",
        tone === "muted" && "text-outline",
        tone === "accent" && "text-primary",
      )}
    >
      {children}
    </span>
  );
}

/** Nothing here yet: a quiet icon, a line, and at most one action. Inside a page, not a full screen. */
export function EmptyState({ icon, title, body, action }: { icon: string; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-outline-variant px-6 py-8 text-center">
      <Icon name={icon} size={28} className="text-outline" />
      <div className="text-row text-on-surface">{title}</div>
      {body && <div className="max-w-sm text-row-sub text-outline">{body}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// ---------- Buttons

type BtnProps = { children: ReactNode; onClick?: () => void; disabled?: boolean; busy?: boolean; label?: string; type?: "button" | "submit" };

/** The main action on a row ("Spend", "Give it"): small, filled accent. */
export function RowButton({ children, onClick, disabled, busy, label, type = "button" }: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={label}
      className="state-layer inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-primary px-4 text-label-large text-on-primary disabled:opacity-40"
    >
      {busy ? <Spinner size={16} /> : children}
    </button>
  );
}

/** A quiet second action ("Adjust", "Excuse", "Cancel"): small, hairline. */
export function GhostButton({ children, onClick, disabled, busy, label, type = "button" }: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={label}
      className="state-layer inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-outline-strong px-4 text-label-large text-on-surface disabled:opacity-40"
    >
      {busy ? <Spinner size={16} /> : children}
    </button>
  );
}

/** A panel's or page's one main action ("Save", "Send"): full width, filled accent. */
export function PrimaryButton({ children, onClick, disabled, busy, label, type = "button", tone = "accent" }: BtnProps & { tone?: "accent" | "danger" }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={label}
      className={cx(
        "state-layer inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg text-label-large disabled:opacity-40",
        tone === "danger" ? "bg-error text-on-error" : "bg-primary text-on-primary",
      )}
    >
      {busy ? <Spinner size={18} /> : children}
    </button>
  );
}

/** A text-only action under a list or at the bottom of a panel ("History", "Delete reward"). */
export function TextAction({ children, onClick, tone = "accent" }: { children: ReactNode; onClick(): void; tone?: "accent" | "danger" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx("state-layer rounded-md px-1 py-2 text-label-large", tone === "danger" ? "text-error" : "text-primary")}
    >
      {children}
    </button>
  );
}

// ---------- Chips

/**
 * Pick one: chips on a soft track that scrolls sideways (board 065, "What it does"). For a yes/no use `SwitchRow`; for
 * more than about five options use a `Row` that opens a panel.
 */
export function Chips<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange(v: T): void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-4 shrink-0 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="inline-flex gap-1 rounded-lg bg-surface-container-high p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={cx(
              "state-layer h-9 shrink-0 rounded-md px-3 text-label-large whitespace-nowrap",
              o.value === value ? "bg-surface-container-lowest text-on-surface shadow-elev-1" : "text-on-surface-variant",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A setting chip on a form (who, when, points): outlined, filled accent once it has a value; tap opens its panel. */
export function ToggleChip({ icon, children, on, onClick }: { icon?: string; children: ReactNode; on?: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        "state-layer inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-label-large",
        on ? "border-primary bg-primary text-on-primary" : "border-outline-strong text-on-surface",
      )}
    >
      {icon && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

// ---------- Form fields

/** A labelled field: the label above, then the control (`TextInput`, `TextBox`, `Chips`, …). */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-field-label text-on-surface-variant">{label}</span>
      {children}
      {hint && <span className="text-meta text-outline">{hint}</span>}
    </label>
  );
}

const inputClass =
  "w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-4 text-row text-on-surface outline-none placeholder:text-outline focus:border-primary";

/** A one-line text or number box. Put it in a `Field`. */
export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input data-field {...props} className={cx(inputClass, "h-12")} />;
}

/** A few lines of text. Put it in a `Field`. */
export function TextBox(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea data-field rows={3} {...props} className={cx(inputClass, "min-h-24 resize-y py-3")} />;
}

/** A list of options in a box, for a long fixed list (lock time). Put it in a `Field`. */
export function SelectBox({ value, onChange, children }: { value: string; onChange(v: string): void; children: ReactNode }) {
  return (
    <span className="relative block">
      <select data-field value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputClass, "h-12 appearance-none pr-10")}>
        {children}
      </select>
      <Icon name="expand_more" size={20} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-outline" />
    </span>
  );
}

/** Yes/no settings grouped in a card of switch rows. */
export function SwitchRows({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface-container-lowest px-4">{children}</div>;
}

export function SwitchRow({
  label,
  sub,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  sub?: ReactNode;
  checked: boolean;
  onChange(v: boolean): void;
  disabled?: boolean;
}) {
  return (
    <label className={cx("flex min-h-14 items-center gap-3 py-3", disabled ? "opacity-50" : "cursor-pointer")}>
      <span className="min-w-0 flex-1">
        <span className="block text-row text-on-surface">{label}</span>
        {sub && <span className="block text-row-sub text-outline">{sub}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className={cx(
          "relative h-7 w-12 shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-primary",
          checked ? "bg-primary" : "bg-surface-container-highest",
        )}
      >
        <span className={cx("absolute top-1 size-5 rounded-full bg-surface-container-lowest shadow-elev-1 transition-all", checked ? "left-6" : "left-1")} />
      </span>
    </label>
  );
}

// ---------- Panels

/**
 * Whether [value] differs from what it was when the form opened: pass it everything the form edits, and hand the
 * answer to `Panel`'s `dirty`. Compared as JSON, so plain objects and arrays work.
 */
export function useDirty(value: unknown): boolean {
  const json = JSON.stringify(value ?? null);
  const first = useRef(json);
  return json !== first.current;
}

/**
 * The slide-up panel for anything you fill in or pick from (forms, pickers, a task's actions). On desktop (1024px and
 * up) it opens as a drawer on the right. A title with a close button, the content, then `footer` (usually a
 * `PrimaryButton`) pinned at the bottom.
 *
 * A form passes `dirty` (see `useDirty`) once anything in it has changed: then a tap outside, a swipe down, Escape or
 * the close button asks "Discard changes?" first, so nothing typed is lost by accident (Jake, Jan 1 2027). The form's
 * own Save or Cancel still call `onClose` straight away.
 */
export function Panel({
  open,
  onClose,
  title,
  children,
  footer,
  dirty = false,
}: {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  dirty?: boolean;
}) {
  const wide = useMediaQuery("(min-width: 1024px)");
  const ref = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const rawClose = useRef(onClose);
  rawClose.current = onClose;
  const closeRef = useRef(() => (dirtyRef.current ? setAsking(true) : rawClose.current()));
  const guardedClose = () => closeRef.current();
  useEffect(() => {
    if (!open) setAsking(false);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("[role=alertdialog]") && closeRef.current();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input,textarea,select")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);
  // On phones, dragging the handle or the title row down more than 80px closes the panel, as on Android.
  const drag = useRef<{ y: number; id: number } | null>(null);
  const swipe = {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      drag.current = { y: e.clientY, id: e.pointerId };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (drag.current?.id !== e.pointerId || !ref.current) return;
      const dy = Math.max(0, e.clientY - drag.current.y);
      ref.current.style.transform = dy ? `translateY(${dy}px)` : "";
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (drag.current?.id !== e.pointerId) return;
      const dy = e.clientY - drag.current.y;
      drag.current = null;
      if (ref.current) ref.current.style.transform = "";
      if (dy > 80) closeRef.current();
    },
    onPointerCancel: () => {
      drag.current = null;
      if (ref.current) ref.current.style.transform = "";
    },
  };
  if (!open) return null;
  return createPortal(
    <div className={cx("fixed inset-0 z-50 flex", wide ? "justify-end" : "items-end justify-center")}>
      <div className="absolute inset-0 animate-fade-in bg-scrim/40" onClick={guardedClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        className={cx(
          "relative flex flex-col bg-surface-container-lowest text-on-surface shadow-elev-3",
          wide
            ? "h-full w-[440px] animate-fade-in border-l border-outline-variant"
            : "max-h-[92dvh] w-full animate-sheet-up rounded-t-2xl pb-[env(safe-area-inset-bottom)] md:max-w-[560px]",
        )}
      >
        {!wide && <div {...swipe} className="mx-auto mt-3 h-1 w-9 touch-none rounded-full bg-outline-variant" />}
        <div {...(wide ? {} : swipe)} className={cx("flex items-center gap-2 px-5", wide ? "pt-6 pb-2" : "pt-4 pb-2 touch-none")}>
          <h2 className="min-w-0 flex-1 font-serif text-panel-title text-on-surface">{title}</h2>
          <IconButton icon="close" label="Close" onClick={guardedClose} className="-mr-2" />
        </div>
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 pt-2 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0">{children}</div>
        {footer && <div className="flex flex-col gap-2 px-5 pt-2 pb-5">{footer}</div>}
      </div>
      <Confirm
        open={asking}
        title="Discard changes?"
        body="What you've typed here won't be kept."
        action="Discard"
        cancel="Keep editing"
        danger
        onConfirm={() => {
          setAsking(false);
          rawClose.current();
        }}
        onClose={() => setAsking(false)}
      />
    </div>,
    document.body,
  );
}

/**
 * A short yes/no question in a centred box (board 111): a title, one line on what happens, then Cancel and the action.
 * Anything with a field or a choice is a `Panel` instead.
 */
export function Confirm({
  open,
  title,
  body,
  action,
  danger,
  busy,
  cancel = "Cancel",
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body?: ReactNode;
  action: string;
  danger?: boolean;
  busy?: boolean;
  /** The button that backs out; "Cancel" unless the question reads better with its own words ("Keep editing"). */
  cancel?: string;
  onConfirm(): void;
  onClose(): void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6">
      <div className="absolute inset-0 animate-fade-in bg-scrim/40" onClick={onClose} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-sm animate-fade-in rounded-2xl bg-surface-container-lowest p-6 shadow-elev-3"
      >
        <h2 className="font-serif text-panel-title text-on-surface">{title}</h2>
        {body && <p className="mt-2 text-row-sub text-on-surface-variant">{body}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="state-layer h-10 rounded-lg px-4 text-label-large text-primary">
            {cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={cx(
              "state-layer h-10 rounded-lg px-4 text-label-large disabled:opacity-40",
              danger ? "bg-error-container text-on-error-container" : "bg-primary text-on-primary",
            )}
          >
            {action}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** `ask({ title, body, action, danger }, onYes)` plus the `Confirm` to render once on the page. */
export function useAsk(): [(q: { title: string; body?: ReactNode; action: string; danger?: boolean }, onYes: () => void) => void, ReactNode] {
  const [q, setQ] = useState<{ title: string; body?: ReactNode; action: string; danger?: boolean; onYes(): void } | null>(null);
  const el = (
    <Confirm
      open={!!q}
      title={q?.title ?? ""}
      body={q?.body}
      action={q?.action ?? ""}
      danger={q?.danger}
      onClose={() => setQ(null)}
      onConfirm={() => {
        q?.onYes();
        setQ(null);
      }}
    />
  );
  return [(question, onYes) => setQ({ ...question, onYes }), el];
}
