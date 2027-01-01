import { useNavigate, useRouter } from "@tanstack/react-router";
import { FORM_PARAM, isWarm } from "./design";
import { useMediaQuery } from "./useMediaQuery";

/**
 * Opens the task form: a right-side drawer over the current page on a round 3 desktop (board 123), its own page
 * everywhere else. `id` edits that task; leave it out for a new one. `start` seeds a new task's date.
 */
/** True while the drawer open now was opened by a push from the page under it, so Back is the way to close it. */
let pushed = false;

export function useOpenTaskForm() {
  const navigate = useNavigate();
  const router = useRouter();
  const wide = useMediaQuery("(min-width: 1024px)");
  return (opts: { id?: string; start?: string } = {}) => {
    if (isWarm && wide) {
      const loc = router.state.location;
      const search = { ...(loc.search as Record<string, unknown>), [FORM_PARAM]: opts.id ? `task:${opts.id}` : "task", ...(opts.start ? { formStart: opts.start } : {}) };
      pushed = true;
      return void navigate({ to: loc.pathname, search: search as never });
    }
    if (opts.id) return void navigate({ to: "/tasks/$taskId/edit", params: { taskId: opts.id } });
    return void navigate({ to: "/tasks/$taskId", params: { taskId: "new" }, search: opts.start ? { start: opts.start } : {} });
  };
}

/** Closes the drawer by going back to the page under it (the entry before it opened), or by dropping the param. */
export function useCloseTaskForm() {
  const navigate = useNavigate();
  const router = useRouter();
  return () => {
    if (pushed) {
      pushed = false;
      return router.history.back();
    }
    const loc = router.state.location;
    const rest = { ...(loc.search as Record<string, unknown>) };
    delete rest[FORM_PARAM];
    delete rest.formStart;
    void navigate({ to: loc.pathname, search: rest as never, replace: true });
  };
}
