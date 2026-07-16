import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

export interface Team {
  id: string;
  name: string;
  captain: string;
  captainEmail: string;
  captainPhone: string;
  club: string;
  members: number;
  boatM: number;
  ergM: number;
  pledgePerKm: number;
  notes: string;
  status: "pending" | "approved";
  registeredAt: string;
  manage_token: string;
  pledge_token: string;
}

export type PledgeType = "flat" | "per_km";

export interface Pledge {
  id: string;
  team_id: string;
  name: string;
  email: string;
  type: PledgeType;
  amount: number;
  received: number;
  received_at: string | null;
  created_at: string;
}

export type BoatType = "8+" | "4+" | "4x" | "2x" | "1x" | "4-" | "2-";
export const VALID_BOAT_TYPES: BoatType[] = ["8+", "4+", "4x", "2x", "1x", "4-", "2-"];

export interface TeamShift {
  id: string;
  team_id: string;
  start_min: number;
  end_min: number;
  boat_type: BoatType;
  created_at: string;
}

export interface ShiftSeat {
  id: number;
  shift_id: string;
  seat_pos: number;
  rower_name: string;
}

export interface TeamShiftWithSeats extends TeamShift {
  seats: ShiftSeat[];
}

export interface TeamsData {
  eventYear: string;
  eventDate: string;
  lastUpdated: string;
  teams: Team[];
}

export interface ScheduleItem {
  time: string;
  title: string;
  description: string;
  category: string;
}

export interface Sponsor {
  name: string;
  url: string;
  logo: string;
}

export interface SponsorTier {
  name: string;
  color: string;
  sponsors: Sponsor[];
}

export interface EventConfig {
  siteUrl: string;
  name: string;
  tagline: string;
  edition: string;
  date: string;
  sunriseTime: string;
  sunsetTime: string;
  location: string;
  venue: string;
  address: string;
  description: string;
  heroSubtitle: string;
  cause: string;
  donationUrl: string;
  registrationOpen: boolean;
  registrationDeadline: string;
  contactEmail: string;
  contactPhone: string;
  prizes: string[];
  amenities: string[];
  format: string;
}

function parseScheduleMinutes(t: string): number {
  const m = t.match(/^(\d+):(\d+)\s*(AM|PM)$/i);
  if (!m) return 0;
  let h = parseInt(m[1]);
  const min = parseInt(m[2]);
  if (m[3].toUpperCase() === "PM" && h !== 12) h += 12;
  if (m[3].toUpperCase() === "AM" && h === 12) h = 0;
  return h * 60 + min;
}

let _db: Database.Database | null = null;

function dbPath(): string {
  const dataDir = process.env.DATA_DIR;
  if (dataDir) return path.join(dataDir, "teams.db");
  return path.join(process.cwd(), "content", "teams.db");
}

export function getDb(): Database.Database {
  if (_db) return _db;
  _db = new Database(dbPath());
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  initSchema(_db);
  return _db;
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS schedule_items (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      time         TEXT NOT NULL,
      time_minutes INTEGER NOT NULL DEFAULT 0,
      title        TEXT NOT NULL DEFAULT '',
      description  TEXT NOT NULL DEFAULT '',
      category     TEXT NOT NULL DEFAULT 'row'
    );
    CREATE TABLE IF NOT EXISTS sponsor_tiers (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      name       TEXT NOT NULL,
      color      TEXT NOT NULL DEFAULT 'silver'
    );
    CREATE TABLE IF NOT EXISTS sponsors (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      tier_id    INTEGER NOT NULL REFERENCES sponsor_tiers(id),
      sort_order INTEGER NOT NULL DEFAULT 0,
      name       TEXT NOT NULL DEFAULT '',
      url        TEXT NOT NULL DEFAULT '',
      logo       TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS teams (
      id           TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      captain      TEXT NOT NULL,
      captainEmail TEXT NOT NULL DEFAULT '',
      captainPhone TEXT NOT NULL DEFAULT '',
      club         TEXT NOT NULL DEFAULT '',
      members      INTEGER NOT NULL DEFAULT 1,
      boatM        INTEGER NOT NULL DEFAULT 0,
      ergM         INTEGER NOT NULL DEFAULT 0,
      pledgePerKm  REAL NOT NULL DEFAULT 0,
      notes        TEXT NOT NULL DEFAULT '',
      status       TEXT NOT NULL DEFAULT 'pending',
      registeredAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS photo_sections (
      section TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS event_photos (
      id         TEXT PRIMARY KEY,
      filename   TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS team_photos (
      id         TEXT PRIMARY KEY,
      team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      filename   TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS before_after_pairs (
      id             TEXT PRIMARY KEY,
      team_id        TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      before_id      TEXT NOT NULL,
      after_id       TEXT NOT NULL,
      shift_minutes  INTEGER,
      created_at     TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS event_config (
      id   INTEGER PRIMARY KEY DEFAULT 1,
      data TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS team_shifts (
      id         TEXT PRIMARY KEY,
      team_id    TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      start_min  INTEGER NOT NULL,
      end_min    INTEGER NOT NULL,
      boat_type  TEXT NOT NULL DEFAULT '8+',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shift_seats (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      shift_id   TEXT NOT NULL REFERENCES team_shifts(id) ON DELETE CASCADE,
      seat_pos   INTEGER NOT NULL,
      rower_name TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS pledges (
      id          TEXT PRIMARY KEY,
      team_id     TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      email       TEXT NOT NULL,
      type        TEXT NOT NULL DEFAULT 'flat',
      amount      REAL NOT NULL DEFAULT 0,
      received    INTEGER NOT NULL DEFAULT 0,
      received_at TEXT,
      created_at  TEXT NOT NULL
    );
  `);

  try {
    db.exec("ALTER TABLE sponsor_tiers ADD COLUMN color TEXT NOT NULL DEFAULT 'silver'");
    db.exec("UPDATE sponsor_tiers SET color = 'gold' WHERE LOWER(name) = 'gold'");
    db.exec("UPDATE sponsor_tiers SET color = 'bronze' WHERE LOWER(name) = 'bronze'");
  } catch {
    // column already exists – nothing to do
  }

  try {
    db.exec("ALTER TABLE before_after_pairs ADD COLUMN before_taken_at TEXT");
  } catch {
    /* already exists */
  }
  try {
    db.exec("ALTER TABLE before_after_pairs ADD COLUMN after_taken_at TEXT");
  } catch {
    /* already exists */
  }
  try {
    db.exec("ALTER TABLE teams ADD COLUMN manage_token TEXT NOT NULL DEFAULT ''");
  } catch {
    /* already exists */
  }
  try {
    db.exec("ALTER TABLE teams ADD COLUMN pledge_token TEXT NOT NULL DEFAULT ''");
  } catch {
    /* already exists */
  }

  const insertMeta = db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)");
  insertMeta.run("eventYear", new Date().getFullYear().toString());
  insertMeta.run("eventDate", "");
  insertMeta.run("lastUpdated", new Date().toISOString());
  insertMeta.run("eventTimezone", "America/Vancouver");

  const insertSection = db.prepare(
    "INSERT OR IGNORE INTO photo_sections (section, enabled) VALUES (?, 0)"
  );
  insertSection.run("event");
  insertSection.run("teams");
  insertSection.run("before_after");

  const { ecc } = db.prepare("SELECT COUNT(*) as ecc FROM event_config WHERE id = 1").get() as {
    ecc: number;
  };
  if (ecc === 0) {
    const eventJsonPath = path.join(process.cwd(), "content", "event.json");
    if (fs.existsSync(eventJsonPath)) {
      try {
        const raw = fs.readFileSync(eventJsonPath, "utf-8");
        db.prepare("INSERT OR IGNORE INTO event_config (id, data) VALUES (1, ?)").run(raw);
      } catch {
        /* seeding failed */
      }
    }
  }

  const { sc } = db.prepare("SELECT COUNT(*) as sc FROM schedule_items").get() as { sc: number };
  if (sc === 0) {
    const schedJsonPath = path.join(process.cwd(), "content", "schedule.json");
    if (fs.existsSync(schedJsonPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(schedJsonPath, "utf-8")) as {
          items: ScheduleItem[];
        };
        if (Array.isArray(raw.items)) {
          const insertSched = db.prepare(`
            INSERT INTO schedule_items (time, time_minutes, title, description, category)
            VALUES (@time, @time_minutes, @title, @description, @category)
          `);
          const sorted = [...raw.items].sort(
            (a, b) => parseScheduleMinutes(a.time) - parseScheduleMinutes(b.time)
          );
          db.transaction((items: ScheduleItem[]) => {
            for (const item of items)
              insertSched.run({ ...item, time_minutes: parseScheduleMinutes(item.time) });
          })(sorted);
        }
      } catch {
        // seeding failed; continue with empty schedule
      }
    }
  }

  const { stc } = db.prepare("SELECT COUNT(*) as stc FROM sponsor_tiers").get() as { stc: number };
  if (stc === 0) {
    const sponsorsJsonPath = path.join(process.cwd(), "content", "sponsors.json");
    if (fs.existsSync(sponsorsJsonPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(sponsorsJsonPath, "utf-8")) as {
          tiers: SponsorTier[];
        };
        if (Array.isArray(raw.tiers)) {
          const insertTier = db.prepare(
            "INSERT INTO sponsor_tiers (name, color, sort_order) VALUES (@name, @color, @sort_order)"
          );
          const insertSponsor = db.prepare(
            "INSERT INTO sponsors (tier_id, name, url, logo, sort_order) VALUES (@tier_id, @name, @url, @logo, @sort_order)"
          );
          const colorByName: Record<string, string> = { gold: "gold", bronze: "bronze" };
          db.transaction(() => {
            for (let ti = 0; ti < raw.tiers.length; ti++) {
              const tierColor = colorByName[raw.tiers[ti].name.toLowerCase()] ?? "silver";
              const { lastInsertRowid } = insertTier.run({
                name: raw.tiers[ti].name,
                color: tierColor,
                sort_order: ti,
              });
              for (let si = 0; si < raw.tiers[ti].sponsors.length; si++) {
                insertSponsor.run({
                  tier_id: lastInsertRowid,
                  sort_order: si,
                  ...raw.tiers[ti].sponsors[si],
                });
              }
            }
          })();
        }
      } catch {
        // seeding failed; continue with empty sponsors
      }
    }
  }
}

export function getEventConfig(db: Database.Database): EventConfig {
  const row = db.prepare("SELECT data FROM event_config WHERE id = 1").get() as
    { data: string } | undefined;
  if (!row) {
    const fallback = path.join(process.cwd(), "content", "event.json");
    return JSON.parse(fs.readFileSync(fallback, "utf-8")) as EventConfig;
  }
  return JSON.parse(row.data) as EventConfig;
}

export function saveEventConfig(db: Database.Database, config: EventConfig): EventConfig {
  db.prepare("INSERT OR REPLACE INTO event_config (id, data) VALUES (1, ?)").run(
    JSON.stringify(config)
  );
  return config;
}

export function getAllScheduleItems(db: Database.Database): ScheduleItem[] {
  return db
    .prepare(
      "SELECT time, title, description, category FROM schedule_items ORDER BY time_minutes ASC"
    )
    .all() as ScheduleItem[];
}

export function saveScheduleItems(db: Database.Database, items: ScheduleItem[]): ScheduleItem[] {
  const sorted = [...items].sort(
    (a, b) => parseScheduleMinutes(a.time) - parseScheduleMinutes(b.time)
  );
  db.transaction(() => {
    db.prepare("DELETE FROM schedule_items").run();
    const insert = db.prepare(`
      INSERT INTO schedule_items (time, time_minutes, title, description, category)
      VALUES (@time, @time_minutes, @title, @description, @category)
    `);
    for (const item of sorted)
      insert.run({ ...item, time_minutes: parseScheduleMinutes(item.time) });
  })();
  return sorted;
}

function getUniqueMemberCounts(db: Database.Database): Map<string, number> {
  const rows = db
    .prepare(
      `
      SELECT ts.team_id AS teamId, COUNT(DISTINCT LOWER(TRIM(ss.rower_name))) AS cnt
      FROM shift_seats ss
      JOIN team_shifts ts ON ts.id = ss.shift_id
      WHERE TRIM(ss.rower_name) != ''
      GROUP BY ts.team_id
    `
    )
    .all() as { teamId: string; cnt: number }[];
  return new Map(rows.map((r) => [r.teamId, r.cnt]));
}

export function getUniqueMemberCount(db: Database.Database, teamId: string): number {
  const row = db
    .prepare(
      `
      SELECT COUNT(DISTINCT LOWER(TRIM(ss.rower_name))) AS cnt
      FROM shift_seats ss
      JOIN team_shifts ts ON ts.id = ss.shift_id
      WHERE ts.team_id = ? AND TRIM(ss.rower_name) != ''
    `
    )
    .get(teamId) as { cnt: number };
  return row.cnt;
}

export function getAllTeams(db: Database.Database): TeamsData {
  const rows = db.prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[];
  const meta = Object.fromEntries(rows.map(({ key, value }) => [key, value]));
  const teams = db.prepare("SELECT * FROM teams ORDER BY registeredAt ASC").all() as Team[];
  const memberCounts = getUniqueMemberCounts(db);
  return {
    eventYear: meta.eventYear ?? "",
    eventDate: meta.eventDate ?? "",
    lastUpdated: meta.lastUpdated ?? new Date().toISOString(),
    teams: teams.map((team) => ({ ...team, members: memberCounts.get(team.id) ?? 0 })),
  };
}

export function getAllSponsors(db: Database.Database): { tiers: SponsorTier[] } {
  const tiers = db
    .prepare("SELECT id, name, color FROM sponsor_tiers ORDER BY sort_order ASC")
    .all() as { id: number; name: string; color: string }[];
  const getSponsors = db.prepare(
    "SELECT name, url, logo FROM sponsors WHERE tier_id = ? ORDER BY sort_order ASC"
  );
  return {
    tiers: tiers.map((tier) => ({
      name: tier.name,
      color: tier.color,
      sponsors: getSponsors.all(tier.id) as Sponsor[],
    })),
  };
}

export function getTeamByToken(db: Database.Database, token: string): Team | null {
  if (!token) return null;
  const row = db.prepare("SELECT * FROM teams WHERE manage_token = ?").get(token) as
    Team | undefined;
  if (!row) return null;
  return { ...row, members: getUniqueMemberCount(db, row.id) };
}

export function getTeamByPledgeToken(db: Database.Database, token: string): Team | null {
  if (!token) return null;
  const row = db.prepare("SELECT * FROM teams WHERE pledge_token = ?").get(token) as
    Team | undefined;
  if (!row) return null;
  return { ...row, members: getUniqueMemberCount(db, row.id) };
}

export function getPledgesForTeam(db: Database.Database, teamId: string): Pledge[] {
  return db
    .prepare("SELECT * FROM pledges WHERE team_id = ? ORDER BY created_at ASC")
    .all(teamId) as Pledge[];
}

export function getAllPledges(db: Database.Database): (Pledge & { teamName: string })[] {
  return db
    .prepare(
      `
      SELECT p.*, t.name AS teamName
      FROM pledges p
      JOIN teams t ON t.id = p.team_id
      ORDER BY t.name ASC, p.created_at ASC
    `
    )
    .all() as (Pledge & { teamName: string })[];
}

export function createPledges(
  db: Database.Database,
  teamId: string,
  entries: { name: string; email: string; type: PledgeType; amount: number }[]
): Pledge[] {
  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO pledges (id, team_id, name, email, type, amount, received, received_at, created_at)
    VALUES (@id, @team_id, @name, @email, @type, @amount, 0, NULL, @created_at)
  `);
  const created: Pledge[] = [];
  db.transaction(() => {
    for (const entry of entries) {
      const id = crypto.randomUUID();
      insert.run({ id, team_id: teamId, created_at: now, ...entry });
      created.push(db.prepare("SELECT * FROM pledges WHERE id = ?").get(id) as Pledge);
    }
  })();
  return created;
}

export function markPledgeReceived(
  db: Database.Database,
  pledgeId: string,
  received: boolean
): Pledge | null {
  const now = received ? new Date().toISOString() : null;
  const result = db
    .prepare("UPDATE pledges SET received = ?, received_at = ? WHERE id = ?")
    .run(received ? 1 : 0, now, pledgeId);
  if (result.changes === 0) return null;
  return db.prepare("SELECT * FROM pledges WHERE id = ?").get(pledgeId) as Pledge;
}

export function getShiftsForTeam(db: Database.Database, teamId: string): TeamShiftWithSeats[] {
  const shifts = db
    .prepare("SELECT * FROM team_shifts WHERE team_id = ? ORDER BY start_min ASC")
    .all(teamId) as TeamShift[];
  const getSeats = db.prepare("SELECT * FROM shift_seats WHERE shift_id = ? ORDER BY seat_pos ASC");
  return shifts.map((shift) => ({
    ...shift,
    seats: getSeats.all(shift.id) as ShiftSeat[],
  }));
}

export function upsertShift(
  db: Database.Database,
  shift: { id: string; team_id: string; start_min: number; end_min: number; boat_type: BoatType }
): TeamShift {
  const now = new Date().toISOString();
  db.prepare(
    `
    INSERT INTO team_shifts (id, team_id, start_min, end_min, boat_type, created_at)
    VALUES (@id, @team_id, @start_min, @end_min, @boat_type, @created_at)
    ON CONFLICT(id) DO UPDATE SET
      start_min = excluded.start_min,
      end_min   = excluded.end_min,
      boat_type = excluded.boat_type
  `
  ).run({ ...shift, created_at: now });
  return db.prepare("SELECT * FROM team_shifts WHERE id = ?").get(shift.id) as TeamShift;
}

export function deleteShift(db: Database.Database, shiftId: string, teamId: string): boolean {
  const result = db
    .prepare("DELETE FROM team_shifts WHERE id = ? AND team_id = ?")
    .run(shiftId, teamId);
  return result.changes > 0;
}

export function upsertSeats(
  db: Database.Database,
  shiftId: string,
  seats: { seat_pos: number; rower_name: string }[]
): void {
  db.transaction(() => {
    db.prepare("DELETE FROM shift_seats WHERE shift_id = ?").run(shiftId);
    const insert = db.prepare(
      "INSERT INTO shift_seats (shift_id, seat_pos, rower_name) VALUES (?, ?, ?)"
    );
    for (const s of seats) insert.run(shiftId, s.seat_pos, s.rower_name);
  })();
}

export function saveSponsors(
  db: Database.Database,
  tiers: SponsorTier[]
): { tiers: SponsorTier[] } {
  db.transaction(() => {
    db.prepare("DELETE FROM sponsors").run();
    db.prepare("DELETE FROM sponsor_tiers").run();
    const insertTier = db.prepare(
      "INSERT INTO sponsor_tiers (name, color, sort_order) VALUES (@name, @color, @sort_order)"
    );
    const insertSponsor = db.prepare(
      "INSERT INTO sponsors (tier_id, name, url, logo, sort_order) VALUES (@tier_id, @name, @url, @logo, @sort_order)"
    );
    for (let ti = 0; ti < tiers.length; ti++) {
      const { lastInsertRowid } = insertTier.run({
        name: tiers[ti].name,
        color: tiers[ti].color ?? "silver",
        sort_order: ti,
      });
      for (let si = 0; si < tiers[ti].sponsors.length; si++) {
        insertSponsor.run({ tier_id: lastInsertRowid, sort_order: si, ...tiers[ti].sponsors[si] });
      }
    }
  })();
  return { tiers };
}
