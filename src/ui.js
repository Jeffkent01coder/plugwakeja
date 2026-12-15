import { activeRole } from "./roles.js";
// The argument is a trusted SQL column expression or placeholder.
export const identityCheckSQL = (account) => `EXISTS (SELECT 1 FROM users checked LEFT JOIN agents agent_check ON agent_check.user_id=checked.id WHERE checked.id=${account} AND checked.banned=0 AND (checked.kyc_status='approved' OR agent_check.kyc_status='approved'))`;
export const identityBadge = '<span class="agent-verified">✓ Identity verified</span>';

// Shared page shell, constants and small HTML helpers.
export const SITE = {
  name: "House Hunting Kenya",
  full: "Plug wa Keja – House Hunting Kenya",
  brand: "Plug wa Keja",
  // Main web address. Other domains (househuntingkenya.com, www.) forward here.
  origin: "https://plugwakeja.com",
  tagline: "Plugging Kenyans into better homes",
  company: "Soyuz Developers",
  email: "househuntingkenya.help@gmail.com",
  appId: "com.househuntingkenya.app",
  play: "https://play.google.com/store/apps/details?id=com.plugwakeja.app",
};

export const TYPES = [
  ["houses", "Houses", "All homes"],
  ["apartments", "Apartments", "Apartment"],
  ["bedsitters", "Bedsitters", "Bedsitter"],
  ["single-rooms", "Single rooms", "Single room"],
  ["studios", "Studios", "Studio"],
  ["maisonettes", "Maisonettes", "Maisonette"],
  ["bungalows", "Bungalows", "Bungalow"],
  ["townhouses", "Townhouses", "Townhouse"],
  ["land", "Land", "Land"],
  ["mansions", "Mansions & villas", "Mansion / villa"],
  ["commercial", "Commercial property", "Commercial"],
];
export const TYPE_ONE = Object.fromEntries(TYPES.map(([s, , one]) => [s, one]));
export const TYPE_PLURAL = Object.fromEntries(TYPES.map(([s, pl]) => [s, pl]));
export const HOME_TYPES = ["apartments", "bedsitters", "single-rooms", "studios", "maisonettes", "bungalows", "townhouses", "mansions"];

export const AMENITIES = [
  ["water", "Reliable water"], ["borehole", "Borehole"], ["backup", "Backup power"], ["parking", "Parking"],
  ["security", "24h security"], ["cctv", "CCTV"], ["lift", "Lift"], ["gym", "Gym"], ["pool", "Swimming pool"],
  ["internet", "Internet ready"], ["balcony", "Balcony"], ["garden", "Garden"], ["pets", "Pets allowed"],
  ["sq", "Servant quarter"], ["solar", "Solar water heating"],
];
export const AMENITY = Object.fromEntries(AMENITIES);

export const LISTER = { owner: "Owner", agent: "Registered agent", caretaker: "Caretaker", tenant: "Outgoing tenant" };

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const kes = (n) => "KES " + Number(n || 0).toLocaleString("en-KE");
export const plural = (n, w, p) => `${n} ${n == 1 ? w : p || w + "s"}`;
export const ago = (t) => {
  const d = Math.floor((Date.now() - t) / 86400000);
  return d < 1 ? "today" : d == 1 ? "yesterday" : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
};
export const listingUrl = (l) => `/listing/${l.id}-${String(l.title || "home").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;

const ic = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICON = {
  shield: ic(`<path d="M12 3l8 3v6c0 4.500-3.200 8-8 9-4.800-1-8-4.500-8-9V6z"/><path d="M9 12l2 2 4-4"/>`),
  home: ic(`<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>`),
  search: ic(`<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.500-4.500"/>`),
  plus: ic(`<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>`),
  heart: ic(`<path d="M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.600A4 4 0 0 1 19 10c0 5.500-7 10-7 10z"/>`),
  user: ic(`<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>`),
  bell: ic(`<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>`),
  pin: ic(`<path d="M12 21s-6-5.500-6-10a6 6 0 0 1 12 0c0 4.500-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>`),
  truck: ic(`<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>`),
};
const LOGO = `<img class="logo-full" src="/img/logo.svg" alt="Plug wa Keja – House Hunting Kenya" width="845" height="250">`;
const LOGO_DARK = `<img class="logo-full" src="/img/logo-dark.svg" alt="Plug wa Keja – House Hunting Kenya" width="845" height="250" loading="lazy">`;

// Signed-in profile menu: a circle with the user's initials that opens their account links.
export function initials(name = "") {
  const w = String(name).trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] || "?") + (w.length > 1 ? w.at(-1)[0] : "")).toUpperCase();
}
// Bell for account updates (notifications.js), with a red counter. Two copies: one in the desktop nav, one beside the phone menu button.
const count = (n) => (n > 99 ? "99+" : String(n));
function bell(user, where) {
  const n = user.notes || 0;
  return `<a class="bell bell-${where}" href="/notifications" aria-label="Notifications${n ? `, ${n} new` : ""}">${ICON.bell}${n ? `<span class="bell-n" aria-hidden="true">${count(n)}</span>` : ""}</a>`;
}
function meMenu(user, act) {
  const roleName = { tenant: "Looking for a home", landlord: "Landlord", host: "BnB host", agent: "Agent", mover: "Mover" }[act] || "";
  const n = user.unread ? `<span class="me-n">${user.unread > 99 ? "99+" : user.unread}</span>` : "";
  const lists = act === "host" ? "My BnBs" : "My listings";
  return `<div class="me" id="me"><button type="button" class="me-btn" aria-haspopup="true" aria-expanded="false" aria-controls="me-menu" aria-label="Your account${user.unread ? `, ${user.unread} unread messages` : ""}" onclick="var o=this.parentNode.classList.toggle('open');this.setAttribute('aria-expanded',o)"><span class="me-av" aria-hidden="true">${esc(initials(user.name))}${user.unread ? '<i class="me-dot"></i>' : ""}</span><svg class="me-car" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
<div class="me-menu" id="me-menu"><div class="me-who"><span class="me-av lg" aria-hidden="true">${esc(initials(user.name))}</span><span><b>${esc(user.name)}</b><small>${esc(user.email || "")}</small>${roleName ? `<small class="me-role">${roleName}</small>` : ""}</span></div>
<a href="/account">My account</a><a href="/account#saved">Saved homes</a><a href="/inbox">Messages${n}</a><a href="/notifications">Notifications${user.notes ? `<span class="me-n">${count(user.notes)}</span>` : ""}</a><a href="/account#viewings">Viewings</a><a href="/account#listings">${lists}</a><a href="/account#profile">Profile and password</a>${user.admin ? `<a href="/admin">Admin</a>` : ""}
<form method="post" action="/logout"><button class="me-out">Sign out</button></form></div></div>`;
}

export function page({ title, desc = "Find verified houses, apartments, bedsitters and land for rent and sale across Kenya. Owners and registered agents, checked.", body, user, canonical, noindex, head = "", origin = "", ogType = "website", ogImage = "" }) {
  origin = origin || SITE.origin;
  // Keep titles within what search results show (about 65 characters): drop the brand suffix when needed.
  const t = !title ? `${SITE.brand}: Houses & Apartments for Rent and Sale in Kenya` : (title.length + SITE.brand.length + 3 <= 65 ? `${title} | ${SITE.brand}` : title.length <= 70 ? title : title.slice(0, 67).replace(/\s+\S*$/, "") + "…");
  if (!head.includes("application/ld+json") && canonical && !noindex) head += `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: title || SITE.full, description: desc, url: (origin || SITE.origin) + canonical, isPartOf: { "@type": "WebSite", name: SITE.brand, url: SITE.origin }, inLanguage: "en-KE" }).replace(/</g, "\\u003c")}</script>`;
  // Signed-in menu follows the role the user is acting as (see roles.js).
  const act = user ? activeRole(user) : "";
  const roleLink = { agent: `<a href="/agents/jobs">Jobs</a>`, host: `<a href="/account#listings">My BnBs</a>`, landlord: `<a href="/account#listings">My listings</a>`,
    mover: `<a href="/movers/requests">Moving requests</a>`, tenant: `<a href="/account#saved">Saved</a>` }[act] || "";
  const nav = user
    ? `${roleLink}${act === "host" ? `<a class="btn btn-sun" href="/post?deal=stay">Post a BnB</a>` : `<a class="btn btn-sun" href="/post">Post a property</a>`}${bell(user, "d")}${meMenu(user, act)}`
    : `<a href="/login">Sign in</a><a class="btn btn-sun" href="/post">Post a property</a>`;
  const tabbar = `<nav class="tabbar" aria-label="Quick links"><a href="/">${ICON.home}<span>Home</span></a><a href="/houses-for-rent/">${ICON.search}<span>Search</span></a><a class="tab-post" href="/post">${ICON.plus}<span>Post</span></a><a href="${user ? "/account#saved" : "/login?next=/account%23saved"}">${ICON.heart}<span>Saved</span></a><a href="${user ? "/account" : "/login"}">${ICON.user}${user && (user.unread || user.notes) ? `<span class="tb-n" aria-label="${(user.unread || 0) + (user.notes || 0)} new">${count((user.unread || 0) + (user.notes || 0))}</span>` : ""}<span>${user ? "Account" : "Sign in"}</span></a></nav>`;
  return `<!doctype html><html lang="en-KE" class="__PAL__" data-theme="__THEME__"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t)}</title><meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${origin}${canonical}">` : ""}${noindex ? `<meta name="robots" content="noindex">` : ""}
<meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:site_name" content="${SITE.brand}"><meta property="og:type" content="${ogType}"><meta property="og:locale" content="en_KE">${canonical ? `<meta property="og:url" content="${origin}${canonical}">` : ""}${ogImage ? `<meta property="og:image" content="${origin}${ogImage}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${origin}${ogImage}">` : `<meta name="twitter:card" content="summary">`}__VERIFY__
<meta name="theme-color" content="#102A43"><link rel="icon" href="/img/favicon.svg" type="image/svg+xml"><link rel="alternate icon" href="/img/favicon-64.png" type="image/png"><link rel="apple-touch-icon" href="/img/apple-touch-icon.png"><link rel="manifest" href="/manifest.json">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
__FONTS__
<link rel="stylesheet" href="/css/site.css?v=54"><link rel="stylesheet" href="/css/premium.css?v=39">${head}</head><body><a class="skip-link" href="#main-content">Skip to main content</a>
<div class="apptop no-app" id="apptop"><a href="${SITE.play}&referrer=utm_source%3Dsite%26utm_medium%3Dtopbar"><img src="/img/app-icon-192.png" alt="" width="20" height="20"><span class="at-long"><b>New:</b> the Plug wa Keja app is free on Google Play</span><span class="at-short">Free Plug wa Keja app</span><u>Get the app</u></a><button type="button" aria-label="Close" id="apptop-x">×</button></div>
<script>try{var b=document.getElementById("apptop"),c=window.Capacitor;if((c&&c.isNativePlatform&&c.isNativePlatform())||matchMedia("(display-mode: standalone)").matches||location.pathname==="/app"||Date.now()-(+localStorage.getItem("pk_apptop")||0)<12096e5)b.hidden=true}catch(e){}</script>
<header class="top${canonical === "/" ? " market-header" : ""}"><div class="wrap top-in">
${canonical === "/" ? `<div class="market-brand"><a class="brand" href="/" aria-label="Plug wa Keja home">${LOGO}</a><span class="market-tagline"><span class="market-kenya" aria-hidden="true"></span>Plugging Kenyans into better homes</span></div>` : `<a class="brand" href="/" aria-label="Plug wa Keja home">${LOGO}</a>`}
<nav class="nav" id="nav"><a href="/houses-for-rent/">Rent</a><a href="/houses-for-sale/">Buy</a><a href="/short-stays/">BnBs</a><a href="/find-an-agent">Find an agent</a><a href="/movers/">Movers</a><a class="nav-check" href="/mulika-mwizi">${ICON.shield}Mulika Mwizi</a><a class="nav-more no-app" href="/app">Get the app</a><a class="nav-more" href="/budget-planner">Budget planner</a><a class="nav-more" href="/blog/">Guides</a>${nav}</nav>
${user ? bell(user, "m") : ""}<button class="menu" type="button" aria-controls="nav" aria-label="Menu" aria-expanded="false" onclick="this.setAttribute('aria-expanded',document.getElementById('nav').classList.toggle('open'))"><span></span><span></span><span></span></button>
</div></header>
<main id="main-content" tabindex="-1">${body}</main>
__WA_FAB__${tabbar}
<footer class="foot"><div class="wrap foot-in">
<div><a class="brand" href="/" aria-label="Plug wa Keja home">${LOGO_DARK}</a><p>${SITE.tagline}.</p>
<p class="safe">Pay viewing fees only to verified agents, and never pay a deposit before you have seen the house and signed an agreement. <a href="/safety">Stay safe</a></p></div>
<div><h4>Find</h4><a href="/houses-for-rent/">Houses for rent</a><a href="/houses-for-sale/">Houses for sale</a><a href="/short-stays/">BnBs</a><a href="/land-for-sale/">Land for sale</a><a href="/locations/">All locations</a></div>
<div><h4>Get help</h4><a href="/find-an-agent">Hire an agent</a><a href="/movers/">Verified movers</a><a href="/moving-request">Request a move</a><a href="/budget-planner">Budget planner</a><a href="/safety">Avoid scams</a><a href="/mulika-mwizi">Mulika Mwizi: report a scammer</a></div>
<div><h4>For professionals</h4><a href="/post">List a property</a><a href="/agents/join">Join as an agent</a><a href="/movers/join">Join as a mover</a></div>
<div><h4>Company</h4><a href="/about">About</a><a href="/blog/">Blog</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/delete-account">Delete account</a><a class="no-app" href="/app">Get the Android app</a><a href="/contact">Contact us</a>__WA_FOOTER__<a href="mailto:${SITE.email}">${SITE.email}</a></div>
</div><div class="wrap small">© ${new Date().getFullYear()} ${SITE.company}. ${SITE.full}.</div></footer>
<script src="/js/app.js?v=40" defer></script></body></html>`;
}

export const THEMES = {
  vibrant: { name: "Bold & Vibrant", fonts: "family=Outfit:wght@600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800", color: "#ff5a3c" },
};
export const themeHead = (t) => `<link href="https://fonts.googleapis.com/css2?${THEMES[t].fonts}&display=swap" rel="stylesheet">`;

// The first few cards on a page are on screen straight away, so their photos load first and at once;
// the rest wait until the visitor scrolls near them.
// Promotes the Android app. Hidden inside the app itself (.no-app). "from" tells Google Play where the install came from.
export function appPromo(from, title = "Get the Plug wa Keja app") {
  return `<aside class="apppromo no-app"><img src="/img/app-icon-192.png" alt="" width="64" height="64" loading="lazy">
<div><h2>${title}</h2><p>Free on Google Play. Save homes, get alerts for new listings, chat with agents and owners, and watch video tours, all on your phone.</p>
<a class="btn btn-sun" href="${SITE.play}&referrer=utm_source%3Dsite%26utm_medium%3D${from}">Get it on Google Play</a> <a class="small" href="/app">Learn more</a></div></aside>`;
}

export function card(l, i = 99) {
  const photo = l.cover ? `<img src="/photo/${l.cover}" alt=""${i < 4 ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">` : `<div class="noimg">No photo yet</div>`;
  const beds = l.type === "land" || l.type === "commercial" ? TYPE_ONE[l.type] : l.bedrooms == 0 ? TYPE_ONE[l.type] : `${l.bedrooms} bed ${TYPE_ONE[l.type]?.toLowerCase()}`;
  return `<article class="card" data-price="${l.price}" data-deal="${l.deal}"><form method="post" action="/favourite" class="card-save"><input type="hidden" name="listing" value="${l.id}"><button data-save="${l.id}" aria-label="Save this home" aria-pressed="false">${ICON.heart}</button></form><a href="${listingUrl(l)}"><div class="card-img">${photo}<span class="tag tag-${l.lister}">${LISTER[l.lister] || ""}</span></div>
<div class="card-b"><div class="price">${kes(l.price)}${l.deal === "rent" ? "<small>/month</small>" : l.deal === "stay" ? "<small>/night</small>" : ""}</div>
<h3>${esc(l.title)}</h3>${l.identity_verified ? identityBadge : ""}<p class="muted">${esc(beds)} · ${esc(l.loc_name)}, ${esc(l.town)}</p><p class="vfee">${l.lister === "agent" && l.viewing_fee ? `Viewing fee ${kes(l.viewing_fee)}` : "Free viewing"}</p></div></a><button type="button" class="compare-add" hidden aria-pressed="false">Compare</button></article>`;
}

export const empty = (msg, cta = "") => `<div class="empty"><p>${msg}</p>${cta}</div>`;
export const field = (label, input, hint = "") => `<label class="f"><span>${label}</span>${input}${hint ? `<small>${hint}</small>` : ""}</label>`;
export const opts = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(sel ?? "") ? " selected" : ""}>${esc(t)}</option>`).join("");
