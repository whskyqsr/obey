
import { StatsScreen } from "../screens/StatsScreen";

/**
 * Mockup 26: three serif numbers, then each task as a line with an ink bar, and points earned, spent and lost. Over
 * time, weekdays and mood follow on hairlines.
 */
export function StatsPage(props: { month?: string; who?: string } = {}) {
  return <StatsScreen {...props} />;
}

