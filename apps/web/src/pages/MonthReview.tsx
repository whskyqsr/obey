import type { MonthSummary } from "../api/types";
import { ReviewScreen } from "../screens/ReviewScreen";

/** A focus for each month, how it's going, and a look back on it together at the end. */
export function MonthReviewPage() {
  return <ReviewScreen />;
}

/**
 * The sub's moods across the month as a line. Deliberately no average and nothing set against last month, so mood
 * never reads as a score.
 */
export function MonthMoodLine({ month, moods }: { month: string; moods: MonthSummary["moods"] }) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const days = new Date(y, m, 0).getDate();
  const W = 300;
  const H = 64;
  const pts = moods.map((e) => {
    const d = new Date(e.at);
    const x = ((d.getDate() - 1 + (d.getHours() * 60 + d.getMinutes()) / 1440) / days) * W;
    return { x, y: H - 6 - ((e.mood - 1) / 4) * (H - 12) };
  });
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="mt-4 mb-1 h-20 w-full overflow-visible"
      role="img"
      aria-label={`${moods.length} moods this month`}
    >
      {pts.length > 1 ? (
        <polyline
          points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          className="stroke-on-surface"
          strokeWidth={1.5}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : (
        <circle cx={pts[0]!.x} cy={pts[0]!.y} r={3} className="fill-on-surface" />
      )}
    </svg>
  );
}

