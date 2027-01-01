import { Suspense, lazy, useEffect } from "react";
import { importPage } from "./lib/staleBuild";
import { createRootRoute, createRoute, createRouter, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { AppShell } from "./components/AppShell";
import { WarmShell } from "./components/WarmShell";
import { isWarm, warmLook } from "./lib/design";
import { MorePage } from "./pages/More";
import type { Features } from "./api/types";
import { BackLink, Button, Empty, ErrorBox, Loading, PageHeader } from "./components/ui";
import { linkedRel, useRel } from "./lib/relationship";
import { startWelcome, useWelcome } from "./lib/welcome";
import { CalendarPage } from "./pages/Calendar";
import { ConsequencesPage } from "./pages/Consequences";
import { DynamicPage, PeoplePage, HowItWorksPage } from "./pages/Dynamic";
import { AiAccessPage } from "./pages/AiAccess";
import { MoodChartScreen, MoodSettingsScreen } from "./screens/MoodCheckinScreen";
import { AdminReportsPage } from "./pages/AdminReports";
import { NoteRoutePage, NotesPage } from "./pages/Notes";
import { Onboarding } from "./pages/Onboarding";
import { AddDynamicScreen } from "./screens/SetupCard";
import { RewardsPage } from "./pages/Rewards";
import { ProtocolsPage } from "./pages/Protocols";
import { RuleLogPage } from "./pages/RuleLog";
import { StatsPage } from "./pages/Stats";
import { MonthReviewPage } from "./pages/MonthReview";
import { AgreementPage } from "./pages/Agreement";
import { LimitsEditPage, LimitsPage, LimitsProfilePage } from "./pages/Limits";
import { AftercarePage, ScenePage, ScenesPage } from "./pages/Scenes";
import { ChastityPage } from "./pages/Chastity";
import { PlacesPage } from "./pages/Places";
import { LocationPage } from "./pages/LocationPage";
import { CurfewPage } from "./pages/Curfew";
import { KitPage, KitsPage, NewKitPage, SharedKitPage } from "./pages/Kits";
import { RulesPage } from "./pages/Rules";
import { SETTINGS_SECTIONS, SettingsPage, type SettingsSection } from "./pages/Settings";
import { TaskEditorPage } from "./pages/TaskEditor";
import { TasksPage } from "./pages/Tasks";
import { TodayPage } from "./pages/Today";
import { UsPage } from "./pages/Us";
import { Welcome } from "./pages/Welcome";

// The notes editor pulls in TipTap/ProseMirror; load it on demand.
const NoteEditorPage = lazy(importPage(() => import("./pages/NoteEditor").then((m) => ({ default: m.NoteEditorPage }))));
// The task page renders Markdown details with the same editor.
const TaskPage = lazy(importPage(() => import("./pages/TaskPage").then((m) => ({ default: m.TaskPage }))));
const TaskHistoryPage = lazy(importPage(() => import("./pages/TaskPage").then((m) => ({ default: m.TaskHistoryPage }))));
const ProtocolPage = lazy(importPage(() => import("./pages/ProtocolPage").then((m) => ({ default: m.ProtocolPage }))));

/** The app, or the first-run setup for a dynamic someone just started or joined. */
function Root() {
  const { rel, me, select } = useRel();
  useLinkedRel(rel.id, (id) => me.relationships.some((r) => r.id === id) && select(id));
  return useWelcome() === rel.id ? <Welcome /> : warmLook ? <WarmShell /> : <AppShell />;
}

/**
 * A notification's link names its dynamic as `?rel=`. The first page load already opened in it (RelationshipProvider);
 * this covers links followed while the app is open, then drops the parameter so it doesn't linger in the address.
 */
function useLinkedRel(current: string, select: (id: string) => void) {
  const router = useRouter();
  const search = useRouterState({ select: (s) => s.location.searchStr });
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    const linked = linkedRel(search);
    if (!linked) return;
    if (linked !== current) select(linked);
    const q = new URLSearchParams(search);
    q.delete("rel");
    const rest = q.toString();
    router.history.replace(rest ? `${path}?${rest}` : path);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
}

const rootRoute = createRootRoute({
  component: Root,
  notFoundComponent: () => <ErrorBox error="Page not found." />,
});

const page = <P extends string>(path: P, component: () => React.ReactNode) => createRoute({ getParentRoute: () => rootRoute, path, component });

const todayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  // `task` is the task open in the side panel on wide screens.
  validateSearch: (s: Record<string, unknown>): { task?: string } => (typeof s.task === "string" ? { task: s.task } : {}),
  component: function TodayRoute() {
    const { task } = todayRoute.useSearch();
    return (
      <TodayPage
        selected={task}
        renderTask={(id, close) => (
          <Suspense fallback={<Loading />}>
            <TaskPage taskId={id} onClose={close} />
          </Suspense>
        )}
      />
    );
  },
});

const settingsSectionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings/$section",
  component: function SettingsSectionRoute() {
    const { section } = settingsSectionRoute.useParams();
    const known = SETTINGS_SECTIONS.some((s) => s.id === section);
    // Account now lives at the bottom of You.
    return <SettingsPage section={known ? (section as SettingsSection) : section === "account" ? "you" : undefined} />;
  },
});

const taskRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tasks/$taskId",
  // `start` (YYYY-MM-DD) seeds a new task's date, e.g. the day picked on the calendar. `occurrence` is the one a
  // notification was about, shown even once it's no longer what's due.
  validateSearch: (s: Record<string, unknown>): { start?: string; occurrence?: string } => ({
    ...(typeof s.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.start) ? { start: s.start } : {}),
    ...(typeof s.occurrence === "string" ? { occurrence: s.occurrence } : {}),
  }),
  component: function TaskRoute() {
    const { taskId } = taskRoute.useParams();
    const { start, occurrence } = taskRoute.useSearch();
    if (taskId === "new") return <TaskEditorPage taskId="new" start={start} />;
    return (
      <Suspense fallback={<Loading />}>
        <TaskPage taskId={taskId} occurrenceId={occurrence} />
      </Suspense>
    );
  },
});

const taskEditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tasks/$taskId/edit",
  component: function TaskEditRoute() {
    const { taskId } = taskEditRoute.useParams();
    return <TaskEditorPage taskId={taskId} />;
  },
});

const taskHistoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tasks/$taskId/history",
  component: function TaskHistoryRoute() {
    const { taskId } = taskHistoryRoute.useParams();
    return (
      <Suspense fallback={<Loading />}>
        <TaskHistoryPage taskId={taskId} />
      </Suspense>
    );
  },
});

/** Shows a page only while its feature is on, so an old link doesn't open a switched-off area. */
function Gate({ feature, children }: { feature: keyof Features; children: React.ReactNode }) {
  const { features } = useRel();
  const navigate = useNavigate();
  if (features[feature]) return <>{children}</>;
  return (
    <div className="p-4 md:p-6">
      <BackLink label="Us" onClick={() => void navigate({ to: "/us" })} />
      <Empty
        icon="toggle_off"
        title="This is switched off"
        body="It can be turned back on in Settings, under Features."
        action={
          <Button variant="outlined" onClick={() => void navigate({ to: "/settings/$section", params: { section: "features" } })}>
            Open Features
          </Button>
        }
      />
    </div>
  );
}

const gated = (feature: keyof Features, Component: () => React.ReactNode) => () => (
  <Gate feature={feature}>
    <Component />
  </Gate>
);

const statsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/stats",
  // `month` (YYYY-MM) opens a calendar month and `who` a member, e.g. from the monthly review.
  validateSearch: (s: Record<string, unknown>): { month?: string; who?: string } => ({
    ...(typeof s.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s.month) ? { month: s.month } : {}),
    ...(typeof s.who === "string" ? { who: s.who } : {}),
  }),
  component: function StatsRoute() {
    const { month, who } = statsRoute.useSearch();
    return (
      <Gate feature="stats">
        <StatsPage key={`${month}-${who}`} month={month} who={who} />
      </Gate>
    );
  },
});

const noteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/notes/$noteId",
  component: function NoteRoute() {
    const { noteId } = noteRoute.useParams();
    return <NoteRoutePage noteId={noteId} />;
  },
});

const journalEntryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/journal/$noteId",
  component: function JournalEntryRoute() {
    const { noteId } = journalEntryRoute.useParams();
    return (
      <Gate feature="journal">
        <Suspense fallback={<Loading />}>
          <NoteEditorPage noteId={noteId} kind="journal" />
        </Suspense>
      </Gate>
    );
  },
});

const protocolRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/protocols/$protocolId",
  component: function ProtocolRoute() {
    const { protocolId } = protocolRoute.useParams();
    return (
      <Gate feature="protocols">
        <Suspense fallback={<Loading />}>
          <ProtocolPage protocolId={protocolId} />
        </Suspense>
      </Gate>
    );
  },
});

const kitRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/kits/$kitId",
  component: function KitRoute() {
    const { kitId } = kitRoute.useParams();
    return <KitPage kitId={kitId} />;
  },
});

/** A share link: `/kit/7KQM2P`. */
const sharedKitRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/kit/$code",
  component: function SharedKitRoute() {
    const { code } = sharedKitRoute.useParams();
    return <SharedKitPage code={code} />;
  },
});

const sceneRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/scenes/$sceneId",
  component: function SceneRoute() {
    const { sceneId } = sceneRoute.useParams();
    return (
      <Gate feature="scenes">
        <ScenePage sceneId={sceneId} />
      </Gate>
    );
  },
});

function OnboardingRoute() {
  return isWarm ? <AddDynamicScreen /> : <LettersOnboardingRoute />;
}

function LettersOnboardingRoute() {
  const navigate = useNavigate();
  const { select } = useRel();
  return (
    <>
      <PageHeader title="Add a relationship" subtitle="Start a new dynamic or join one with an invite code." />
      <div className="max-w-md px-4 md:px-6">
        <Onboarding
          embedded
          onDone={(id) => {
            select(id);
            startWelcome(id);
            void navigate({ to: "/" });
          }}
        />
      </div>
    </>
  );
}

const routeTree = rootRoute.addChildren([
  todayRoute,
  page("/calendar", CalendarPage),
  page("/us", UsPage),
  // Round 3's More tab; the live design still uses Us.
  page("/more", () => (isWarm ? <MorePage /> : <UsPage />)),
  page("/tasks", TasksPage),
  taskRoute,
  taskEditRoute,
  taskHistoryRoute,
  page("/rewards", gated("points", RewardsPage)),
  page("/consequences", gated("consequences", ConsequencesPage)),
  page("/rules", gated("rules", RulesPage)),
  page("/protocols", gated("protocols", ProtocolsPage)),
  page("/rule-log", RuleLogPage),
  page("/kits", KitsPage),
  page("/kits/new", NewKitPage),
  kitRoute,
  sharedKitRoute,
  protocolRoute,
  page("/notes", () => <NotesPage kind="note" />),
  noteRoute,
  page(
    "/journal",
    gated("journal", () => <NotesPage kind="journal" />),
  ),
  journalEntryRoute,
  statsRoute,
  page("/review", gated("review", MonthReviewPage)),
  page("/agreement", gated("agreement", AgreementPage)),
  page("/limits", gated("limits", LimitsPage)),
  page("/limits/edit", gated("limits", LimitsEditPage)),
  page("/scenes", gated("scenes", ScenesPage)),
  sceneRoute,
  page("/aftercare", gated("scenes", AftercarePage)),
  page("/chastity", gated("chastity", ChastityPage)),
  page("/settings", () => <SettingsPage />),
  page("/settings/limits", LimitsProfilePage),
  settingsSectionRoute,
  page("/dynamic", DynamicPage),
  page("/dynamic/people", PeoplePage),
  page("/dynamic/how", HowItWorksPage),
  page("/dynamic/ai", AiAccessPage),
  page("/dynamic/mood", () => (isWarm ? <MoodChartScreen /> : <DynamicPage />)),
  page("/mood", () => (isWarm ? <MoodChartScreen /> : <DynamicPage />)),
  page("/dynamic/checkins", () => (isWarm ? <MoodSettingsScreen /> : <DynamicPage />)),
  page("/places", gated("location", PlacesPage)),
  page("/location", gated("location", LocationPage)),
  page("/curfew", gated("location", CurfewPage)),
  page("/admin/reports", AdminReportsPage),
  page("/onboarding", OnboardingRoute),
]);

export const router = createRouter({ routeTree, defaultPreload: "intent", scrollRestoration: true });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
