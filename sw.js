/* Offline shell for Brandon Valley Lunch. Live data (menus, events, news) is
 * cached by the app itself in localStorage; this only keeps the shell and
 * fonts so the app opens without a connection. */
// The build stamps this name with a fingerprint of the published files, so
// every release is a new version: it saves its own copy of the app, removes
// the old one, and the open app reloads once onto matching files.
const CACHE = "sfp-shell-v1";
const FONT_CACHE = "sfp-fonts-v1";
const SHELL = [
  "./",
  "index.html",
  "style.css",
  "data.js",
  "app.js",
  "shared.js",
  "handbooks.js",
  "i18n.js",
  "handbooks-es.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "favicon.ico",
];

const SHELL_PATHS = new Set(SHELL.map((p) => new URL(p, self.location.href).pathname));

// A release is saved whole or not at all: every file is fetched fresh, and if
// one fails nothing is kept and the phone stays on the release it has.
const KEEP = (k) => k === CACHE || k === FONT_CACHE || k === "sfp-local";
let stuck = [];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    await (await caches.open(CACHE)).addAll(SHELL.map((p) => new Request(p, { cache: "no-cache" })));
    // Replacing an older release: note any open screen that is not working.
    if ((await caches.keys()).some((k) => !KEEP(k))) stuck = await silentScreens();
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter((k) => !KEEP(k)).map((k) => caches.delete(k)));
    await self.clients.claim();
    // Not awaited: the reload it starts is served only once this step is done.
    for (const id of stuck) self.clients.get(id).then((c) => c && c.navigate(c.url)).catch(() => {});
    stuck = [];
  })());
});

// A working app answers "are you there" and moves itself to the new release
// (it waits for an open sheet to close first). A screen that does not answer
// was drawn from files that no longer work together, such as a page from one
// release with code from another. It cannot fix itself, so it is reloaded
// once the new release is in place. Asked while installing, when waiting
// holds nothing up.
async function silentScreens() {
  const isApp = (c) => { try { return SHELL_PATHS.has(new URL(c.url).pathname); } catch { return false; } };
  const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter(isApp);
  if (!open.length) return [];
  const alive = new Set();
  for (const c of open) {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => alive.add(c.id);
    try { c.postMessage({ type: "sfp-release" }, [ch.port2]); } catch { /* gone */ }
  }
  await new Promise((r) => setTimeout(r, 2500));
  return open.filter((c) => !alive.has(c.id)).map((c) => c.id);
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.host === "fonts.googleapis.com" || url.host === "fonts.gstatic.com") {
    e.respondWith(
      caches.match(e.request).then((cached) =>
        cached || fetch(e.request).then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(FONT_CACHE).then((c) => c.put(e.request, copy)); }
          return res;
        })
      )
    );
    return;
  }
  // Local preview: always the network, so edits show on the next load.
  if (self.location.hostname === "localhost") return;
  // Never intercept the relays or third-party APIs: the app manages those.
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/.netlify/")) return;
  if (e.request.method !== "GET") return;

  // Pages outside the app itself (the giving page, school pages, privacy)
  // always come fresh from the network, so a page and its styles can never
  // be from two different releases. The saved copy is only for when offline.
  if (!SHELL_PATHS.has(url.pathname)) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
          return res;
        })
        .catch(() => caches.match(e.request).then((cached) => cached || Response.error()))
    );
    return;
  }

  // The app itself comes only from this release's saved copy, and that copy
  // is never changed one file at a time. (It used to be refreshed file by
  // file in the background; a phone that closed the app partway kept a new
  // page with old code, and showed a blank screen on its next open.) A new
  // release arrives whole, through install above.
  e.respondWith(
    caches.open(CACHE)
      .then((c) => c.match(e.request, { ignoreSearch: true }))
      .then((cached) => cached || fetch(e.request))
  );
});

// Notifications. The server sends student ids, never names; the names this
// phone uses are kept in a small local cache the app writes.
async function localNames() {
  try {
    const res = await (await caches.open("sfp-local")).match("/__names");
    return res ? await res.json() : {};
  } catch { return {}; }
}

self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    let body = data.body || "";
    if (Array.isArray(data.lines)) {
      const names = await localNames();
      body = data.lines.map((l) => `${names[l.kid] || "Your student"}: ${l.text}`).join("\n");
    }
    await self.registration.showNotification(data.title || "Brandon Valley Lunch", {
      body,
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png",
      tag: data.tag || "sfp",
      data: { url: data.url || "./" },
    });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || "./", self.location.href).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.registration.scope));
    if (open) { open.navigate(target).catch(() => {}); return open.focus(); }
    return clients.openWindow(target);
  }));
});
