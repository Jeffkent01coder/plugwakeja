// Passwords (PBKDF2), sessions and request helpers.
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));

export async function hashPass(pw, saltHex) {
  const salt = saltHex ? unhex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return `${hex(salt)}:${hex(bits)}`;
}
export async function checkPass(pw, stored) {
  const [salt] = String(stored || "").split(":");
  if (!salt) return false;
  return (await hashPass(pw, salt)) === stored;
}
export async function sha256(data) {
  return hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));
}
export const token = () => hex(crypto.getRandomValues(new Uint8Array(24)));

export function cookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return m ? m[1] : null;
}

export async function currentUser(req, db) {
  const t = cookie(req, "pk_s");
  if (!t || !/^[0-9a-f]{48}$/.test(t)) return null; // real session tokens only (not one-time app codes)
  const u = await db.one(
    "SELECT u.id,u.name,u.email,u.phone,u.role,u.roles,u.admin,u.banned,u.verified,u.company,u.kind FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?",
    t, Date.now());
  return u && !u.banned ? u : null;
}

export async function startSession(db, userId, secure) {
  const t = token();
  const exp = Date.now() + 60 * 86400000;
  await db.run("INSERT INTO sessions (token,user_id,expires) VALUES (?,?,?)", t, userId, exp);
  return `pk_s=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 86400}${secure ? "; Secure" : ""}`;
}

export const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
export const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });

// Same-origin check for form posts (basic CSRF protection with SameSite cookies).
export function sameOrigin(req) {
  const o = req.headers.get("origin");
  return !o || o === new URL(req.url).origin;
}

export const cleanPhone = (p) => {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "254" + d.slice(1);
  if (d.length === 9) d = "254" + d;
  return /^254[17]\d{8}$/.test(d) ? d : "";
};
export const cleanEmail = (e) => {
  const s = String(e || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
};
