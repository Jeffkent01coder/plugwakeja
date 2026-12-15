// Account roles. A user can hold several roles (users.roles, a comma list such as "tenant,host").
// users.role is the role they are acting as right now: it decides the account page, the menu and
// where posting starts. It is always one of their roles. Older rows without users.roles fall back to role.
import { redirect } from "./auth.js";

// Order matters: it is the order shown at sign-up, and the first chosen role that needs a setup step
// becomes the starting view.
export const ROLE_INFO = {
  tenant: { label: "Tenant", choice: "I am looking for a home", desc: "Search, save homes, message listers and book viewings.",
    head: "Find your next home", lead: "A free account lets you save homes, message listers and book viewings." },
  landlord: { label: "Landlord", choice: "I have a home to rent or sell", desc: "Owners and caretakers. We check your ID and ownership before you can list. Listing is free.",
    head: "List your home for free", lead: "Create your account, then send your ID and proof that you own or manage the home. Once we approve you, you can post.",
    steps: ["Create account", "Verify your ID", "Post your home"], start: "/apply?role=landlord" },
  host: { label: "BnB host", choice: "I host a BnB or short stay", desc: "Furnished places guests book by the night. We check your ID before you can list.",
    head: "Host your BnB on Plug wa Keja", lead: "Create your account, then send your ID and proof you may host the place. Once we approve you, you can post your BnB.",
    steps: ["Create account", "Verify your ID", "Post your BnB"], start: "/apply?role=host" },
  agent: { label: "Agent", choice: "I am an estate agent", desc: "Get verified, list homes and receive client requests.",
    head: "Join as a verified agent", lead: "Create your account, then send your agent details for review. Verified agents get a badge and client requests.",
    steps: ["Create account", "Agent details", "We verify you"], start: "/agents/join" },
  mover: { label: "Mover", choice: "I run a moving company", desc: "Get verified and quote on moving requests.",
    head: "Join as a verified mover", lead: "Create your account, then send your company details for review. Verified movers receive quote requests.",
    steps: ["Create account", "Company details", "We verify you"], start: "/movers/join" },
};
export const ROLE_KEYS = Object.keys(ROLE_INFO);
// Every role except tenant is granted only after an admin approves the user's application.
export const NEEDS_OK = ["landlord", "host", "agent", "mover"];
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
// Take a role away (for example when an agent is suspended). Tenant always stays.
export async function removeRole(db, userId, role) {
  const u = await db.one("SELECT id, role, roles FROM users WHERE id=?", userId);
  if (!u || role === "tenant") return;
  const next = rolesOf(u).filter((r) => r !== role);
  if (!next.includes("tenant")) next.unshift("tenant");
  await db.run("UPDATE users SET roles=?, role=? WHERE id=?", cleanRoles(next).join(","), next.includes(u.role) ? u.role : "tenant", userId);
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
