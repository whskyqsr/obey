// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const ME = "11111111-1111-4111-8111-111111111111";
const SUB = "22222222-2222-4222-8222-222222222222";
const REL = "33333333-3333-4333-8333-333333333333";
const now = new Date();
const iso = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();
const endOfDayIn = (days: number) => {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
};

const routes: Record<string, unknown> = {
  "/me": {
    user: { id: ME, displayName: "Jake", email: null },
    relationships: [
      {
        id: REL,
        name: "Us",
        members: [
          { userId: ME, displayName: "Jake", role: "dominant" },
          { userId: SUB, displayName: "Sam", role: "submissive" },
        ],
        reschedulePolicy: "request",
        weeklyDelayAllowance: 2,
        anytimeReminder: "20:00",
        createdAt: iso(-100),
      },
    ],
  },
  [`/relationships/${REL}/occurrences`]: [
    { id: "o1", seriesId: "s1", title: "Write lines", assigneeId: SUB, points: 5, originalDate: "2026-01-01", dueAt: iso(2), rescheduled: false, status: "pending", completedAt: null, noteMd: null, steps: [], stepsDone: [], opensAt: null, askMood: false, mood: null, asksJournal: false, journalPrompt: null, journalNoteId: null },
    // All day (due at the end of a local day), and not today: shown with its date.
    { id: "o3", seriesId: "t1", title: "Write lines", assigneeId: SUB, points: 5, originalDate: "2026-01-01", dueAt: endOfDayIn(2), rescheduled: false, status: "pending", completedAt: null, noteMd: null, steps: [], stepsDone: [], opensAt: null, askMood: false, mood: null, asksJournal: false, journalPrompt: null, journalNoteId: null },
    { id: "o2", seriesId: "s1", title: "Stretch", assigneeId: SUB, points: 3, originalDate: "2026-01-01", dueAt: iso(-30), rescheduled: false, status: "submitted", completedAt: iso(-29), noteMd: "done!", steps: [], stepsDone: [], opensAt: null, askMood: false, mood: null, asksJournal: false, journalPrompt: null, journalNoteId: null },
  ],
  [`/relationships/${REL}/reschedules`]: [
    { id: "r1", groupId: null, occurrenceId: "o1", title: "Write lines", requestedBy: SUB, scope: "this", kind: "move", fromDueAt: iso(2), toDueAt: iso(26), reason: "Late shift", status: "requested", createdAt: iso(-1) },
  ],
  [`/relationships/${REL}/tasks`]: [
    {
      id: "t1", relationshipId: REL, title: "Write lines", bodyMd: "", assigneeId: SUB, points: 5, missPenalty: 0, rewardId: null, consequenceId: null,
      proofRequired: false, approvalRequired: true, schedule: { start: "2026-10-01", rule: { freq: "weekly", interval: 2, byWeekday: ["MO", "TH"] } },
      dueTime: "21:00", timezone: "UTC", graceMinutes: 0, steps: [], windowMinutes: null, askMood: false, asksJournal: false, summary: "Every 2 weeks on Mon, Thu", active: true, createdBy: ME, createdAt: iso(-100),
    },
  ],
  ["/tasks/t1/stats"]: { done: 4, missed: 1, excused: 0, rate: 0.8, streak: 2, bestStreak: 3, lastDoneAt: iso(-20) },
  ["/tasks/t1/history"]: [],
  [`/relationships/${REL}/balances`]: [{ userId: SUB, balance: 42 }],
  [`/relationships/${REL}/ledger`]: [{ id: "l1", userId: SUB, delta: 5, kind: "completion", note: "Write lines", createdBy: null, createdAt: iso(-3) }],
  [`/relationships/${REL}/rewards`]: [{ id: "w1", relationshipId: REL, title: "Movie night", bodyMd: "", cost: 30, needsApproval: true, createdAt: iso(-5) }],
  [`/relationships/${REL}/consequences`]: [{ id: "c1", relationshipId: REL, title: "Early bedtime", bodyMd: "", severity: 2, createdAt: iso(-5) }],
  [`/relationships/${REL}/rules`]: [{ id: "u1", relationshipId: REL, title: "Ask before sweets", bodyMd: "", category: "Health", position: 1, createdAt: iso(-5) }],
  [`/relationships/${REL}/notes`]: [
    { id: "n1", relationshipId: REL, authorId: ME, kind: "note", title: "Aftercare", bodyMd: "# Plan\n\n- [ ] blanket", visibility: "shared", tags: ["care"], pinned: true, mood: null, createdAt: iso(-5), updatedAt: iso(-4) },
  ],
};

const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
  const url = new URL(String(input));
  const body = routes[url.pathname];
  if (body === undefined) return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
});

beforeAll(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  window.scrollTo = () => {};
  localStorage.setItem("obey.devUser", ME);
});
afterAll(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("app smoke test (dev auth, mocked API)", () => {
  it("renders every page without crashing", async () => {
    const { initSession } = await import("./auth/session");
    const { App } = await import("./App");
    const { ThemeProvider } = await import("./theme/ThemeProvider");
    const { SnackbarProvider } = await import("./components/ui");
    const { router } = await import("./router");
    await initSession();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <SnackbarProvider>
            <App />
          </SnackbarProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );

    await screen.findByText(/^(Good (morning|afternoon|evening), Jake|\w+ (morning|afternoon|evening|night))\.$/);
    await screen.findByText(/waiting on you\./);
    expect(await screen.findByLabelText(/^Needs you · /)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => (init?.headers as Record<string, string> | undefined)?.["X-Dev-User"] === ME)).toBe(true);
    expect(document.getElementById("obey-theme")?.textContent).toContain("--md-primary");

    const visit = async (to: string, text: string | RegExp) => {
      await act(() => router.navigate({ to } as never));
      await waitFor(() => expect(screen.getAllByText(text).length).toBeGreaterThan(0));
    };
    await visit("/calendar", "Week");
    await visit("/us", "Your dynamic");
    await visit("/tasks", /Every 2 weeks on Mon, Thu at 9:00\s?PM/);
    await visit("/tasks/t1", "streak");
    await visit("/tasks/t1", /, all day$/);
    await visit("/tasks/t1/edit", "Edit task");
    await visit("/tasks/t1/history", "History");
    await visit("/tasks/new", "New task");
    await visit("/rewards", "Movie night");
    await visit("/consequences", "Early bedtime");
    await visit("/rules", "Ask before sweets");
    await visit("/notes", "Aftercare");
    await visit("/notes/n1", "blanket");
    await visit("/settings", "Theme and accent");
    await visit("/settings/look", "Accent");
    await visit("/settings/features", "Limits");

    // Kits from a new task, then Back: the task as it was left, not Us (Jake, 2026-12-30).
    await visit("/tasks/new", "New task");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Fold laundry" } });
    fireEvent.click(screen.getByLabelText("Start from a kit"));
    await screen.findByText("Starter kits");
    fireEvent.click(await screen.findByRole("button", { name: "New task" }));
    await waitFor(() => expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Fold laundry"));
    // Cancelling drops what was typed, so the next new task starts empty.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByLabelText("Title")).toBeNull());
    await visit("/tasks/new", "New task");
    expect(((await screen.findByLabelText("Title")) as HTMLInputElement).value).toBe("");
    // Walking every page takes 2 to 4 s on a CI runner, too close to Vitest's 5 s default.
  }, 20_000);
});
