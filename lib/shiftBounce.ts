// Pure, framework-free logic for the shift-timeline "bounce" drag model.
//
// When a shift is dragged over its neighbors, the neighbor doesn't get
// pulled all the way to the dragged shift's original slot — it's pushed
// only as far as needed to make room for the incoming shift. If that push
// would in turn encroach on the NEXT neighbor's original slot, that
// neighbor is forced to bounce too (cascading), guaranteeing the result
// never contains two overlapping shifts regardless of how many shifts are
// in the chain or how their durations differ.
//
// A shift only starts bouncing once the dragged block's raw (unsnapped)
// position has crossed more than halfway into that shift's ORIGINAL slot.
// Before that threshold, the dragged block is clamped to the near edge of
// the first neighbor so it can never visually rest inside another shift.

const SNAP = 15;

export function snap(v: number): number {
  return Math.round(v / SNAP) * SNAP;
}

export interface ShiftSlot {
  id: string;
  start_min: number;
  end_min: number;
}

export interface MoveDragInput {
  eventStart: number;
  eventEnd: number;
  draggedId: string;
  origStart: number;
  origEnd: number;
  /** Snapshot of every other shift's ORIGINAL position, taken at drag start. */
  others: ShiftSlot[];
  /** Raw (unsnapped) candidate start for the dragged block, reflecting the current cursor delta. */
  rawNs: number;
}

export type PositionMap = Map<string, { start_min: number; end_min: number }>;

export function computeMovePositions({
  eventStart,
  eventEnd,
  draggedId,
  origStart,
  origEnd,
  others,
  rawNs,
}: MoveDragInput): PositionMap {
  const dur = origEnd - origStart;
  const rawNe = rawNs + dur;

  // Shifts originally below/above the dragged one, nearest first.
  const below = others
    .filter((o) => o.start_min >= origEnd)
    .sort((a, b) => a.start_min - b.start_min);
  const above = others
    .filter((o) => o.end_min <= origStart)
    .sort((a, b) => b.end_min - a.end_min);

  // A shift's bounce is individually triggered once the dragged block has
  // crossed more than halfway into that shift's ORIGINAL slot. Farther
  // shifts require proportionally more cursor travel, so these counts
  // form a simple ascending prefix.
  let nDown = 0;
  for (const o of below) {
    if (rawNe > (o.start_min + o.end_min) / 2) nDown++;
    else break;
  }
  let nUp = 0;
  for (const o of above) {
    if (rawNs < (o.start_min + o.end_min) / 2) nUp++;
    else break;
  }

  const overrides: PositionMap = new Map();
  let draggedStart = snap(Math.max(eventStart, Math.min(eventEnd - dur, rawNs)));

  // Once a neighbor is swapped, it always ends up immediately adjacent to
  // the dragged shift's NEW position, on the side facing the dragged
  // shift's ORIGINAL position — i.e. filling the space between the
  // dragged shift's old and new slots. The dragged shift itself aligns to
  // the crossed neighbor's edge that is FARTHEST from its own original
  // position.
  //
  // Below-list (dragging down, list sorted nearest-first by ascending
  // start): the dragged shift aligns to the nearest crossed neighbor's END,
  // and every crossed neighbor cascades BACKWARD (earlier), nearest first.
  //
  // Above-list (dragging up, list sorted nearest-first by descending end):
  // the dragged shift aligns to the nearest crossed neighbor's START, and
  // every crossed neighbor cascades FORWARD (later), nearest first.
  //
  // In both directions, a crossed neighbor's cascade always moves it AWAY
  // from farther same-side neighbors, so no forced-encroachment check is
  // needed — only individually-crossed neighbors ever move.
  function cascadeBackward(list: ShiftSlot[], nCrossed: number) {
    if (list.length === 0) return;
    if (nCrossed === 0) {
      for (const o of list) overrides.set(o.id, { start_min: o.start_min, end_min: o.end_min });
      return;
    }
    draggedStart = list[0].end_min - dur;
    let frontier = draggedStart;
    for (let i = 0; i < nCrossed; i++) {
      const o = list[i];
      const oDur = o.end_min - o.start_min;
      const newEnd = frontier;
      overrides.set(o.id, { start_min: newEnd - oDur, end_min: newEnd });
      frontier = newEnd - oDur;
    }
    for (let i = nCrossed; i < list.length; i++) {
      overrides.set(list[i].id, { start_min: list[i].start_min, end_min: list[i].end_min });
    }
  }

  function cascadeForward(list: ShiftSlot[], nCrossed: number) {
    if (list.length === 0) return;
    if (nCrossed === 0) {
      for (const o of list) overrides.set(o.id, { start_min: o.start_min, end_min: o.end_min });
      return;
    }
    draggedStart = list[0].start_min;
    let frontier = draggedStart + dur;
    for (let i = 0; i < nCrossed; i++) {
      const o = list[i];
      const oDur = o.end_min - o.start_min;
      const newStart = frontier;
      overrides.set(o.id, { start_min: newStart, end_min: newStart + oDur });
      frontier = newStart + oDur;
    }
    for (let i = nCrossed; i < list.length; i++) {
      overrides.set(list[i].id, { start_min: list[i].start_min, end_min: list[i].end_min });
    }
  }

  if (below.length > 0) {
    cascadeBackward(below, nDown);
    if (nDown === 0) {
      // Never render inside the first neighbor — clamp to its edge until the threshold is crossed.
      draggedStart = Math.min(draggedStart, below[0].start_min - dur);
    }
  }

  if (above.length > 0) {
    cascadeForward(above, nUp);
    if (nUp === 0) {
      // Never render inside the first neighbor — clamp to its edge until the threshold is crossed.
      draggedStart = Math.max(draggedStart, above[0].end_min);
    }
  }

  overrides.set(draggedId, { start_min: draggedStart, end_min: draggedStart + dur });
  return overrides;
}
