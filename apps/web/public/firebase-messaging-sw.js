/* Fealty web push service worker.
 *
 * Firebase Cloud Messaging delivers Web Push messages to this worker. We handle the standard
 * `push` event ourselves instead of importing the Firebase SDK, so the worker has no CDN
 * dependency. The app passes this registration to `getToken({ serviceWorkerRegistration })`.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { body: event.data ? event.data.text() : "" } };
  }
  const n = payload.notification || {};
  const data = payload.data || {};
  const title = n.title || data.title || "Fealty";
  const options = {
    body: n.body || data.body || "",
    icon: n.icon || "/icon.svg",
    // A one-colour mark: Chrome draws only the badge's alpha, so the full-colour icon would be a solid square.
    badge: "/badge.png",
    // Pushes about the same thing (one plan, rule changes) share a tag, so the newest replaces the last.
    tag: data.tag || payload.fcmMessageId || undefined,
    // A safe call stays on screen until it's dealt with.
    requireInteraction: data.urgent === "1",
    // Quiet hours: still shown, but without sound or vibration.
    silent: data.quiet === "1",
    data: { url: data.url || (payload.fcmOptions && payload.fcmOptions.link) || "/" },
  };
  // A dynamic that ended asks nothing of anyone any more, so what it sent earlier goes.
  const cleared =
    data.type === "relationship_ended"
      ? self.registration.getNotifications().then((list) => list.forEach((x) => x.close()))
      : Promise.resolve();
  event.waitUntil(Promise.all([cleared.then(() => self.registration.showNotification(title, options)), markReceived()]));
});

/** Notes when a push last arrived, for the notification check in Settings. The page reads it back from the cache. */
function markReceived() {
  return caches
    .open("obey-push")
    .then((c) => c.put("/__last-push", new Response(new Date().toISOString())))
    .catch(() => {});
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // The link is the thing the notification is about (a task, a plan): open it in the app's tab if there is one.
      // A tab this worker doesn't control can't be navigated, so that falls back to a new one.
      const w = windows.find((x) => "navigate" in x);
      if (!w) return self.clients.openWindow(url);
      return w
        .navigate(url)
        .then((c) => (c || w).focus())
        .catch(() => self.clients.openWindow(url));
    }),
  );
});
