// Forgot password: email a one-time link, valid for one hour, to set a new password.
// Only a hash of the token is stored, so a copy of the database cannot be used to reset passwords.
import { page, esc, field } from "./ui.js";
import { html, redirect, token, sha256, hashPass, startSession, cleanEmail } from "./auth.js";
import { send } from "./mail.js";

const HOUR = 3600000;
const sent = (email, dev = "") => `<div class="wrap narrow"><h1>Check your email</h1>${dev}
<p>If <b>${esc(email)}</b> has a Plug wa Keja account, we have sent it a link to set a new password. The link works for one hour.</p>
<p class="small muted">Nothing there? Check your spam folder, or <a href="/forgot">try again</a>. Accounts made with Google sign in with Google and do not need a password.</p>
<p><a href="/login">Back to sign in</a></p></div>`;

// GET/POST /forgot
export async function forgot(c) {
  const { db } = c;
  let err = "", email = "", dev = "";
  if (c.req.method === "POST") {
    email = cleanEmail((await c.req.formData()).get("email"));
    if (!email) err = "Please enter the email you signed up with.";
    else {
      const u = await db.one("SELECT id, name, banned FROM users WHERE email=?", email);
      // The same answer whether or not the account exists, so this page cannot be used to find out who has an account.
      if (u && !u.banned) {
        const recent = await db.one("SELECT COUNT(*) AS n FROM password_resets WHERE user_id=? AND created>?", u.id, Date.now() - HOUR);
        if (recent.n < 3) {
          const t = token();
          await db.run("INSERT INTO password_resets (hash,user_id,created,expires) VALUES (?,?,?,?)", await sha256(t), u.id, Date.now(), Date.now() + HOUR);
          const ok = send(c, { to: email, from: "hello", subject: "Set a new password for Plug wa Keja", title: "Set a new password",
            lines: [`Hello ${String(u.name || "").split(" ")[0]}, someone asked to reset the password for your Plug wa Keja account.`, "The link below works for one hour. If you did not ask for this, ignore this email; your password stays the same."],
            cta: ["Set a new password", `/reset?t=${t}`] });
          // When running on a developer's machine, also show the link here, since test emails do not arrive. The live site never runs on localhost.
          // The local dev server is started with LOCAL_DEV=1 (never set on the live site) and has no email key, so show the link here.
          if (!ok && c.env.LOCAL_DEV === "1")
            dev = `<p class="note"><b>Local testing only:</b> email is off on this computer, so here is the link that would be emailed: <a href="/reset?t=${t}">Set a new password</a></p>`;
        }
      }
      return html(page({ title: "Check your email", body: sent(email, dev), user: null, noindex: true }));
    }
  }
  const body = `<div class="wrap narrow"><h1>Forgot your password?</h1>
<p class="muted">Enter the email you signed up with and we will send you a link to set a new one.</p>
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
<form method="post" action="/forgot" class="form">
${field("Email", `<input name="email" type="email" autocomplete="email" required autofocus value="${esc(email)}">`)}
<button class="btn btn-sun wide">Send reset link</button></form>
<p><a href="/login">Back to sign in</a></p></div>`;
  return html(page({ title: "Forgot password", body, user: null, noindex: true }));
}

// GET/POST /reset?t=TOKEN
export async function reset(c) {
  const { db } = c;
  const t = String(c.url.searchParams.get("t") || "").slice(0, 100);
  const row = t && await db.one("SELECT r.hash, r.user_id, u.email FROM password_resets r JOIN users u ON u.id=r.user_id WHERE r.hash=? AND r.used=0 AND r.expires>?", await sha256(t), Date.now());
  if (!row) return html(page({ title: "Link expired", user: null, noindex: true, body: `<div class="wrap narrow"><h1>This link has expired</h1>
<p>Reset links work once and only for one hour. Ask for a new one and use the latest email.</p><p><a class="btn btn-sun" href="/forgot">Send a new link</a></p></div>` }), 400);
  let err = "";
  if (c.req.method === "POST") {
    const f = await c.req.formData(), pw = String(f.get("password") || ""), pw2 = String(f.get("password2") || "");
    err = pw.length < 8 ? "Password must be at least 8 characters." : pw !== pw2 ? "The two passwords do not match." : "";
    if (!err) {
      await db.run("UPDATE users SET pass=? WHERE id=?", await hashPass(pw), row.user_id);
      // Sign out everywhere else, and make every other reset link for this account useless.
      await db.run("DELETE FROM sessions WHERE user_id=?", row.user_id);
      await db.run("UPDATE password_resets SET used=1 WHERE user_id=?", row.user_id);
      send(c, { to: row.email, from: "hello", subject: "Your Plug wa Keja password was changed", title: "Your password was changed",
        lines: ["The password for your Plug wa Keja account was just changed and you were signed out on other devices.", "If this was not you, reset it again now and contact us."], cta: ["Sign in", "/login"] });
      return redirect("/account?saved=password#profile", { "set-cookie": await startSession(db, row.user_id, c.secure) });
    }
  }
  const body = `<div class="wrap narrow"><h1>Set a new password</h1>
<p class="muted">For ${esc(row.email)}</p>
${err ? `<p class="note note-warn">${esc(err)}</p>` : ""}
<form method="post" action="/reset?t=${esc(t)}" class="form">
${field("New password", `<input name="password" type="password" minlength="8" required autocomplete="new-password" autofocus>`, "At least 8 characters.")}
${field("Type it again", `<input name="password2" type="password" minlength="8" required autocomplete="new-password">`)}
<button class="btn btn-sun wide">Save new password</button></form></div>`;
  return html(page({ title: "Set a new password", body, user: null, noindex: true }));
}
