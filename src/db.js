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

  // Backups and restore points (see backup-core.js). Only the worker can call these.
  backupNow(opts) { return BK.makeBackup(this, opts); }
  restorePointNow(opts) { return BK.saveRestorePoint(this, opts); }
  restoreTo(opts) { return BK.restoreTo(this, opts); }
  counts() { return BK.tableCounts(this.sql); }
}
