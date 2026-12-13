// Account roles. A user can hold several roles (users.roles, a comma list such as "tenant,host").
// users.role is the role they are acting as right now: it decides the account page, the menu and
// where posting starts. It is always one of their roles. Older rows without users.roles fall back to role.
import { redirect } from "./auth.js";

// Order matters: it is the order shown at sign-up, and the first chosen role that needs a setup step
// becomes the starting view.
export const ROLE_INFO = {
  tenant: { label: "Tenant", choice: "I am looking for a home", desc: "Search, save homes, message listers and book viewings.",
    head: "Find your next home", lead: "A free account lets you save homes, message listers and book viewings." },
  landlord: { label: "Landlord", choice: "I have a home to rent or sell", desc: "Owners, caretakers and tenants moving out. Listing is free.",
    head: "List your home for free", lead: "Create your account, then post your home in four short steps. We check every listing before it goes live.",
    steps: ["Create account", "Post your home", "We review it"], start: "/post" },
  host: { label: "BnB host", choice: "I host a BnB or short stay", desc: "List furnished places guests book by the night. Hosts pass a quick ID check.",
    head: "Host your BnB on Plug wa Keja", lead: "Create your account, post your place, then complete a two-minute ID check before it goes live.",
    steps: ["Create account", "Post your BnB", "ID check"], start: "/post?deal=stay" },
  agent: { label: "Agent", choice: "I am an estate agent", desc: "Get verified, list homes and receive client requests.",
    head: "Join as a verified agent", lead: "Create your account, then send your agent details for review. Verified agents get a badge and client requests.",
    steps: ["Create account", "Agent details", "We verify you"], start: "/agents/join" },
  mover: { label: "Mover", choice: "I run a moving company", desc: "Get verified and quote on moving requests.",
    head: "Join as a verified mover", lead: "Create your account, then send your company details for review. Verified movers receive quote requests.",
    steps: ["Create account", "Company details", "We verify you"], start: "/movers/join" },
};
export const ROLE_KEYS = Object.keys(ROLE_INFO);
const PRIORITY = ["agent", "host", "landlord", "mover", "tenant"];

// Clean a list of role names from a form or query string. Keeps the fixed order, drops unknown names.
export function cleanRoles(list) {
  const want = new Set([].concat(list || []).flatMap((s) => String(s || "").split(",")).map((s) => s.trim()));
  return ROLE_KEYS.filter((r) => want.has(r));
}
// The roles a user holds (never empty).
export function rolesOf(u) {
  const r = cleanRoles(u && (u.roles || u.role));
  return r.length ? r : ["tenant"];
}
export const hasRole = (u, r) => rolesOf(u).includes(r);
// The view to start in for a new set of roles: the one with a setup step first.
export const primaryRole = (roles) => PRIORITY.find((r) => roles.includes(r)) || "tenant";
// The role the user is acting as now.
export function activeRole(u) {
  const rs = rolesOf(u);
  return rs.includes(u?.role) ? u.role : rs[0];
}

// Give a user more roles (keeps the ones they have). Returns the new list.
export async function addRoles(db, u, add) {
  const now = rolesOf(u), next = cleanRoles([...now, ...cleanRoles(add)]);
  if (next.join(",") !== String(u.roles || "")) await db.run("UPDATE users SET roles=? WHERE id=?", next.join(","), u.id);
  u.roles = next.join(",");
  return next;
}
// Replace a user's roles (at least one is kept). The active role moves if it was removed.
export async function setRoles(db, u, list) {
  const rs = cleanRoles(list);
  const next = rs.length ? rs : [activeRole(u)];
  const act = next.includes(u.role) ? u.role : primaryRole(next);
  await db.run("UPDATE users SET roles=?, role=? WHERE id=?", next.join(","), act, u.id);
  u.roles = next.join(","); u.role = act;
  return next;
}

// POST /switch-role: act as another of your roles.
export async function switchRole(c) {
  const { db, user } = c;
  if (!user) return redirect("/login?next=/account");
  const f = await c.req.formData();
  const r = String(f.get("role") || "");
  if (rolesOf(user).includes(r)) await db.run("UPDATE users SET role=? WHERE id=?", r, user.id);
  const next = String(f.get("next") || "/account");
  return redirect(/^\/[^/\\]/.test(next) ? next : "/account");
}

// Role tick boxes, used at sign-up, after Google sign-up and on the profile.
export const roleChecks = (chosen = [], name = "roles") => `<div class="choose choose-roles">${ROLE_KEYS.map((r) => `<label><input type="checkbox" name="${name}" value="${r}"${chosen.includes(r) ? " checked" : ""}><b>${ROLE_INFO[r].choice}</b><span>${ROLE_INFO[r].desc}</span></label>`).join("")}</div>`;
