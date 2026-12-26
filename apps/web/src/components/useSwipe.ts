import { useRef, useState, type MouseEvent, type PointerEvent } from "react";

/** What a swipe does: its word and whether it's the ink one (Done) or a quiet one. */
export type SwipeAction = { label: string; ink?: boolean; run(): void };

/** How far the row must travel, as a share of its width, before letting go acts. Android's SwipeableRow uses the same. */
const TRIGGER = 0.4;
/** How far the row can be pulled, as a share of its width. */
const REACH = 0.6;

/**
 * Touch swipes on a row, like Gmail: right runs `start`, left runs `end`, and the row springs back. Only distance
 * counts, so a brush of the thumb does nothing; `armed` says when letting go will act. Only touch, so a mouse still
 * selects text; vertical scrolling wins until the finger has clearly moved sideways.
 */
export function useSwipe(start: SwipeAction | null, end: SwipeAction | null) {
  const [dx, setDx] = useState(0);
  const from = useRef<{
    x: number;
    y: number;
    id: number;
    sideways: boolean;
    width: number;
  } | null>(null);
  const swiped = useRef(false);
  const last = useRef(0);
  const [width, setWidth] = useState(0);
  const clamp = (v: number, w: number) => Math.max(end ? -w * REACH : 0, Math.min(start ? w * REACH : 0, v));
  const handlers = {
    onPointerDown(e: PointerEvent) {
      if (e.pointerType !== "touch" || (!start && !end)) return;
      from.current = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        sideways: false,
        width: (e.currentTarget as Element).getBoundingClientRect().width,
      };
      swiped.current = false;
    },
    onPointerMove(e: PointerEvent) {
      const f = from.current;
      if (!f || f.id !== e.pointerId) return;
      const mx = e.clientX - f.x;
      const my = e.clientY - f.y;
      if (!f.sideways) {
        if (Math.abs(my) > 10) return void (from.current = null);
        if (Math.abs(mx) < 12) return;
        f.sideways = true;
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      }
      const t = f.width * TRIGGER;
      const next = clamp(mx, f.width);
      // A tick where the phone allows it, as on Android, when the swipe crosses the point where it acts.
      if (Math.abs(last.current) < t !== Math.abs(next) < t) navigator.vibrate?.(10);
      last.current = next;
      setWidth(f.width);
      setDx(next);
    },
    onPointerUp() {
      const f = from.current;
      from.current = null;
      if (!f?.sideways) return;
      swiped.current = true;
      // Read the distance from the ref: the lift can come before React has drawn the last move.
      const t = f.width * TRIGGER;
      if (last.current >= t) start?.run();
      else if (last.current <= -t) end?.run();
      last.current = 0;
      setDx(0);
    },
    onPointerCancel() {
      from.current = null;
      last.current = 0;
      setDx(0);
    },
    // A swipe that ends over the row's link shouldn't also open the task.
    onClickCapture(e: MouseEvent) {
      if (swiped.current) {
        swiped.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
  const armed = width > 0 && Math.abs(dx) >= width * TRIGGER;
  return { dx, armed, handlers, shown: dx > 0 ? start : dx < 0 ? end : null };
}
