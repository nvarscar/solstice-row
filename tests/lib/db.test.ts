import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import type Database from "better-sqlite3";
import type * as DbModule from "@/lib/db";

let tmpDir: string;
let originalDataDir: string | undefined;
let db: Database.Database;
let dbLib: typeof DbModule;

beforeEach(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "solstice-db-test-"));
  originalDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  vi.resetModules();
  dbLib = await import("@/lib/db");
  db = dbLib.getDb();
});

afterEach(() => {
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

function insertTeam(overrides: Partial<DbModule.Team> = {}): DbModule.Team {
  const team: DbModule.Team = {
    id: overrides.id ?? "team-1",
    name: overrides.name ?? "Test Team",
    captain: overrides.captain ?? "Cap",
    captainEmail: overrides.captainEmail ?? "cap@example.com",
    captainPhone: overrides.captainPhone ?? "555-0000",
    club: overrides.club ?? "Club",
    members: overrides.members ?? 4,
    boatM: overrides.boatM ?? 0,
    ergM: overrides.ergM ?? 0,
    pledgePerKm: overrides.pledgePerKm ?? 0,
    notes: overrides.notes ?? "",
    status: overrides.status ?? "pending",
    registeredAt: overrides.registeredAt ?? new Date().toISOString(),
    manage_token: overrides.manage_token ?? "token-1",
    pledge_token: overrides.pledge_token ?? "pledge-token-1",
  };
  db.prepare(
    `INSERT INTO teams
      (id, name, captain, captainEmail, captainPhone, club, members, boatM, ergM, pledgePerKm, notes, status, registeredAt, manage_token, pledge_token)
     VALUES (@id, @name, @captain, @captainEmail, @captainPhone, @club, @members, @boatM, @ergM, @pledgePerKm, @notes, @status, @registeredAt, @manage_token, @pledge_token)`
  ).run(team);
  return team;
}

describe("getAllTeams", () => {
  it("returns an empty team list and default meta on a fresh database", () => {
    const data = dbLib.getAllTeams(db);
    expect(data.teams).toEqual([]);
    expect(data.eventYear).toBe(new Date().getFullYear().toString());
  });

  it("returns inserted teams ordered by registeredAt", () => {
    insertTeam({ id: "a", registeredAt: "2024-01-02T00:00:00.000Z" });
    insertTeam({ id: "b", registeredAt: "2024-01-01T00:00:00.000Z" });
    const data = dbLib.getAllTeams(db);
    expect(data.teams.map((t) => t.id)).toEqual(["b", "a"]);
  });
});

describe("getTeamByToken", () => {
  it("returns null for an empty token", () => {
    expect(dbLib.getTeamByToken(db, "")).toBeNull();
  });

  it("returns null when no team matches the token", () => {
    expect(dbLib.getTeamByToken(db, "no-such-token")).toBeNull();
  });

  it("returns the team matching manage_token", () => {
    insertTeam({ id: "team-x", manage_token: "abc123" });
    expect(dbLib.getTeamByToken(db, "abc123")?.id).toBe("team-x");
  });
});

describe("schedule items", () => {
  it("saves items sorted by parsed time and returns them via getAllScheduleItems", () => {
    dbLib.saveScheduleItems(db, [
      { time: "2:00 PM", title: "Afternoon", description: "", category: "row" },
      { time: "9:00 AM", title: "Morning", description: "", category: "row" },
      { time: "12:00 PM", title: "Noon", description: "", category: "row" },
    ]);
    const items = dbLib.getAllScheduleItems(db);
    expect(items.map((i) => i.title)).toEqual(["Morning", "Noon", "Afternoon"]);
  });

  it("replaces existing schedule items on save", () => {
    dbLib.saveScheduleItems(db, [
      { time: "9:00 AM", title: "Morning", description: "", category: "row" },
    ]);
    dbLib.saveScheduleItems(db, [
      { time: "10:00 AM", title: "Only This", description: "", category: "row" },
    ]);
    const items = dbLib.getAllScheduleItems(db);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Only This");
  });
});

describe("event config", () => {
  it("saves and retrieves an event config as JSON", () => {
    const config = {
      siteUrl: "https://example.com",
      name: "Solstice Row",
      tagline: "Row on",
      edition: "2026",
      date: "2026-06-20",
      sunriseTime: "05:00",
      sunsetTime: "21:00",
      location: "Lake",
      venue: "Boathouse",
      address: "123 Water St",
      description: "desc",
      heroSubtitle: "sub",
      cause: "charity",
      donationUrl: "https://donate.example.com",
      registrationOpen: true,
      registrationDeadline: "2026-06-01",
      contactEmail: "info@example.com",
      contactPhone: "555-1111",
      prizes: ["Trophy"],
      amenities: ["Snacks"],
      format: "relay",
    };
    dbLib.saveEventConfig(db, config);
    expect(dbLib.getEventConfig(db)).toEqual(config);
  });
});

describe("sponsors", () => {
  it("saves sponsor tiers and sponsors, and returns them via getAllSponsors", () => {
    dbLib.saveSponsors(db, [
      {
        name: "Gold",
        color: "gold",
        sponsors: [{ name: "Acme", url: "https://acme.example.com", logo: "acme.png" }],
      },
      { name: "Silver", color: "silver", sponsors: [] },
    ]);
    const result = dbLib.getAllSponsors(db);
    expect(result.tiers).toHaveLength(2);
    expect(result.tiers[0]).toMatchObject({ name: "Gold", color: "gold" });
    expect(result.tiers[0].sponsors).toEqual([
      { name: "Acme", url: "https://acme.example.com", logo: "acme.png" },
    ]);
    expect(result.tiers[1].sponsors).toEqual([]);
  });

  it("replaces prior sponsor data on subsequent saves", () => {
    dbLib.saveSponsors(db, [{ name: "Gold", color: "gold", sponsors: [] }]);
    dbLib.saveSponsors(db, [{ name: "Bronze", color: "bronze", sponsors: [] }]);
    const result = dbLib.getAllSponsors(db);
    expect(result.tiers.map((t) => t.name)).toEqual(["Bronze"]);
  });
});

describe("shifts and seats", () => {
  beforeEach(() => {
    insertTeam({ id: "team-1" });
  });

  it("creates a shift via upsertShift and lists it via getShiftsForTeam", () => {
    dbLib.upsertShift(db, {
      id: "shift-1",
      team_id: "team-1",
      start_min: 480,
      end_min: 540,
      boat_type: "8+",
    });
    const shifts = dbLib.getShiftsForTeam(db, "team-1");
    expect(shifts).toHaveLength(1);
    expect(shifts[0]).toMatchObject({
      id: "shift-1",
      start_min: 480,
      end_min: 540,
      boat_type: "8+",
    });
    expect(shifts[0].seats).toEqual([]);
  });

  it("updates an existing shift in place on conflict", () => {
    dbLib.upsertShift(db, {
      id: "shift-1",
      team_id: "team-1",
      start_min: 480,
      end_min: 540,
      boat_type: "8+",
    });
    dbLib.upsertShift(db, {
      id: "shift-1",
      team_id: "team-1",
      start_min: 600,
      end_min: 660,
      boat_type: "4+",
    });
    const shifts = dbLib.getShiftsForTeam(db, "team-1");
    expect(shifts).toHaveLength(1);
    expect(shifts[0]).toMatchObject({ start_min: 600, end_min: 660, boat_type: "4+" });
  });

  it("deletes a shift scoped to its team and reports success", () => {
    dbLib.upsertShift(db, {
      id: "shift-1",
      team_id: "team-1",
      start_min: 480,
      end_min: 540,
      boat_type: "8+",
    });
    expect(dbLib.deleteShift(db, "shift-1", "team-1")).toBe(true);
    expect(dbLib.getShiftsForTeam(db, "team-1")).toEqual([]);
  });

  it("does not delete a shift when the team_id does not match", () => {
    dbLib.upsertShift(db, {
      id: "shift-1",
      team_id: "team-1",
      start_min: 480,
      end_min: 540,
      boat_type: "8+",
    });
    expect(dbLib.deleteShift(db, "shift-1", "other-team")).toBe(false);
    expect(dbLib.getShiftsForTeam(db, "team-1")).toHaveLength(1);
  });

  it("upserts seats for a shift and replaces them on subsequent calls", () => {
    dbLib.upsertShift(db, {
      id: "shift-1",
      team_id: "team-1",
      start_min: 480,
      end_min: 540,
      boat_type: "8+",
    });
    dbLib.upsertSeats(db, "shift-1", [
      { seat_pos: 1, rower_name: "Alice" },
      { seat_pos: 2, rower_name: "Bob" },
    ]);
    let shifts = dbLib.getShiftsForTeam(db, "team-1");
    expect(shifts[0].seats.map((s) => s.rower_name)).toEqual(["Alice", "Bob"]);

    dbLib.upsertSeats(db, "shift-1", [{ seat_pos: 1, rower_name: "Carol" }]);
    shifts = dbLib.getShiftsForTeam(db, "team-1");
    expect(shifts[0].seats.map((s) => s.rower_name)).toEqual(["Carol"]);
  });

  it("cascades seat deletion when the parent shift is removed (FK ON DELETE CASCADE)", () => {
    dbLib.upsertShift(db, {
      id: "shift-1",
      team_id: "team-1",
      start_min: 480,
      end_min: 540,
      boat_type: "8+",
    });
    dbLib.upsertSeats(db, "shift-1", [{ seat_pos: 1, rower_name: "Alice" }]);
    dbLib.deleteShift(db, "shift-1", "team-1");
    const remainingSeats = db
      .prepare("SELECT * FROM shift_seats WHERE shift_id = ?")
      .all("shift-1");
    expect(remainingSeats).toEqual([]);
  });
});

describe("getTeamByPledgeToken", () => {
  it("returns null for an empty token", () => {
    expect(dbLib.getTeamByPledgeToken(db, "")).toBeNull();
  });

  it("returns null when no team matches the token", () => {
    expect(dbLib.getTeamByPledgeToken(db, "no-such-token")).toBeNull();
  });

  it("returns the team matching pledge_token", () => {
    insertTeam({ id: "team-x", pledge_token: "pledge-abc" });
    expect(dbLib.getTeamByPledgeToken(db, "pledge-abc")?.id).toBe("team-x");
  });
});

describe("pledges", () => {
  beforeEach(() => {
    insertTeam({ id: "team-1", name: "Team One" });
  });

  it("creates pledges in bulk and lists them for a team", () => {
    const created = dbLib.createPledges(db, "team-1", [
      { name: "Alice", email: "alice@example.com", type: "flat", amount: 50 },
      { name: "Bob", email: "bob@example.com", type: "per_km", amount: 2.5 },
    ]);
    expect(created).toHaveLength(2);
    expect(created[0]).toMatchObject({ name: "Alice", type: "flat", amount: 50, received: 0 });

    const pledges = dbLib.getPledgesForTeam(db, "team-1");
    expect(pledges.map((p) => p.name)).toEqual(["Alice", "Bob"]);
  });

  it("scopes getPledgesForTeam to the given team", () => {
    insertTeam({ id: "team-2", name: "Team Two" });
    dbLib.createPledges(db, "team-1", [
      { name: "Alice", email: "alice@example.com", type: "flat", amount: 50 },
    ]);
    dbLib.createPledges(db, "team-2", [
      { name: "Carol", email: "carol@example.com", type: "flat", amount: 30 },
    ]);
    expect(dbLib.getPledgesForTeam(db, "team-1").map((p) => p.name)).toEqual(["Alice"]);
    expect(dbLib.getPledgesForTeam(db, "team-2").map((p) => p.name)).toEqual(["Carol"]);
  });

  it("marks a pledge as received and sets received_at", () => {
    const [pledge] = dbLib.createPledges(db, "team-1", [
      { name: "Alice", email: "alice@example.com", type: "flat", amount: 50 },
    ]);
    const updated = dbLib.markPledgeReceived(db, pledge.id, true);
    expect(updated?.received).toBe(1);
    expect(updated?.received_at).not.toBeNull();
  });

  it("un-marks a pledge as received and clears received_at", () => {
    const [pledge] = dbLib.createPledges(db, "team-1", [
      { name: "Alice", email: "alice@example.com", type: "flat", amount: 50 },
    ]);
    dbLib.markPledgeReceived(db, pledge.id, true);
    const updated = dbLib.markPledgeReceived(db, pledge.id, false);
    expect(updated?.received).toBe(0);
    expect(updated?.received_at).toBeNull();
  });

  it("returns null when marking a non-existent pledge as received", () => {
    expect(dbLib.markPledgeReceived(db, "no-such-id", true)).toBeNull();
  });

  it("returns all pledges across teams joined with team name via getAllPledges", () => {
    insertTeam({ id: "team-2", name: "Team Two" });
    dbLib.createPledges(db, "team-1", [
      { name: "Alice", email: "alice@example.com", type: "flat", amount: 50 },
    ]);
    dbLib.createPledges(db, "team-2", [
      { name: "Carol", email: "carol@example.com", type: "per_km", amount: 1.5 },
    ]);
    const all = dbLib.getAllPledges(db);
    expect(all).toHaveLength(2);
    expect(all.find((p) => p.name === "Alice")?.teamName).toBe("Team One");
    expect(all.find((p) => p.name === "Carol")?.teamName).toBe("Team Two");
  });

  it("cascades pledge deletion when the parent team is removed", () => {
    dbLib.createPledges(db, "team-1", [
      { name: "Alice", email: "alice@example.com", type: "flat", amount: 50 },
    ]);
    db.prepare("DELETE FROM teams WHERE id = ?").run("team-1");
    expect(dbLib.getPledgesForTeam(db, "team-1")).toEqual([]);
  });
});
