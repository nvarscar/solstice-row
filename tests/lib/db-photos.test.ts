import { describe, it, expect, beforeEach } from "vitest";
import Database from "better-sqlite3";
import {
  getPhotoSections,
  setPhotoSection,
  hasAnyEnabledSection,
  listEventPhotos,
  insertEventPhoto,
  updateEventPhotoDescription,
  deleteEventPhoto,
  listTeamPhotos,
  listTeamPhotosForTeam,
  insertTeamPhoto,
  deleteTeamPhoto,
  listBeforeAfterPairs,
  insertBeforeAfterPair,
  updateBeforeAfterShift,
  deleteBeforeAfterPair,
  formatShiftDuration,
} from "@/lib/db-photos";

function createTestDb(): Database.Database {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE photo_sections (
      section TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );
    CREATE TABLE event_photos (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE team_photos (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE before_after_pairs (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      before_id TEXT NOT NULL,
      after_id TEXT NOT NULL,
      shift_minutes INTEGER,
      before_taken_at TEXT,
      after_taken_at TEXT,
      created_at TEXT NOT NULL
    );
  `);
  db.prepare("INSERT INTO photo_sections (section, enabled) VALUES (?, 0)").run("event");
  db.prepare("INSERT INTO photo_sections (section, enabled) VALUES (?, 0)").run("teams");
  db.prepare("INSERT INTO photo_sections (section, enabled) VALUES (?, 0)").run("before_after");
  return db;
}

describe("formatShiftDuration", () => {
  it("returns an empty string for null/undefined/non-positive values", () => {
    expect(formatShiftDuration(null)).toBe("");
    expect(formatShiftDuration(undefined)).toBe("");
    expect(formatShiftDuration(0)).toBe("");
    expect(formatShiftDuration(-15)).toBe("");
  });

  it("formats minutes-only durations", () => {
    expect(formatShiftDuration(45)).toBe("45m");
  });

  it("formats hour-only durations", () => {
    expect(formatShiftDuration(120)).toBe("2h");
  });

  it("formats mixed hour and minute durations", () => {
    expect(formatShiftDuration(135)).toBe("2h 15m");
  });
});

describe("photo sections", () => {
  let db: Database.Database;
  beforeEach(() => {
    db = createTestDb();
  });

  it("starts with all sections disabled", () => {
    expect(getPhotoSections(db)).toEqual({ event: false, teams: false, before_after: false });
    expect(hasAnyEnabledSection(db)).toBe(false);
  });

  it("enables a section and reflects it in getPhotoSections/hasAnyEnabledSection", () => {
    setPhotoSection(db, "teams", true);
    expect(getPhotoSections(db)).toEqual({ event: false, teams: true, before_after: false });
    expect(hasAnyEnabledSection(db)).toBe(true);
  });

  it("disables a previously enabled section", () => {
    setPhotoSection(db, "teams", true);
    setPhotoSection(db, "teams", false);
    expect(getPhotoSections(db).teams).toBe(false);
  });
});

describe("event photos", () => {
  let db: Database.Database;
  beforeEach(() => {
    db = createTestDb();
  });

  it("inserts photos with increasing sort_order and lists them in order", () => {
    insertEventPhoto(db, "p1", "a.jpg", "first");
    insertEventPhoto(db, "p2", "b.jpg", "second");
    const photos = listEventPhotos(db);
    expect(photos.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(photos[0].sort_order).toBe(0);
    expect(photos[1].sort_order).toBe(1);
  });

  it("updates a photo's description", () => {
    insertEventPhoto(db, "p1", "a.jpg", "first");
    updateEventPhotoDescription(db, "p1", "updated");
    expect(listEventPhotos(db)[0].description).toBe("updated");
  });

  it("deletes a photo and returns the deleted row", () => {
    insertEventPhoto(db, "p1", "a.jpg", "first");
    const deleted = deleteEventPhoto(db, "p1");
    expect(deleted?.id).toBe("p1");
    expect(listEventPhotos(db)).toEqual([]);
  });

  it("returns undefined when deleting a non-existent photo", () => {
    expect(deleteEventPhoto(db, "missing")).toBeUndefined();
  });
});

describe("team photos", () => {
  let db: Database.Database;
  beforeEach(() => {
    db = createTestDb();
    db.prepare("INSERT INTO teams (id, name) VALUES (?, ?)").run("t1", "Team One");
    db.prepare("INSERT INTO teams (id, name) VALUES (?, ?)").run("t2", "Team Two");
  });

  it("scopes sort_order per team", () => {
    insertTeamPhoto(db, "p1", "t1", "a.jpg");
    insertTeamPhoto(db, "p2", "t1", "b.jpg");
    insertTeamPhoto(db, "p3", "t2", "c.jpg");
    expect(listTeamPhotosForTeam(db, "t1").map((p) => p.sort_order)).toEqual([0, 1]);
    expect(listTeamPhotosForTeam(db, "t2").map((p) => p.sort_order)).toEqual([0]);
  });

  it("lists all team photos across teams", () => {
    insertTeamPhoto(db, "p1", "t1", "a.jpg");
    insertTeamPhoto(db, "p2", "t2", "b.jpg");
    expect(
      listTeamPhotos(db)
        .map((p) => p.id)
        .sort()
    ).toEqual(["p1", "p2"]);
  });

  it("deletes a team photo and returns the deleted row", () => {
    insertTeamPhoto(db, "p1", "t1", "a.jpg");
    const deleted = deleteTeamPhoto(db, "p1");
    expect(deleted?.team_id).toBe("t1");
    expect(listTeamPhotosForTeam(db, "t1")).toEqual([]);
  });
});

describe("before/after pairs", () => {
  let db: Database.Database;
  beforeEach(() => {
    db = createTestDb();
    db.prepare("INSERT INTO teams (id, name) VALUES (?, ?)").run("t1", "Team One");
  });

  it("inserts a pair and joins the team name", () => {
    insertBeforeAfterPair(db, "pair1", "t1", "before.jpg", "after.jpg", 30, null, null);
    const pairs = listBeforeAfterPairs(db);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({
      id: "pair1",
      team_id: "t1",
      team_name: "Team One",
      before_id: "before.jpg",
      after_id: "after.jpg",
      shift_minutes: 30,
    });
  });

  it("updates the shift_minutes for a pair", () => {
    insertBeforeAfterPair(db, "pair1", "t1", "before.jpg", "after.jpg", null, null, null);
    updateBeforeAfterShift(db, "pair1", 60);
    expect(listBeforeAfterPairs(db)[0].shift_minutes).toBe(60);
  });

  it("deletes a pair and returns the deleted row", () => {
    insertBeforeAfterPair(db, "pair1", "t1", "before.jpg", "after.jpg", null, null, null);
    const deleted = deleteBeforeAfterPair(db, "pair1");
    expect(deleted?.id).toBe("pair1");
    expect(listBeforeAfterPairs(db)).toEqual([]);
  });
});
