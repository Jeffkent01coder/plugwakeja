import { ROLE_INFO, cleanRoles, primaryRole, roleChecks, rolesOf, setRoles } from "./roles.js";
// Sign in with Google (OpenID Connect, authorisation-code flow). Switched on only when the
// GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets are set. The Google ID token comes straight from
// Google's token endpoint over TLS with our client secret, so its claims are trusted after checking
// audience, issuer, expiry and that Google has verified the email address.
//
// In the Android app, Google does not allow sign-in inside an embedded web view, so the app opens
// this flow in the phone's browser (app=1). After Google, we hand the app a one-time code through the
// com.plugwakeja.app://auth link; the app exchanges it at /m/auth for a normal session cookie.
import { page, esc, field } from "./ui.js";
import { html, redirect, cookie, token, startSession, cleanPhone, sha256 } from "./auth.js";
import { send } from "./mail.js";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
export const googleOn = (env) => !!(env && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const safeNext = (n) => (typeof n === "string" && /^\/(?!\/)[^\s]*$/.test(n) ? n : "/account");
const b64url = (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0))));

// App sign-in state is signed instead of kept in a cookie: the phone's browser that finishes the
// sign-in may not be the one that started it. Safety for the app comes from the cc/verifier pair.
const hmac = async (env, msg) => {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.GOOGLE_CLIENT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)))].map((b) => b.toString(16).padStart(2, "0")).join("");
};

export async function googleStart(c) {
  if (!googleOn(c.env)) return redirect("/login?err=google");
  const q = c.url.searchParams;
  // A website "Continue with Google" link tapped inside the Android app: use the app's own flow,
  // because Google sign-in cannot finish inside the app's web view.
  if (q.get("app") !== "1" && cookie(c.req, "pwk_app") === "1") return redirect(`/m/login?google=1&next=${encodeURIComponent(safeNext(q.get("next") || "/m/account"))}`);
  const state = token();
  // For the app: cc is the SHA-256 of a secret kept inside the app, so only the app that started
  // sign-in can use the one-time code, even if another app intercepts the link.
  const cc = /^[0-9a-f]{64}$/.test(q.get("cc") || "") ? q.get("cc") : "";
  if (q.get("app") === "1") {
    if (!cc) return redirect("/login");
    const body = `a.${Date.now() + 600000}.${cc}.${encodeURIComponent(safeNext(q.get("next") || "/m/account"))}`;
    const st = `${body}.${await hmac(c.env, body)}`;
    return redirect(`${AUTH}?${new URLSearchParams({ client_id: c.env.GOOGLE_CLIENT_ID, redirect_uri: c.url.origin + "/auth/google/callback", response_type: "code", scope: "openid email profile", state: st, prompt: "select_account" })}`);
  }
  const data = [state, encodeURIComponent(safeNext(q.get("next") || "")), q.get("app") === "1" ? "1" : "0", cc].join(".");
  const url = `${AUTH}?${new URLSearchParams({ client_id: c.env.GOOGLE_CLIENT_ID, redirect_uri: c.url.origin + "/auth/google/callback", response_type: "code", scope: "openid email profile", state, prompt: "select_account" })}`;
  return redirect(url, { "set-cookie": `g_state=${data}; Path=/auth/google; HttpOnly; SameSite=Lax; Max-Age=600${c.secure ? "; Secure" : ""}` });
}

const fail = (c, msg) => html(page({ title: "Google sign-in", noindex: true, user: null, body: `<div class="wrap narrow"><h1>Sign in with Google</h1><p class="note note-warn">${esc(msg)}</p><p><a class="btn btn-sun" href="/login">Back to sign in</a></p></div>` }), 400);

export async function googleCallback(c) {
  const { db, env } = c, q = c.url.searchParams;
  if (!googleOn(env)) return redirect("/login");
  let [state, nextEnc, app, cc] = String(cookie(c.req, "g_state") || "").split(".");
  const clear = `g_state=; Path=/auth/google; Max-Age=0${c.secure ? "; Secure" : ""}`;
  const qs = String(q.get("state") || "");
  if (qs.startsWith("a.")) {
    // App flow: check the signature and the 10-minute limit instead of a cookie.
    const i = qs.lastIndexOf("."), body = qs.slice(0, i), [, exp, ccA, nx] = body.split(".");
    if (qs.slice(i + 1) !== (await hmac(env, body)) || +exp < Date.now() || !/^[0-9a-f]{64}$/.test(ccA || "")) return fail(c, "That sign-in link has expired. Please go back to the app and try again.");
    state = qs; nextEnc = nx; app = "1"; cc = ccA;
  }
  if (!state || state !== qs) return fail(c, "That sign-in link has expired. Please try again.");
  if (q.get("error") || !q.get("code")) return redirect("/login");
  const r = await fetch(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code: q.get("code"), client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: c.url.origin + "/auth/google/callback", grant_type: "authorization_code" }) }).catch(() => null);
  const t = r && r.ok ? await r.json().catch(() => null) : null;
  let claims = null;
  try { claims = t && t.id_token ? b64url(t.id_token.split(".")[1]) : null; } catch {}
  const ok = claims && claims.aud === env.GOOGLE_CLIENT_ID && ["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) && claims.exp * 1000 > Date.now() && claims.email_verified === true && claims.email;
  if (!ok) { console.error("google sign-in failed", r && r.status); return fail(c, "Google could not confirm your account. Please try again or sign in with your email and password."); }
  const email = String(claims.email).toLowerCase();
  let u = await db.one("SELECT id, banned, phone FROM users WHERE lower(email)=?", email);
  let isNew = false;
  if (u && u.banned) return fail(c, "This account has been suspended. Contact us if you think this is a mistake.");
  if (!u) {
    isNew = true;
    const name = String(claims.name || email.split("@")[0]).slice(0, 80);
    u = { id: (await db.run("INSERT INTO users (name,email,phone,role,roles,pass,created) VALUES (?,?,?,?,?,?,?)", name, email, null, "tenant", "tenant", "!google", Date.now())).id, phone: null };
    send(c, { to: email, from: "hello", subject: "Welcome to Plug wa Keja", title: "Your account is ready", lines: [`Hello ${name.split(" ")[0]}, you signed up with Google.`, "You can now save homes, message listers and post your own property.", "Before you pay anyone, check their number on Mulika Mwizi."], cta: ["Find a home", "/houses-for-rent/"] });
  }
  let next = safeNext(decodeURIComponent(nextEnc || ""));
  if (!u.phone) next = `/add-phone?next=${encodeURIComponent(app === "1" ? "/m/account" : next)}${isNew ? "&new=1" : ""}`;
  if (app === "1") {
    // One-time code for the app, valid two minutes, stored like a session but unusable as a cookie.
    const code = token();
    await db.run("INSERT INTO sessions (token,user_id,expires) VALUES (?,?,?)", `app:${code}:${cc}`, u.id, Date.now() + 120000);
    return redirect(`com.plugwakeja.app://auth?code=${code}&next=${encodeURIComponent(next)}`, { "set-cookie": clear });
  }
  const h = new Headers({ location: next });
  h.append("set-cookie", clear);
  h.append("set-cookie", await startSession(db, u.id, c.secure));
  return new Response(null, { status: 303, headers: h });
}

// The app swaps its one-time code for a session cookie inside its own web view.
export async function appAuth(c) {
  const code = String(c.url.searchParams.get("code") || ""), v = String(c.url.searchParams.get("v") || "");
  const key = `app:${code}:${await sha256(v)}`;
  const row = /^[0-9a-f]{48}$/.test(code) && v.length >= 32 ? await c.db.one("SELECT user_id FROM sessions WHERE token=? AND expires>?", key, Date.now()) : null;
  await c.db.run("DELETE FROM sessions WHERE token=? OR (token>='app:' AND token<'app;' AND expires<?)", key, Date.now());
  if (!row) return redirect("/m/login?err=expired");
  return redirect(safeNext(c.url.searchParams.get("next") || "/m/account"), { "set-cookie": await startSession(c.db, row.user_id, c.secure) });
}

// Accounts made with Google have no phone number yet; listers need one to reply.
export async function addPhone(c) {
  const { db, user } = c;
  if (!user) return redirect("/login");
  const next = safeNext(c.url.searchParams.get("next") || "/account");
  let err = "";
  if (c.req.method === "POST") {
    const f = await c.req.formData();
    const phone = cleanPhone(f.get("phone"));
    // New Google accounts also choose their roles here (Google sign-up skips the role picker).
    const roles = cleanRoles(f.getAll("roles"));
    if (phone) {
      await db.run("UPDATE users SET phone=? WHERE id=?", phone, user.id);
      // Only "looking for a home" is granted now; other roles are wishes that lead to their application.
      if (roles.length) await db.run("UPDATE users SET wants=? WHERE id=?", roles.join(","), user.id);
      const start = roles.length && next === "/account" ? ROLE_INFO[primaryRole(roles)].start : "";
      return redirect(start || next);
    }
    err = "Please enter a 10-digit Kenyan mobile number, for example 0712 345 678.";
  }
  // A new Google account also picks its roles here: it gets the same wide column as the sign-up page, so the role cards are not squeezed.
  const isNew = !!c.url.searchParams.get("new");
  const body = `<div class="wrap ${isNew ? "narrow-l" : "narrow"}"><h1>${isNew ? "Welcome to Plug wa Keja" : "Add your phone number"}</h1>
<p class="muted">Listers and agents reply to you by phone or WhatsApp. Your number is only shown to people you contact, never publicly.</p>
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}<form method="post" class="form"><div class="${isNew ? "phone-short" : ""}">${field("Phone (M-Pesa number)", `<input name="phone" type="tel" autocomplete="tel" placeholder="07XX XXX XXX" required>`)}</div>
${isNew ? `<p><b>What brings you to Plug wa Keja?</b> Tick all that apply. You can add more later.</p>${roleChecks(rolesOf(user))}` : ""}
<button class="btn btn-sun wide">Continue</button></form><p class="small"><a href="${esc(next)}">Skip for now</a></p></div>`;
  return html(page({ title: "Add your phone number", body, user, noindex: true }), err ? 400 : 200);
}

export const googleButton = (next) => `<a class="btn btn-ghost wide btn-google" href="/auth/google?next=${encodeURIComponent(next || "/account")}" rel="nofollow"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z"/></svg>Continue with Google</a>`;
