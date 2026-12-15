// In-app notifications: account updates such as "You are approved as a landlord" or "Your listing is live".
// Chat messages are not notifications; they have their own inbox and counter (inbox.js).
// notify() stores one for the bell and also sends the phone push, so every update reaches both places.
import { page, esc, ago, empty } from "./ui.js";
import { html, json, redirect } from "./auth.js";
import { pushTo } from "./push.js";

// Kind decides the icon: ok (approved, live), warn (not approved, removed), info (requests and the rest).
export async function notify(c, userId, { kind = "info", title, body = "", url = "/account", appUrl = "", push = true }) {
  if (!userId || !title) return;
  await c.db.run("INSERT INTO notifications (user_id,kind,title,body,url,app_url,created) VALUES (?,?,?,?,?,?,?)",
    userId, kind, String(title).slice(0, 140), String(body).slice(0, 300), url, appUrl || toApp(url), Date.now());
  if (push && c.ctx?.waitUntil) c.ctx.waitUntil(pushTo(c, userId, { title, body, url: appUrl || toApp(url) }).catch(() => {}));
}
// Every admin gets it, for work waiting in the admin panel.
export async function notifyAdmins(c, n) {
  for (const a of await c.db.all("SELECT id FROM users WHERE admin=1 AND banned=0 LIMIT 20")) await notify(c, a.id, { ...n, push: false });
}

// Web paths the app has its own screens for; everything else opens the web page inside the app.
function toApp(url) {
  if (url === "/post" || url.startsWith("/post?")) return "/m" + url;
  if (url.startsWith("/inbox")) return "/m" + url;
  if (url === "/account" || url.startsWith("/account#")) return "/m/account";
  return url;
}

export const unseenCount = async (db, uid) => (await db.one("SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND seen=0", uid))?.n || 0;
export const latest = (db, uid, n = 30) => db.all("SELECT id,kind,title,body,url,app_url,created,seen FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT ?", uid, n);
const markSeen = (db, uid) => db.run("UPDATE notifications SET seen=1 WHERE user_id=? AND seen=0", uid);

const ICON = {
  ok: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  warn: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/></svg>`,
  info: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>`,
};

// GET /notifications: the full list. Opening it marks everything as seen.
export async function notificationsPage(c) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/notifications");
  const list = await latest(db, user.id, 50);
  await markSeen(db, user.id);
  user.notes = 0; // the header was counted before this page marked them seen
  const body = `<div class="wrap narrow-l nt-page"><h1>Notifications</h1>
<p class="muted">Updates about your account, applications and listings. Messages from people are in your <a href="/inbox">inbox</a>.</p>
${list.length ? `<ul class="nt-list">${list.map((n) => `<li class="nt nt-${esc(n.kind)}${n.seen ? "" : " new"}"><a href="${esc(n.url || "/account")}"><span class="nt-ic">${ICON[n.kind] || ICON.info}</span>
<span class="nt-tx"><b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ""}<small>${ago(n.created)}${n.seen ? "" : ' · <i class="nt-new">New</i>'}</small></span></a></li>`).join("")}</ul>`
    : empty("Nothing yet. We will tell you here when an application is reviewed, a listing goes live or someone asks for a viewing.")}</div>`;
  return html(page({ title: "Notifications", body, user, noindex: true }));
}

// App: GET /m/api/notifications lists them; POST marks them seen.
export async function notificationsApi(c) {
  const { db, user } = c;
  if (!user) return json({ error: "Sign in" }, 401);
  if (c.req.method === "POST") { await markSeen(db, user.id); return json({ ok: true }); }
  const list = await latest(db, user.id, 50);
  return json({ unseen: list.filter((n) => !n.seen).length, items: list.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, url: n.app_url || n.url, at: n.created, seen: !!n.seen })) });
}
