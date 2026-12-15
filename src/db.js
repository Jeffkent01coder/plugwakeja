import { DurableObject } from "cloudflare:workers";
import * as BK from "./backup-core.js";
import { locationRows } from "./locations.js";

// One Durable Object holds the whole database (SQLite). The worker calls it over RPC.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, phone TEXT,
    role TEXT DEFAULT 'tenant', pass TEXT, created INTEGER, banned INTEGER DEFAULT 0, admin INTEGER DEFAULT 0,
    verified INTEGER DEFAULT 0, company TEXT, earb TEXT)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER, expires INTEGER)`,
  `CREATE TABLE IF NOT EXISTS locations (id INTEGER PRIMARY KEY, slug TEXT UNIQUE, name TEXT, town TEXT,
    town_slug TEXT, county TEXT, lat REAL, lng REAL, level TEXT, guide TEXT, hidden INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS listings (id INTEGER PRIMARY KEY, user_id INTEGER, deal TEXT, type TEXT, title TEXT,
    description TEXT, price INTEGER, bedrooms INTEGER, bathrooms INTEGER, furnished INTEGER DEFAULT 0,
    location_id INTEGER, lat REAL, lng REAL, exact_pin INTEGER DEFAULT 0, lister TEXT, amenities TEXT,
    status TEXT DEFAULT 'pending', note TEXT, created INTEGER, updated INTEGER, expires INTEGER,
    views INTEGER DEFAULT 0, featured INTEGER DEFAULT 0, cover INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_list ON listings(status, deal, type, location_id)`,
  `CREATE TABLE IF NOT EXISTS photos (id INTEGER PRIMARY KEY, listing_id INTEGER, ord INTEGER, mime TEXT,
    hash TEXT, data BLOB)`,
  `CREATE INDEX IF NOT EXISTS ix_photo ON photos(listing_id)`,
  `CREATE INDEX IF NOT EXISTS ix_photo_hash ON photos(hash)`,
  `CREATE TABLE IF NOT EXISTS enquiries (id INTEGER PRIMARY KEY, listing_id INTEGER, to_user INTEGER,
    from_user INTEGER, message TEXT, created INTEGER, seen INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS favourites (user_id INTEGER, listing_id INTEGER, PRIMARY KEY(user_id, listing_id))`,
  `CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, kind TEXT, target_id INTEGER, user_id INTEGER,
    reason TEXT, created INTEGER, status TEXT DEFAULT 'open')`,
  `CREATE TABLE IF NOT EXISTS agents (user_id INTEGER PRIMARY KEY, earb TEXT, areas TEXT, bio TEXT,
    office TEXT, status TEXT DEFAULT 'pending', created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS agent_requests (id INTEGER PRIMARY KEY, client_id INTEGER, location_id INTEGER,
    deal TEXT, budget INTEGER, bedrooms INTEGER, move_date TEXT, needs TEXT, status TEXT DEFAULT 'open', created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS agent_offers (id INTEGER PRIMARY KEY, request_id INTEGER, agent_id INTEGER,
    fee INTEGER, message TEXT, created INTEGER, status TEXT DEFAULT 'sent')`,
  `CREATE TABLE IF NOT EXISTS movers (user_id INTEGER PRIMARY KEY, company TEXT, kra TEXT, areas TEXT, bio TEXT,
    insured INTEGER DEFAULT 0, vehicles TEXT, status TEXT DEFAULT 'pending', created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS move_requests (id INTEGER PRIMARY KEY, client_id INTEGER, from_loc INTEGER,
    to_loc INTEGER, move_date TEXT, size TEXT, items TEXT, packing INTEGER DEFAULT 0, status TEXT DEFAULT 'open', created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS move_bids (id INTEGER PRIMARY KEY, request_id INTEGER, mover_id INTEGER,
    price INTEGER, message TEXT, created INTEGER, status TEXT DEFAULT 'sent')`,
  `CREATE TABLE IF NOT EXISTS scam_reports (id INTEGER PRIMARY KEY, number TEXT, used_name TEXT, kind TEXT, platform TEXT, link TEXT,
    location_id INTEGER, amount INTEGER DEFAULT 0, happened TEXT, story TEXT, reporter_id INTEGER, status TEXT DEFAULT 'pending', created INTEGER, verified_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_scam ON scam_reports(number, status)`,
  `CREATE TABLE IF NOT EXISTS mm_comments (id INTEGER PRIMARY KEY, post_id INTEGER, user_id INTEGER, body TEXT, created INTEGER, hidden INTEGER DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS ix_mmc ON mm_comments(post_id)`,
  `CREATE TABLE IF NOT EXISTS scam_evidence (id INTEGER PRIMARY KEY, report_id INTEGER, mime TEXT, data BLOB)`,
  `CREATE TABLE IF NOT EXISTS team_checks (date TEXT, task_id TEXT, done INTEGER DEFAULT 0, note TEXT, at INTEGER, PRIMARY KEY(date, task_id))`,
  `CREATE TABLE IF NOT EXISTS team_days (date TEXT PRIMARY KEY, log TEXT, completed_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)`,
  // Applications to list (landlord, BnB host): KYC details reviewed by an admin before the role is granted.
  `CREATE TABLE IF NOT EXISTS role_apps (id INTEGER PRIMARY KEY, user_id INTEGER, role TEXT, status TEXT DEFAULT 'pending', data TEXT, note TEXT, created INTEGER, decided INTEGER, admin_id INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_role_apps ON role_apps(status, created)`,
  `CREATE INDEX IF NOT EXISTS ix_role_apps_u ON role_apps(user_id, role)`,
  // ID photos, selfies and proof of ownership. Only admins can open them (/kyc/doc/:id), never cached.
  `CREATE TABLE IF NOT EXISTS kyc_docs (id INTEGER PRIMARY KEY, app_id INTEGER, kind TEXT, mime TEXT, data BLOB)`,
  `CREATE INDEX IF NOT EXISTS ix_kyc_docs ON kyc_docs(app_id)`,
  `CREATE TABLE IF NOT EXISTS password_resets (hash TEXT PRIMARY KEY, user_id INTEGER, created INTEGER, expires INTEGER, used INTEGER DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS ix_password_resets ON password_resets(user_id, created)`,
  `CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY, user_id INTEGER, kind TEXT, title TEXT, body TEXT, url TEXT, app_url TEXT, created INTEGER, seen INTEGER DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS ix_notifications ON notifications(user_id, seen, id)`,
  `CREATE TABLE IF NOT EXISTS saved_searches (id INTEGER PRIMARY KEY, user_id INTEGER, path TEXT, label TEXT, spec TEXT, created INTEGER, last_seen INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_ss ON saved_searches(user_id)`,
  `CREATE TABLE IF NOT EXISTS viewings (id INTEGER PRIMARY KEY, listing_id INTEGER, user_id INTEGER, to_user INTEGER, day TEXT, slot TEXT, status TEXT DEFAULT 'requested', created INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_view ON viewings(to_user, status)`,
  `CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY, kind TEXT, ref_id INTEGER, location_id INTEGER, owner_id INTEGER, prefer INTEGER,
    status TEXT DEFAULT 'queued', round INTEGER DEFAULT 0, agent_id INTEGER, title TEXT, detail TEXT, created INTEGER, assigned_at INTEGER, contacted_at INTEGER, done_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_jobs ON jobs(status, agent_id)`,
  `CREATE TABLE IF NOT EXISTS job_offers (id INTEGER PRIMARY KEY, job_id INTEGER, agent_id INTEGER, round INTEGER DEFAULT 0, status TEXT DEFAULT 'offered',
    offered_at INTEGER, expires_at INTEGER, responded_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_joffers ON job_offers(agent_id, status)`,
  `CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, user_id INTEGER, created INTEGER, seen INTEGER)`,
  `CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, admin_id INTEGER, action TEXT, target TEXT, created INTEGER)`,
  // Inbox: one thread per (listing, client). owner_id is whoever answers for the listing (agent or lister).
  `CREATE TABLE IF NOT EXISTS threads (id INTEGER PRIMARY KEY, listing_id INTEGER, client_id INTEGER, owner_id INTEGER, created INTEGER, last_at INTEGER,
    last_body TEXT, last_from INTEGER, client_seen INTEGER DEFAULT 0, owner_seen INTEGER DEFAULT 0, client_mailed INTEGER DEFAULT 0, owner_mailed INTEGER DEFAULT 0, UNIQUE(listing_id, client_id))`,
  `CREATE INDEX IF NOT EXISTS threads_owner ON threads(owner_id, last_at)`,
  `CREATE INDEX IF NOT EXISTS threads_client ON threads(client_id, last_at)`,
  `CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, thread_id INTEGER, sender_id INTEGER, body TEXT, created INTEGER)`,
  `CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_id, id)`,
  // Short property videos. A row in SQLite can hold at most 2 MB, so the file is kept in 1.5 MB pieces.
  `CREATE TABLE IF NOT EXISTS videos (id INTEGER PRIMARY KEY, listing_id INTEGER UNIQUE, mime TEXT, size INTEGER, seconds INTEGER, parts INTEGER, created INTEGER)`,
  `CREATE TABLE IF NOT EXISTS video_parts (video_id INTEGER, n INTEGER, data BLOB, PRIMARY KEY(video_id, n))`,
];

export class Database extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      for (const s of SCHEMA) this.sql.exec(s);
      for (const a of ["ALTER TABLE users ADD COLUMN kyc_session TEXT", "ALTER TABLE users ADD COLUMN kyc_status TEXT", "ALTER TABLE users ADD COLUMN kyc_at INTEGER", "ALTER TABLE scam_reports ADD COLUMN title TEXT", "ALTER TABLE scam_reports ADD COLUMN anon INTEGER DEFAULT 1", "ALTER TABLE scam_reports ADD COLUMN metoo INTEGER DEFAULT 0", "ALTER TABLE listings ADD COLUMN viewing_fee INTEGER", "ALTER TABLE users ADD COLUMN kind TEXT", "ALTER TABLE users ADD COLUMN looking TEXT", "ALTER TABLE listings ADD COLUMN deposit INTEGER", "ALTER TABLE agents ADD COLUMN kyc_status TEXT", "ALTER TABLE agents ADD COLUMN kyc_session TEXT", "ALTER TABLE agents ADD COLUMN kyc_at INTEGER", "ALTER TABLE agents ADD COLUMN founding INTEGER DEFAULT 0", "ALTER TABLE agents ADD COLUMN member_until INTEGER", "ALTER TABLE agents ADD COLUMN kra TEXT", "ALTER TABLE listings ADD COLUMN want_agent INTEGER DEFAULT 0", "ALTER TABLE listings ADD COLUMN agent_id INTEGER", "ALTER TABLE listings ADD COLUMN extras TEXT", "ALTER TABLE listings ADD COLUMN alerted INTEGER DEFAULT 0"])
        try { this.sql.exec(a); } catch {}
      // Several roles per account (see roles.js). Fill in older accounts once: their sign-up role, plus
      // host if they have a BnB listing and landlord if they have posted a home to rent or sell themselves.
      try { this.sql.exec("ALTER TABLE users ADD COLUMN roles TEXT"); } catch {}
      this.sql.exec(`UPDATE users SET roles = COALESCE(NULLIF(role,''),'tenant')
        || CASE WHEN COALESCE(role,'')<>'host' AND EXISTS (SELECT 1 FROM listings l WHERE l.user_id=users.id AND l.deal='stay') THEN ',host' ELSE '' END
        || CASE WHEN COALESCE(role,'') NOT IN ('landlord','agent') AND EXISTS (SELECT 1 FROM listings l WHERE l.user_id=users.id AND l.deal<>'stay' AND l.lister IN ('owner','caretaker','tenant')) THEN ',landlord' ELSE '' END
        WHERE roles IS NULL OR roles=''`);
      // Roles that list or offer services now need an admin's approval (see apply.js). Once, keep only what an
      // account has already earned: landlord or host if it has posted such a listing, agent or mover if approved.
      // Everyone can look for a home. Earned landlord and host roles get an approved application on record.
      try { this.sql.exec("ALTER TABLE users ADD COLUMN wants TEXT"); } catch {}
      // The roles change (applications to list) is not run here: an admin reviews who it affects and switches it on. See applyRolesChange().
      const n =this.sql.exec("SELECT COUNT(*) AS n FROM locations").one().n;
      if (!n) for (const r of locationRows())
        this.sql.exec("INSERT OR IGNORE INTO locations (slug,name,town,town_slug,county,lat,lng,level) VALUES (?,?,?,?,?,?,?,?)",
          r.slug, r.name, r.town, r.town_slug, r.county, r.lat, r.lng, r.level);
    });
  }
  // Rows as plain objects. BLOB columns come back as ArrayBuffer.
  all(q, ...p) { return this.sql.exec(q, ...p).toArray(); }
  one(q, ...p) { return this.sql.exec(q, ...p).toArray()[0] || null; }
  run(q, ...p) {
    const c = this.sql.exec(q, ...p);
    c.toArray();
    const id = this.sql.exec("SELECT last_insert_rowid() AS id").one().id;
    return { id, changes: c.rowsWritten };
  }
  // Several writes in one transaction: [[sql, ...params], ...]
  tx(list) {
    return this.ctx.storage.transactionSync(() => list.map(([q, ...p]) => this.run(q, ...p)));
  }

  // Applications to list, step by step for existing accounts. Until an admin switches this on (Admin, Roles change),
  // existing accounts keep the roles they ticked themselves; new sign-ups already start as "looking for a home".
  // Step 1 keeps only roles an account has earned: landlord or host if it has such a listing, agent or mover if approved.
  // Step 2 keeps hosts who passed the ID check and tells everyone else how to apply for the roles they lost.
  rolesChangeDone() { return this.sql.exec("SELECT v FROM settings WHERE k='roles_v3'").toArray()[0]?.v || null; }
  rolesChangeReport() {
    const earned = `'tenant'
      || CASE WHEN EXISTS (SELECT 1 FROM listings l WHERE l.user_id=u.id AND l.deal<>'stay' AND l.lister IN ('owner','caretaker','tenant')) OR EXISTS (SELECT 1 FROM role_apps a WHERE a.user_id=u.id AND a.role='landlord' AND a.status='approved') THEN ',landlord' ELSE '' END
      || CASE WHEN EXISTS (SELECT 1 FROM listings l WHERE l.user_id=u.id AND l.deal='stay') OR u.kyc_status='approved' OR EXISTS (SELECT 1 FROM role_apps a WHERE a.user_id=u.id AND a.role='host' AND a.status='approved') THEN ',host' ELSE '' END
      || CASE WHEN EXISTS (SELECT 1 FROM agents a WHERE a.user_id=u.id AND a.status='approved') THEN ',agent' ELSE '' END
      || CASE WHEN EXISTS (SELECT 1 FROM movers m WHERE m.user_id=u.id AND m.status='approved') THEN ',mover' ELSE '' END`;
    const rows = this.sql.exec(`SELECT id, name, email, roles, ${earned} AS keep, (SELECT COUNT(*) FROM listings l WHERE l.user_id=u.id AND l.status IN ('live','pending')) AS live
      FROM users u WHERE banned=0 ORDER BY id`).toArray();
    const lose = (r) => String(r.roles || "").split(",").filter((x) => x && !String(r.keep).split(",").includes(x));
    const hit = rows.map((r) => ({ id: r.id, name: r.name, email: r.email, live: r.live, lose: lose(r) })).filter((r) => r.lose.length);
    const byRole = {};
    for (const r of hit) for (const x of r.lose) byRole[x] = (byRole[x] || 0) + 1;
    return { users: rows.length, affected: hit.length, byRole, sample: hit.slice(0, 200), done: this.rolesChangeDone() };
  }
  applyRolesChange() {
    if (this.rolesChangeDone()) return { done: this.rolesChangeDone(), already: true };
    this.ctx.storage.transactionSync(() => {
      if (!this.sql.exec("SELECT v FROM settings WHERE k='roles_v2'").toArray().length) {
        const now = Date.now();
        this.sql.exec(`UPDATE users SET wants = CASE WHEN COALESCE(wants,'')='' THEN roles ELSE wants END, roles = 'tenant'
          || CASE WHEN EXISTS (SELECT 1 FROM listings l WHERE l.user_id=users.id AND l.deal<>'stay' AND l.lister IN ('owner','caretaker','tenant')) OR EXISTS (SELECT 1 FROM role_apps a WHERE a.user_id=users.id AND a.role='landlord' AND a.status='approved') THEN ',landlord' ELSE '' END
          || CASE WHEN EXISTS (SELECT 1 FROM listings l WHERE l.user_id=users.id AND l.deal='stay') OR EXISTS (SELECT 1 FROM role_apps a WHERE a.user_id=users.id AND a.role='host' AND a.status='approved') THEN ',host' ELSE '' END
          || CASE WHEN EXISTS (SELECT 1 FROM agents a WHERE a.user_id=users.id AND a.status='approved') THEN ',agent' ELSE '' END
          || CASE WHEN EXISTS (SELECT 1 FROM movers m WHERE m.user_id=users.id AND m.status='approved') THEN ',mover' ELSE '' END`);
        this.sql.exec("UPDATE users SET role='tenant' WHERE ','||roles||',' NOT LIKE '%,'||COALESCE(role,'')||',%'");
        for (const r of ["landlord", "host"])
          this.sql.exec(`INSERT INTO role_apps (user_id,role,status,data,note,created,decided) SELECT id,?,'approved','{}','Existing lister',?,? FROM users u WHERE ','||roles||',' LIKE ? AND NOT EXISTS (SELECT 1 FROM role_apps a WHERE a.user_id=u.id AND a.role=? AND a.status='approved')`, r, now, now, `%,${r},%`, r);
        this.sql.exec("INSERT INTO settings (k,v) VALUES ('roles_v2', ?)", String(now));
      }
      // Once, right after the step above: hosts who already passed the ID check keep hosting, and everyone who
      // had asked for a role they no longer hold is told, in their notifications, how to apply for it.
      if (!this.sql.exec("SELECT v FROM settings WHERE k='roles_v3'").toArray().length) {
        const now = Date.now();
        this.sql.exec("UPDATE users SET roles = roles || ',host' WHERE kyc_status='approved' AND ','||roles||',' NOT LIKE '%,host,%'");
        this.sql.exec(`INSERT INTO role_apps (user_id,role,status,data,note,created,decided) SELECT id,'host','approved','{}','Passed the host ID check before applications began',?,?
          FROM users u WHERE kyc_status='approved' AND NOT EXISTS (SELECT 1 FROM role_apps a WHERE a.user_id=u.id AND a.role='host')`, now, now);
        const TELL = {
          landlord: ["Listing homes now needs a quick check", "To keep scammers off Plug wa Keja, landlords now send their ID and proof they own or manage the place before listing. It takes about five minutes.", "/apply?role=landlord"],
          host: ["Hosting BnBs now needs a quick check", "To keep guests safe, hosts now send their ID and proof they may host the place before posting a BnB. It takes about five minutes.", "/apply?role=host"],
          agent: ["Send your agent details to start", "Agents get their account once our team has checked their EARB or ID number.", "/agents/join"],
          mover: ["Send your company details to start", "Movers get their account once our team has checked their company details.", "/movers/join"],
        };
        for (const [r, [title, body, url]] of Object.entries(TELL))
          this.sql.exec(`INSERT INTO notifications (user_id,kind,title,body,url,app_url,created) SELECT id,'info',?,?,?,?,? FROM users u
            WHERE ','||COALESCE(wants,'')||',' LIKE ? AND ','||roles||',' NOT LIKE ? AND banned=0
              AND NOT EXISTS (SELECT 1 FROM role_apps a WHERE a.user_id=u.id AND a.role=?)
              AND NOT EXISTS (SELECT 1 FROM ${r === "agent" ? "agents" : "movers"} x WHERE x.user_id=u.id AND ? IN ('agent','mover'))`,
            title, body, url, url, now, `%,${r},%`, `%,${r},%`, r, r);
        this.sql.exec("INSERT INTO settings (k,v) VALUES ('roles_v3', ?)", String(now));
      }
    });
    return { done: this.rolesChangeDone() };
  }

  // Backups and restore points (see backup-core.js). Only the worker can call these.
  backupNow(opts) { return BK.makeBackup(this, opts); }
  restorePointNow(opts) { return BK.saveRestorePoint(this, opts); }
  restoreTo(opts) { return BK.restoreTo(this, opts); }
  counts() { return BK.tableCounts(this.sql); }
}
