import { currentUser, html, redirect, sameOrigin } from "./auth.js";
import * as G from "./google.js";
import * as ST from "./stays.js";
import * as APP from "./app.js";
import { page, empty, TYPE_ONE, THEMES, themeHead, SITE } from "./ui.js";
import { cookie } from "./auth.js";
import * as MM from "./mulika.js";
import * as P from "./pages.js";
import * as A from "./account.js";
import * as S from "./services.js";
import { admin, claim } from "./admin.js";
import * as BL from "./blog.js";
import * as TEAM from "./team.js";
import * as J from "./jobs.js";
import * as T from "./tenant.js";
import * as IB from "./inbox.js";
import { serveVideo } from "./video.js";
import { switchRole } from "./roles.js";
import * as AP from "./apply.js";
import * as RS from "./reset.js";
import * as NT from "./notify.js";
export { Database } from "./db.js";

const notFound = (c) => html(page({ title: "Page not found", user: c.user, noindex: true,
  body: `<div class="wrap narrow">${empty("We could not find that page. The home may have been let or the link may be wrong.", `<a class="btn" href="/">Search homes</a>`)}</div>` }), 404);

const SEC = {
  "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "x-frame-options": "SAMEORIGIN",
  "permissions-policy": "camera=(), microphone=(), geolocation=(self)",
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    // Static files
    if (path === "/google1dbfca29273a7c11.html") return new Response("google-site-verification: google1dbfca29273a7c11.html", { headers: { "content-type": "text/html; charset=utf-8" } });
    if (/^\/(css|js|img)\/|^\/(manifest\.json|sw\.js|offline|favicon\.ico|[a-f0-9]{32}\.txt|google[a-z0-9]+\.html)$/.test(path)) return env.ASSETS.fetch(req);
    if (/^\/m\/[a-z0-9._-]+\.(js|css|svg|png|webp|json|html)$/.test(path)) return env.ASSETS.fetch(req); // mobile app files
    if (path === "/.well-known/assetlinks.json") return env.APP_CERT_SHA256
      ? new Response(JSON.stringify([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: SITE.appId, sha256_cert_fingerprints: String(env.APP_CERT_SHA256).split(",").map((s) => s.trim()) } }]), { headers: { "content-type": "application/json" } })
      : new Response("Not found", { status: 404 });
    if (path === "/robots.txt") return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /search\nDisallow: /post\nDisallow: /mulika-mwizi/report\nDisallow: /mulika-mwizi/evidence/\nDisallow: /team/\nDisallow: /m/\nDisallow: /host/\nSitemap: ${SITE.origin}/sitemap.xml\n`);
    // Branch previews have a separate host and database. Keep visitors on the preview
    // rather than forwarding them to production; old production aliases still redirect.
    const isPreview = /^[a-z0-9-]+-plugwakeja\.househuntingkenya-help\.workers\.dev$/.test(url.hostname);
    if (url.hostname.endsWith(".workers.dev") && !isPreview) return Response.redirect(SITE.origin + path + url.search, 301);
    if (!isPreview && url.hostname !== new URL(SITE.origin).hostname && !url.hostname.startsWith("localhost") && !url.hostname.startsWith("127.")) return Response.redirect(SITE.origin + path + url.search, 301);
    // Canonical host: drop www.
    if (url.hostname.startsWith("www.")) { url.hostname = url.hostname.slice(4); return Response.redirect(url.toString(), 301); }

    const db = env.DB.get(env.DB.idFromName("main"));
    const c = { req, env, ctx, url, db, origin: url.origin, secure: url.protocol === "https:" };
    // Photos and videos never change once uploaded and need no sign-in. Serve them straight away and keep
    // photos in Cloudflare's cache near the visitor, so lists of homes do not wait on the database.
    const media = /^\/(photo|video)\/(\d+)$/.exec(path);
    if (media && (req.method === "GET" || req.method === "HEAD")) {
      if (media[1] === "video") return serveVideo(c, +media[2]);
      const key = new Request(`${url.origin}/photo/${media[2]}`);
      const hit = await caches.default.match(key);
      if (hit) return hit;
      const res = await A.photo(c, +media[2]);
      if (res.status === 200) ctx.waitUntil(caches.default.put(key, res.clone()));
      return res;
    }
    if (req.method === "POST" && !sameOrigin(req)) return new Response("Bad origin", { status: 403 });
    c.user = await currentUser(req, db);
    if (c.user && req.method === "GET" && !path.startsWith("/m/") && !/\.\w+$/.test(path)) {
      c.user.unread = await IB.unreadCount(db, c.user.id).catch(() => 0);
      c.user.notes = await NT.unseenCount(db, c.user.id).catch(() => 0);
    }

    let res;
    try { res = await route(c, path); } catch (e) {
      console.error(e.stack || e);
      res = html(page({ title: "Something went wrong", user: c.user, noindex: true, body: `<div class="wrap narrow">${empty("Something went wrong on our side. Please try again.", `<a class="btn" href="/">Home</a>`)}</div>` }), 500);
    }
    res = res || notFound(c);
    let r = new Response(res.body, res);
    if ((r.headers.get("content-type") || "").includes("text/html") && !path.startsWith("/m/")) {
      // Theme: ?theme= preview link sets a cookie; otherwise the cookie; otherwise the admin's default.
      const q = url.searchParams.get("theme");
      const def = await defaultTheme(db);
      let t = THEMES[q] ? q : THEMES[cookie(req, "hh_theme")] ? cookie(req, "hh_theme") : def;
      const wa = themeCache.wa || "";
      const waLink = wa ? `https://wa.me/${wa}?text=${encodeURIComponent("Hello Plug wa Keja, ")}` : "";
      // Palette: ?palette= preview link sets a cookie; otherwise the cookie; otherwise the admin's choice.
      const qp = url.searchParams.get("palette");
      // A preview cookie only counts if it was set after the admin last changed the palette.
      const [cp, cAt] = String(cookie(req, "hh_pal") || "").split(".");
      const cookiePal = PALETTES.includes(cp) && +cAt > (themeCache.palAt || 0) ? cp : "";
      const pal = PALETTES.includes(qp) ? qp : cookiePal || themeCache.pal || "coast";
      let html = (await r.text()).replaceAll("__PAL__", "pal-" + pal);
      if (pal === "coast") html = html.replaceAll("/img/logo.svg", "/img/logo-coast.svg").replaceAll("/img/logo-dark.svg", "/img/logo-dark-coast.svg").replace('href="/img/favicon.svg"', 'href="/img/favicon-coast.svg"').replace('<meta name="theme-color" content="#1E6B49">', '<meta name="theme-color" content="#1D4FD0">');
      const body = html.replaceAll("__WA_FAB__", waFab(wa, path)).replaceAll("__THEME__", t).replace("__FONTS__", themeHead(t)).replaceAll("__WA_FOOTER__", wa ? `<a href="${waLink}" target="_blank" rel="noopener">WhatsApp +${wa}</a>` : "").replaceAll("__WA_CONTACT__", wa ? `<p><a class="btn btn-wa" href="${waLink}" target="_blank" rel="noopener">Chat on WhatsApp: +${wa}</a></p>` : "").replace("__VERIFY__", env.GSC_VERIFY ? `<meta name="google-site-verification" content="${env.GSC_VERIFY}">` : "").replace('content="#14213d"', `content="${THEMES[t].color}"`);
      r = new Response(body, r);
      if (THEMES[q]) r.headers.append("set-cookie", `hh_theme=${q}; Path=/; Max-Age=2592000; SameSite=Lax`);
      if (PALETTES.includes(qp)) r.headers.append("set-cookie", `hh_pal=${qp}.${Date.now()}; Path=/; Max-Age=86400; SameSite=Lax`);
      if (PALETTES.includes(qp) || cookiePal) r.headers.set("cache-control", "private, no-store");
    }
    for (const [k, v] of Object.entries(SEC)) r.headers.set(k, v);
    if (c.user && (r.headers.get("content-type") || "").includes("text/html")) r.headers.set("cache-control", "private, no-store");
    if (isPreview) { r.headers.set("x-robots-tag", "noindex, nofollow"); r.headers.set("cache-control", "private, no-store"); }
    return r;
  },
  // Every few minutes: move agent jobs along (send queued offers, roll expired rounds, reclaim silent jobs).
  async scheduled(ev, env, ctx) {
    const db = env.DB.get(env.DB.idFromName("main"));
    // Daily at 00:00 UTC (3 am Nairobi): encrypted full backup to separate storage.
    if (ev.cron === "0 0 * * *") {
      if (env.BACKUPS) ctx.waitUntil(db.backupNow({ kind: "daily" }).then((m) => console.log("backup ok", m.id, m.bytes)).catch((e) => console.error("backup failed", e.stack || e)));
      // ID photos, selfies and proof documents are deleted 90 days after an application is decided (privacy notice);
      // seen notifications go after 180 days.
      const now = Date.now();
      ctx.waitUntil(Promise.all([
        db.run("DELETE FROM kyc_docs WHERE app_id IN (SELECT id FROM role_apps WHERE status<>'pending' AND decided IS NOT NULL AND decided<?)", now - 90 * 86400000),
        db.run("DELETE FROM notifications WHERE seen=1 AND created<?", now - 180 * 86400000),
        db.run("DELETE FROM password_resets WHERE expires<?", now - 86400000),
      ]).catch((e) => console.error("clean-up failed", e.stack || e)));
      return;
    }
    ctx.waitUntil(J.advance({ env, ctx, db }).catch((e) => console.error("jobs advance", e.stack || e)));
  },
};

let themeCache = { t: null, at: 0 };
const PALETTES = ["highland", "coast"];

// Floating WhatsApp chat button. Hidden on sign-in, posting, account, admin and agent-work pages.
const WA_HIDE = /^\/(admin|login|signup|logout|post|account|kyc|team|reset|forgot|agents\/jobs)(\/|$)/;
function waFab(wa, path) {
  if (!wa || WA_HIDE.test(path)) return "";
  const msg = path.startsWith("/listing/") ? `Hello Plug wa Keja, I'm asking about this home: https://plugwakeja.com${path}` : "Hello Plug wa Keja, ";
  return `<a class="wa-fab" href="https://wa.me/${wa}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" aria-label="Chat with Plug wa Keja on WhatsApp"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1.300-3.900A8 8 0 1 1 8 19z"/><path d="M9 10h.01M12 10h.01M15 10h.01"/></svg><span>Chat on WhatsApp</span></a><script>(()=>{const f=document.currentScript.previousElementSibling,t=document.querySelector(".nairobi-services");if(f&&t&&"IntersectionObserver"in window)new IntersectionObserver((e)=>f.classList.toggle("wa-away",e[0].isIntersecting)).observe(t)})()</script>`;
}
async function defaultTheme(db) {
  if (themeCache.t && Date.now() - themeCache.at < 60000) return themeCache.t;
  const v = (await db.one("SELECT v FROM settings WHERE k='theme'"))?.v;
  const wa = (await db.one("SELECT v FROM settings WHERE k='whatsapp'"))?.v || "";
  const p = (await db.one("SELECT v FROM settings WHERE k='palette'"))?.v;
  const palAt = +((await db.one("SELECT v FROM settings WHERE k='palette_at'"))?.v || 0);
  themeCache = { t: THEMES[v] ? v : "vibrant", wa, pal: PALETTES.includes(p) ? p : "coast", palAt, at: Date.now() };
  return themeCache.t;
}

async function route(c, path) {
  const m = (re) => path.match(re);
  const M = c.req.method;
  let x;
  if (path === "/m/auth") return G.appAuth(c); // app: one-time code from Google sign-in -> session
  if (path === "/m" || path.startsWith("/m/")) return APP.app(c, path); // mobile app screens and data
  if (path === "/") return html(await P.home(c));
  if (path === "/search") return redirect(await P.searchRedirect(c, c.url));
  if ((x = m(/^\/short-stays\/(?:([a-z0-9-]+)\/)?$/))) x = [x[0], "houses-for-stay", x[1], undefined]; // short stays use the same results page
  if (x || (x = m(/^\/([a-z-]+-for-(?:rent|sale))\/(?:([a-z0-9-]+)\/)?(?:(\d-bedroom)\/)?$/))) {
    const s = P.parseSearch(c.url, [x[1], x[2], x[3]]);
    if (!TYPE_ONE[s.type]) return null;
    const out = await P.results(c, s);
    return out ? html(out) : null;
  }
  if ((x = m(/^\/([a-z-]+-for-(?:rent|sale)|short-stays)(\/[a-z0-9-]+)?$/))) return redirect(path + "/" + c.url.search);
  if ((x = m(/^\/listing\/(\d+)(?:-[a-z0-9-]*)?$/))) { const out = await P.listing(c, +x[1]); return out ? html(out) : null; }
  if ((x = m(/^\/photo\/(\d+)$/))) return A.photo(c, +x[1]);
  if ((x = m(/^\/video\/(\d+)$/))) return serveVideo(c, +x[1]);
  if (path === "/locations/" || path === "/locations") return html(await P.locationsIndex(c));
  if (["/safety", "/about", "/terms", "/privacy", "/delete-account"].includes(path)) return html(P.info(c, path.slice(1)));
  if (path === "/contact") return M === "POST" ? A.contactSave(c) : html(P.info(c, "contact"));
  if (path === "/sitemap.xml") return P.sitemap(c);
  if (path === "/blog") return redirect("/blog/");
  if (path === "/blog/") return html(BL.index(c));
  if (path === "/blog/feed.xml") return BL.feed(c);
  if ((x = m(/^\/blog\/([a-z0-9-]+)\/?$/))) { if (!path.endsWith("/")) return redirect(path + "/"); const out = BL.CATS[x[1]] ? BL.index(c, x[1]) : BL.post(c, x[1]); return out ? html(out) : null; }

  if (path === "/auth/google") return G.googleStart(c);
  if (path === "/auth/google/callback") return G.googleCallback(c);
  if (path === "/add-phone") return G.addPhone(c);
  // Accounts made with Google have no phone yet: listers need one to reply, so ask before contacting or posting.
  if (c.user && !c.user.phone && M === "POST" && ["/enquire", "/viewing", "/post"].includes(path)) return redirect(`/add-phone?next=${encodeURIComponent(new URL(c.req.headers.get("referer") || (path === "/post" ? "/post" : "/account"), c.url).pathname)}`);
  if (path === "/login") return A.login(c);
  if (path === "/signup") return A.signup(c);
  if (path === "/forgot") return RS.forgot(c);
  if (path === "/notifications") return NT.notificationsPage(c);
  if (path === "/reset") return RS.reset(c);
  if (path === "/logout" && M === "POST") return A.logout(c);
  if (path === "/account") return A.account(c);
  if (path === "/profile" && M === "POST") return A.profileSave(c);
  if (path === "/switch-role" && M === "POST") return switchRole(c);
  if (path === "/apply") return AP.applyPage(c);
  if ((x = m(/^\/kyc\/doc\/(\d+)$/))) return AP.kycDoc(c, +x[1]);
  if (path === "/post") return M === "POST" ? A.postSave(c) : A.postForm(c);
  if (path === "/listing-action" && M === "POST") return A.listingAction(c);
  if (path === "/enquire" && M === "POST") return A.enquire(c);
  if (path === "/inbox") return IB.inboxPage(c);
  if ((x = m(/^\/inbox\/(\d+)$/))) return M === "POST" ? IB.threadReply(c, +x[1]) : IB.threadPage(c, +x[1]);
  if ((x = m(/^\/inbox\/(\d+)\/poll$/))) return IB.threadPoll(c, +x[1]);
  if (path === "/favourite" && M === "POST") return T.favourite(c);
  if (path === "/feed") return T.feed(c);
  if (path === "/saved.json") return T.savedIds(c);
  if (path === "/save-search" && M === "POST") return T.saveSearch(c);
  if ((x = m(/^\/saved-search\/(\d+)$/))) return T.openSearch(c, +x[1]);
  if (path === "/viewing" && M === "POST") return T.bookViewing(c);
  if (path === "/viewing-action" && M === "POST") return T.viewingAction(c);
  if (path === "/budget-planner") return T.budgetPage(c);
  if (path === "/app") return T.appPage(c);
  if (path === "/report" && M === "POST") return A.report(c);

  if (path === "/agents/" || path === "/agents") return S.agentsDir(c);
  if (path === "/agents/join") return S.agentJoin(c);
  if (path === "/agents/requests") return redirect("/agents/jobs");
  if (path === "/agents/jobs") return J.agentJobs(c);
  if (path === "/kyc/start") return J.kycStart(c);
  if (path === "/host/verify") return ST.hostVerify(c);
  if (path === "/kyc/didit") return J.kycHook(c);
  if (path === "/agents/offer" && M === "POST") return S.agentOffer(c);
  if ((x = m(/^\/agents\/(\d+)$/))) return S.agentProfile(c, +x[1]);
  if (path === "/find-an-agent") return S.agentRequestForm(c);
  if ((x = m(/^\/find-an-agent\/(\d+)$/))) return S.agentRequestView(c, +x[1]);
  if (path === "/movers/" || path === "/movers") return S.moversDir(c);
  if (path === "/movers/join") return S.moverJoin(c);
  if (path === "/movers/requests") return S.moverInbox(c);
  if (path === "/moving-request") return S.moveRequestForm(c);
  if ((x = m(/^\/moving-request\/(\d+)$/))) return S.moveRequestView(c, +x[1]);

  if (path === "/mulika-mwizi") return MM.page_(c);
  if (path === "/mulika-mwizi/report") return MM.report(c);
  if ((x = m(/^\/mulika-mwizi\/evidence\/(\d+)$/))) return MM.evidence(c, +x[1]);
  if (path === "/mulika-mwizi/mod" && M === "POST") return MM.mod(c);
  if ((x = m(/^\/mulika-mwizi\/(\d+)$/))) return MM.post(c, +x[1]);
  if (path === "/themes") return new Response(null, { status: 301, headers: { location: "/" } });
  if ((x = m(/^\/team\/([a-f0-9]{20})$/))) return TEAM.staff(c, x[1]);
  if (path === "/admin/claim") return claim(c);
  if ((x = m(/^\/admin(?:\/([a-z]+))?\/?$/))) return admin(c, x[1] || "");
  return null;
}

function themesPage(c) {
  const body = `<div class="wrap sec"><h1>Choose a look</h1><p class="lead">Tap a theme to preview the whole site in it. Your choice is remembered on this device for 30 days.</p>
<div class="theme-pick">${Object.entries(THEMES).map(([k, t]) => `<a href="/?theme=${k}" class="tp tp-${k}"><span class="tp-sw"></span><b>${t.name}</b></a>`).join("")}</div></div>`;
  return page({ title: "Themes", body, user: c.user, noindex: true });
}
