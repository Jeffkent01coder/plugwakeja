import { rolesOf } from "./roles.js";
// Short stays: ID check for hosts. A short-stay listing cannot go live until its host has passed the
// Didit identity check. Uses the same Didit
// workflow as agents; the result always comes from Didit with our key, never from the browser.
import { page } from "./ui.js";
import { html, redirect } from "./auth.js";
import { send } from "./mail.js";

const DIDIT = "https://verification.didit.me/v3/session/";
export const PUBLIC_STAY = "(l.deal<>'stay' OR EXISTS (SELECT 1 FROM users host WHERE host.id=l.user_id AND host.kyc_status='approved'))";
export const identityApproved = async (db, userId) =>
  !!(await db.one("SELECT 1 AS ok FROM users WHERE id=? AND kyc_status='approved'", userId));

const KMAP = { Approved: "approved", Declined: "declined", "In Review": "review" };
const ready = (c) => !!(c.env && c.env.DIDIT_API_KEY && c.env.DIDIT_WORKFLOW_ID);

export async function hostRefresh(c, userId) {
  const { db } = c;
  const u = await db.one("SELECT kyc_session, kyc_status, verified FROM users WHERE id=?", userId);
  if (!u || !u.kyc_session || !ready(c)) return u;
  const r = await fetch(`${DIDIT}${encodeURIComponent(u.kyc_session)}/decision/`, { headers: { "x-api-key": c.env.DIDIT_API_KEY } }).catch(() => null);
  const d = r && r.ok ? await r.json().catch(() => null) : null;
  const st = d && KMAP[d.status];
  if (st && st !== u.kyc_status) {
    await db.run("UPDATE users SET kyc_status=?, kyc_at=?" + (st === "approved" ? ", verified=1" : "") + " WHERE id=?", st, Date.now(), userId);
    // The listing still goes to our team for review; only the ID-check hold is lifted.
    if (st === "approved") await db.run("UPDATE listings SET note=NULL WHERE user_id=? AND status='pending' AND note='Host ID check needed'", userId);
  }
  return db.one("SELECT kyc_status, verified FROM users WHERE id=?", userId);
}

export async function hostVerify(c) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/host/verify");
  // Hosting needs an approved host application first (apply.js); the admin's review includes the ID check.
  if (!rolesOf(user).includes("host") && !user.admin) return redirect("/apply?role=host");
  if (c.req.method === "POST") {
    if (await identityApproved(db, user.id)) return redirect("/host/verify");
    if (!ready(c)) return redirect("/host/verify?off=1");
    const r = await fetch(DIDIT, { method: "POST", headers: { "x-api-key": c.env.DIDIT_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ workflow_id: c.env.DIDIT_WORKFLOW_ID, vendor_data: String(user.id), callback: c.url.origin + "/host/verify?kyc=1" }) }).catch(() => null);
    const d = r && r.ok ? await r.json().catch(() => null) : null;
    if (!d || !d.url || !d.session_id) { console.error("didit host start failed", r && r.status); return redirect("/host/verify?err=1"); }
    await db.run("UPDATE users SET kyc_session=?, kyc_status='started' WHERE id=?", d.session_id, user.id);
    return redirect(d.url);
  }
  const q = c.url.searchParams;
  const u = q.get("kyc") ? await hostRefresh(c, user.id) : await db.one("SELECT kyc_status, verified FROM users WHERE id=?", user.id);
  if (q.get("kyc") && u?.kyc_status === "approved") send(c, { to: user.email, from: "hello", subject: "Your ID check is complete", title: "Your identity is verified",
    lines: [`Hello ${user.name.split(" ")[0]}, your identity check is complete.`, "If you submitted a BnB listing, our team will review it before it goes live."], cta: ["Open my listings", "/account#listings"] });
  const st = u?.kyc_status || "none";
  const posted = q.get("posted") ? `<p class="note">Thank you. We have your BnB listing. ${st === "approved" ? "Our team will review it shortly." : "One more step: hosts complete a quick ID check before their place goes live."}</p>` : "";
  const msg = {
    approved: "<p><b>Your identity is verified.</b> BnB listings go to our team for a final review, usually within a few hours.</p><p><a class=\"btn btn-sun\" href=\"/account#listings\">Go to my listings</a></p>",
    review: "<p>Your ID check is being reviewed. This usually takes less than a day. We will email you when it is done.</p>",
    started: "<p>Your ID check is not finished yet. You can continue or start again.</p>",
    declined: "<p>Your ID check was not approved. You can try again with a clear photo of your ID in good light.</p>",
    none: "<p>Verify your identity using your national ID or passport and a selfie. It takes about two minutes, and your ID is never shown on the site.</p>",
  }[st] || "";
  const btn = ["approved", "review"].includes(st) ? "" : ready(c) ? `<form method="post"><button class="btn btn-sun">${st === "none" ? "Verify my identity" : "Try the ID check again"}</button></form>`
    : `<p class="small muted">Online ID checks are not available right now. Please try again later. BnB listings need an approved identity check before they can go live.</p>`;
  const body = `<div class="wrap narrow">${posted}<h1>Verify your identity</h1>${q.get("err") ? `<p class="note note-warn">We could not start the ID check. Please try again in a few minutes.</p>` : ""}<div class="box">${msg}${btn}</div>
<p class="small muted">The check is run by Didit, our identity partner. We only receive the result. Read our <a href="/privacy">privacy notice</a>.</p></div>`;
  return html(page({ title: "Host ID check", body, user, noindex: true }));
}

// Didit webhook for host checks: only tells us which stored session to look up.
export async function hostHook(c, sid) {
  const u = sid ? await c.db.one("SELECT id FROM users WHERE kyc_session=?", sid) : null;
  if (u) await hostRefresh(c, u.id);
  return !!u;
}
