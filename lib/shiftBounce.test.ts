import { describe, it, expect } from "vitest";
import { computeMovePositions, type ShiftSlot } from "./shiftBounce";

const EVENT_START = 0;
const EVENT_END = 24 * 60;

function slot(id: string, start: number, end: number): ShiftSlot {
  return { id, start_min: start, end_min: end };
}

function pos(overrides: ReturnType<typeof computeMovePositions>, id: string) {
  const p = overrides.get(id);
  if (!p) throw new Error(`no override for ${id}`);
  return p;
}

/** Assert a list of (possibly overridden) slots contains no overlaps. */
function assertNoOverlaps(slots: { id: string; start_min: number; end_min: number }[]) {
  const sorted = [...slots].sort((a, b) => a.start_min - b.start_min);
  for (let i = 1; i < sorted.length; i++) {
    expect(sorted[i].start_min).toBeGreaterThanOrEqual(sorted[i - 1].end_min);
  }
}

describe("computeMovePositions", () => {
  it("does not move anything when dragged shift has not crossed the halfway threshold of its nearest neighbor below", () => {
    // dragged [0,60], neighbor below at [120,180]. Move down slightly (not crossing halfway at 150).
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: 60,
      others: [slot("B", 120, 180)],
      rawNs: 70, // rawNe = 130, halfway of B is 150 -> not crossed
    });
    expect(pos(overrides, "B")).toEqual({ start_min: 120, end_min: 180 });
    // dragged clamped to not enter B's slot
    expect(pos(overrides, "A").end_min).toBeLessThanOrEqual(120);
  });

  it("swaps places once the halfway threshold of the neighbor below is crossed", () => {
    // dragged [0,60] (dur 60), neighbor below B [120,180] (dur 60). Halfway of B = 150.
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: 60,
      others: [slot("B", 120, 180)],
      rawNs: 100, // rawNe = 160 > 150 -> crossed
    });
    expect(pos(overrides, "A")).toEqual({ start_min: 120, end_min: 180 });
    // B is pushed backward, landing right before A's new position (not pushed further down).
    expect(pos(overrides, "B")).toEqual({ start_min: 60, end_min: 120 });
  });

  it("never renders the dragged shift inside another shift's original bounds pre-threshold", () => {
    const dur = 60;
    for (let rawNs = 0; rawNs <= 170; rawNs += 10) {
      const overrides = computeMovePositions({
        eventStart: EVENT_START,
        eventEnd: EVENT_END,
        draggedId: "A",
        origStart: 0,
        origEnd: dur,
        others: [slot("B", 120, 180)],
        rawNs,
      });
      const a = pos(overrides, "A");
      const b = pos(overrides, "B");
      // A must never overlap B's rendered position at any drag frame.
      expect(a.start_min >= b.end_min || a.end_min <= b.start_min).toBe(true);
    }
  });

  it("pushes a same-duration displaced shift by only its own duration, not to the dragged shift's original slot", () => {
    // dragged (2h) at 3pm=[900,1020], displaced (2h) at noon=[720,840].
    // Moving dragged up and over the displaced shift.
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 900,
      origEnd: 1020,
      others: [slot("B", 720, 840)],
      rawNs: 700, // well past halfway of B (780)
    });
    expect(pos(overrides, "A")).toEqual({ start_min: 720, end_min: 840 });
    // B should land at 840 (2pm), i.e. pushed by dragged's own 120min duration from ITS OWN original start.
    expect(pos(overrides, "B")).toEqual({ start_min: 840, end_min: 960 });
  });

  it("dragging a 1h shift over a 2h shift does not land the dragged shift inside the 2h shift's bounds", () => {
    // dragged (1h) originally at [0,60]. Displaced (2h) at [120,240]. Halfway of B = 180.
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: 60,
      others: [slot("B", 120, 240)],
      rawNs: 130, // rawNe = 190 > 180 -> crossed
    });
    expect(pos(overrides, "A")).toEqual({ start_min: 180, end_min: 240 });
    expect(pos(overrides, "B")).toEqual({ start_min: 60, end_min: 180 });
    assertNoOverlaps([pos(overrides, "A") as ShiftSlot & { id: string }, { id: "B", ...pos(overrides, "B") }].map((s, i) => ({ id: i === 0 ? "A" : "B", ...s })));
  });

  it("pushes a displaced 'below' neighbor backward (earlier), not further down (regression)", () => {
    // Mirrors the already-fixed 'above' case: dragging down over a neighbor should
    // swap it to sit immediately BEFORE the dragged shift's new position (toward
    // where the dragged shift came from), not push it even further down.
    // A (dragged, dur 60) [0,60] dragged down over B (dur 120) [120,240].
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: 60,
      others: [slot("B", 120, 240)],
      rawNs: 130, // rawNe = 190 > halfway of B (180) -> crossed
    });

    const a = pos(overrides, "A");
    const b = pos(overrides, "B");

    assertNoOverlaps([
      { id: "A", ...a },
      { id: "B", ...b },
    ]);

    // A takes over B's original slot, aligned to B's far edge (end) from A's original position.
    expect(a).toEqual({ start_min: 180, end_min: 240 });
    // B is pushed backward by exactly A's duration, landing right before A's new position —
    // NOT pushed further down past its own original end (the old, buggy behavior was {180,300}).
    expect(b).toEqual({ start_min: 60, end_min: 180 });
  });

  it("does not disturb a contiguous farther shift when pushing the nearer neighbor backward (regression)", () => {
    // A(dragged, dur 60) originally directly before B.
    // B [60,180] (dur 120), C [180,300] (dur 120) — contiguous chain below the dragged shift.
    // Only B is individually crossed. Since B is pushed BACKWARD (away from C), C never
    // needs to move — unlike the old, buggy forward-push model where B would have
    // collided with C's original slot.
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: 60,
      others: [slot("B", 60, 180), slot("C", 180, 300)],
      rawNs: 70, // rawNe = 130. Halfway of B = 120 -> crossed. Halfway of C = 240 -> not crossed.
    });

    const a = pos(overrides, "A");
    const b = pos(overrides, "B");
    const c = pos(overrides, "C");

    assertNoOverlaps([
      { id: "A", ...a },
      { id: "B", ...b },
      { id: "C", ...c },
    ]);

    expect(a).toEqual({ start_min: 120, end_min: 180 });
    // B is pushed backward, landing right before A's new position.
    expect(b).toEqual({ start_min: 0, end_min: 120 });
    // C is untouched — B moved away from it, not toward it.
    expect(c).toEqual({ start_min: 180, end_min: 300 });
  });

  it("does not disturb a distant shift that the cascade never reaches", () => {
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: 60,
      others: [slot("B", 60, 120), slot("C", 500, 560)],
      rawNs: 70, // crosses B's halfway (90), nowhere near C
    });
    expect(pos(overrides, "C")).toEqual({ start_min: 500, end_min: 560 });
  });

  it("cascades displaced 'above' neighbors forward (later), mirroring the below-case semantics (regression)", () => {
    // dragged (dur 60) originally after X. Chain above: X [240,300] dur 60, Y [120,240] dur 120, Z [0,120] dur 120.
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "D",
      origStart: 300,
      origEnd: 360,
      others: [slot("X", 240, 300), slot("Y", 120, 240), slot("Z", 0, 120)],
      rawNs: 260, // crosses X's halfway (270): 260 < 270. Y's halfway is 180 -> 260 not < 180, not crossed individually.
    });

    const d = pos(overrides, "D");
    const x = pos(overrides, "X");
    const y = pos(overrides, "Y");
    const z = pos(overrides, "Z");

    assertNoOverlaps([
      { id: "D", ...d },
      { id: "X", ...x },
      { id: "Y", ...y },
      { id: "Z", ...z },
    ]);

    // Dragged takes over the nearest crossed neighbor's (X's) original slot.
    expect(d).toEqual({ start_min: 240, end_min: 300 });
    // X is pushed forward by exactly the dragged shift's duration, landing right after it.
    expect(x).toEqual({ start_min: 300, end_min: 360 });
    // Y and Z were never individually crossed and are far enough away not to be encroached on.
    expect(y).toEqual({ start_min: 120, end_min: 240 });
    expect(z).toEqual({ start_min: 0, end_min: 120 });
  });

  it("clamps dragged shift to event boundaries when no neighbors are present", () => {
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 600,
      origEnd: 660,
      others: [],
      rawNs: -100,
    });
    expect(pos(overrides, "A").start_min).toBe(EVENT_START);
  });

  it("clamps dragged shift so it cannot be pushed past the event end", () => {
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 600,
      origEnd: 660,
      others: [],
      rawNs: EVENT_END + 500,
    });
    expect(pos(overrides, "A").end_min).toBe(EVENT_END);
  });

  it("handles a long chain of many same-duration shifts, cascading only as far as needed", () => {
    const dur = 30;
    const others: ShiftSlot[] = [];
    // Five 30-min shifts back-to-back below the dragged shift: [30,60],[60,90],...,[150,180]
    for (let i = 0; i < 5; i++) {
      others.push(slot(`S${i}`, 30 + i * dur, 60 + i * dur));
    }
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: dur,
      others,
      // Cross only S0's halfway (45): rawNe must exceed 45.
      rawNs: 20, // rawNe = 50
    });

    const all = others.map((o) => ({ id: o.id, ...pos(overrides, o.id) }));
    all.push({ id: "A", ...pos(overrides, "A") });
    assertNoOverlaps(all);

    // Only S0 needed to move (into A's old + dur slot); the rest have room already since chain is contiguous
    // and pushing S0 by dur necessarily also requires cascading S1..S4 since they were contiguous originally.
    expect(pos(overrides, "A")).toEqual({ start_min: 30, end_min: 60 });
  });

  it("handles differing durations in a cascading chain without producing overlaps", () => {
    // dragged dur 90. Neighbors below: B dur 30 [200,230], C dur 45 [230,275], D dur 15 [275,290]
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 0,
      origEnd: 90,
      others: [slot("B", 200, 230), slot("C", 230, 275), slot("D", 275, 290)],
      rawNs: 190, // rawNe = 280, well past halfway of B(215), C(252.5), and D(282.5)? 280<282.5 not quite past D
    });

    const all = [
      { id: "A", ...pos(overrides, "A") },
      { id: "B", ...pos(overrides, "B") },
      { id: "C", ...pos(overrides, "C") },
      { id: "D", ...pos(overrides, "D") },
    ];
    assertNoOverlaps(all);
  });

  it("does not trigger both up and down cascades simultaneously for a simple single-neighbor drag", () => {
    const overrides = computeMovePositions({
      eventStart: EVENT_START,
      eventEnd: EVENT_END,
      draggedId: "A",
      origStart: 120,
      origEnd: 180,
      others: [slot("B", 0, 60), slot("C", 240, 300)],
      rawNs: 250, // move down, crossing C's halfway (270)? rawNe=310>270 -> crossed C, B untouched
    });
    expect(pos(overrides, "B")).toEqual({ start_min: 0, end_min: 60 });
    expect(pos(overrides, "A")).toEqual({ start_min: 240, end_min: 300 });
    // C is pushed backward, landing right before A's new position.
    expect(pos(overrides, "C")).toEqual({ start_min: 180, end_min: 240 });
  });
});
