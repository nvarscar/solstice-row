"use client";

import { useRef, useCallback, useId, useEffect, useState } from "react";
import {
  Plus,
  LayoutGrid,
  Trash2,
  X,
  ChevronUp,
  ChevronDown,
  ChevronsUp,
  ChevronsDown,
} from "lucide-react";
import type { TeamShiftWithSeats } from "@/lib/db";
import { computeMovePositions } from "@/lib/shiftBounce";

const SNAP = 15;
const PX_PER_MIN = 2.4;
const TIMELINE_W = 320;
const LABEL_W = 60;
const BLOCK_W = TIMELINE_W - LABEL_W - 16;
const HANDLE_H = 10;
// Extra invisible hit-area (px) added inward from the visible edge handle so
// touches that land near — but not exactly on — the border still resize. Kept
// inside the shift's own boundary so it never eats into the gap next to it
// (which needs to stay clickable for creating an adjacent shift).
const RESIZE_SLOP = 10;
// Insert-above/below pill button sizing and the minimum gap kept between it
// and the shift's own border, so it never touches the shift shape.
const ANCHOR_H = 28;
const ANCHOR_MARGIN = 6;

function fmtTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h${m}m`;
}

function snap(v: number): number {
  return Math.round(v / SNAP) * SNAP;
}

// Like snap(), but also considers other shift boundaries as attraction points.
// Whichever candidate (grid mark or extra point) is nearest wins.
function smartSnap(v: number, extraPoints: number[]): number {
  let best = snap(v);
  let bestDist = Math.abs(v - best);
  for (const pt of extraPoints) {
    const d = Math.abs(v - pt);
    if (d < bestDist) {
      best = pt;
      bestDist = d;
    }
  }
  return best;
}

export const SHIFT_STROKE_COLORS = [
  "#60a5fa", // blue-400
  "#c084fc", // purple-400
  "#2dd4bf", // teal-400
  "#fb923c", // orange-400
  "#f472b6", // pink-400
  "#818cf8", // indigo-400
];

const SHIFT_COLORS = [
  "bg-blue-500/30 border-blue-400/50 text-blue-200",
  "bg-purple-500/30 border-purple-400/50 text-purple-200",
  "bg-teal-500/30 border-teal-400/50 text-teal-200",
  "bg-orange-500/30 border-orange-400/50 text-orange-200",
  "bg-pink-500/30 border-pink-400/50 text-pink-200",
  "bg-indigo-500/30 border-indigo-400/50 text-indigo-200",
];

interface ShiftTimelineProps {
  eventStart: number;
  eventEnd: number;
  shifts: TeamShiftWithSeats[];
  onShiftsChange: (shifts: TeamShiftWithSeats[]) => void;
  onShiftClick: (shift: TeamShiftWithSeats) => void;
  token: string;
}

export default function ShiftTimeline({
  eventStart,
  eventEnd,
  shifts,
  onShiftsChange,
  onShiftClick,
  token,
}: ShiftTimelineProps) {
  const totalMin = eventEnd - eventStart;
  const totalPx = totalMin * PX_PER_MIN;
  const idPrefix = useId();

  const containerRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{
    type: "move" | "top" | "bottom";
    shiftId: string;
    startY: number;
    origStart: number;
    origEnd: number;
    hasMoved: boolean;
    // Snapshot of every other shift's original position, taken at drag start.
    // Used to compute the bounce cascade independent of positions already
    // displaced earlier in the same drag gesture.
    origOthers: { id: string; start_min: number; end_min: number }[];
  } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Keep refs so drag callbacks always see fresh state without stale closures
  const shiftsRef = useRef(shifts);
  useEffect(() => {
    shiftsRef.current = shifts;
  }, [shifts]);
  const onShiftsChangeRef = useRef(onShiftsChange);
  useEffect(() => {
    onShiftsChangeRef.current = onShiftsChange;
  }, [onShiftsChange]);
  const onShiftClickRef = useRef(onShiftClick);
  useEffect(() => {
    onShiftClickRef.current = onShiftClick;
  }, [onShiftClick]);

  // Track shifts created optimistically that need a POST (not PUT) on mouseup
  const pendingCreateRef = useRef(new Set<string>());

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [noRoomMsg, setNoRoomMsg] = useState(false);

  async function doDelete(shift: TeamShiftWithSeats) {
    await fetch(`/api/team/${token}/shifts/${shift.id}`, { method: "DELETE" });
    onShiftsChangeRef.current(shiftsRef.current.filter((s) => s.id !== shift.id));
    setConfirmDeleteId(null);
  }

  function requestDelete(e: React.MouseEvent, shift: TeamShiftWithSeats) {
    e.stopPropagation();
    if (shift.seats.some((s) => s.rower_name.trim())) {
      setConfirmDeleteId(shift.id);
    } else {
      doDelete(shift);
    }
  }

  function minToPx(m: number) {
    return (m - eventStart) * PX_PER_MIN;
  }

  const onPointerMove = useCallback(
    (e: PointerEvent) => {
      const ds = dragState.current;
      if (!ds) return;
      const rawDeltaMin = (e.clientY - ds.startY) / PX_PER_MIN;

      if (ds.type === "move") {
        const rawNs = ds.origStart + rawDeltaMin;

        const overrides = computeMovePositions({
          eventStart,
          eventEnd,
          draggedId: ds.shiftId,
          origStart: ds.origStart,
          origEnd: ds.origEnd,
          others: ds.origOthers,
          rawNs,
        });

        const draggedPos = overrides.get(ds.shiftId)!;
        if (draggedPos.start_min !== ds.origStart && dragState.current)
          dragState.current.hasMoved = true;

        onShiftsChange(
          shiftsRef.current.map((s) => {
            const ov = overrides.get(s.id);
            return ov ? { ...s, start_min: ov.start_min, end_min: ov.end_min } : s;
          })
        );
        return;
      }

      // Resize (top/bottom edge) — single-shift, unchanged behavior
      const others = shiftsRef.current.filter((s) => s.id !== ds.shiftId);
      onShiftsChange(
        shiftsRef.current.map((s) => {
          if (s.id !== ds.shiftId) return s;
          let ns = ds.origStart;
          let ne = ds.origEnd;

          if (ds.type === "top") {
            ns = Math.max(
              eventStart,
              Math.min(
                ne - SNAP,
                smartSnap(
                  ds.origStart + rawDeltaMin,
                  others.map((o) => o.end_min)
                )
              )
            );
            // Clamp past any shift whose end lands inside the newly resized block
            const above = others.filter((o) => o.end_min > ns && o.end_min < ne);
            if (above.length > 0)
              ns = Math.min(ne - SNAP, Math.max(...above.map((o) => o.end_min)));
          } else {
            // bottom — allow 0 duration during drag; delete on mouseup if still 0
            ne = Math.min(
              eventEnd,
              Math.max(
                ns,
                smartSnap(
                  ds.origEnd + rawDeltaMin,
                  others.map((o) => o.start_min)
                )
              )
            );
            // Clamp back before any shift whose start lands inside the newly resized block
            const below = others.filter((o) => o.start_min > ns && o.start_min < ne);
            if (below.length > 0) ne = Math.min(...below.map((o) => o.start_min));
          }

          return { ...s, start_min: ns, end_min: ne };
        })
      );
    },
    [onShiftsChange, eventStart, eventEnd]
  );

  const onPointerUpRef = useRef<() => void>(() => {});
  const stablePointerUp = useCallback(() => {
    onPointerUpRef.current();
  }, []);

  const onPointerUp = useCallback(async () => {
    const ds = dragState.current;
    dragState.current = null;
    setDraggingId(null);
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", stablePointerUp);
    document.removeEventListener("pointercancel", stablePointerUp);
    if (!ds) return;
    const s = shiftsRef.current.find((sh) => sh.id === ds.shiftId);
    if (!s) return;
    // Move with no snap movement = click — open editor, no PUT
    if (ds.type === "move" && !ds.hasMoved && !pendingCreateRef.current.has(s.id)) {
      onShiftClickRef.current(s);
      return;
    }
    if (pendingCreateRef.current.has(s.id)) {
      pendingCreateRef.current.delete(s.id);
      if (s.end_min <= s.start_min) {
        // Dragged to 0 duration — discard without saving
        onShiftsChangeRef.current(shiftsRef.current.filter((sh) => sh.id !== s.id));
        return;
      }
      await fetch(`/api/team/${token}/shifts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: s.id,
          start_min: s.start_min,
          end_min: s.end_min,
          boat_type: s.boat_type,
        }),
      });
    } else {
      await fetch(`/api/team/${token}/shifts/${s.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start_min: s.start_min,
          end_min: s.end_min,
          boat_type: s.boat_type,
        }),
      });
    }

    // Persist any shifts that were bounced to a new position during a move drag
    if (ds.type === "move") {
      for (const o of ds.origOthers) {
        const current = shiftsRef.current.find((sh) => sh.id === o.id);
        if (current && (current.start_min !== o.start_min || current.end_min !== o.end_min)) {
          await fetch(`/api/team/${token}/shifts/${current.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              start_min: current.start_min,
              end_min: current.end_min,
              boat_type: current.boat_type,
            }),
          });
        }
      }
    }
  }, [onPointerMove, token, stablePointerUp]);

  useEffect(() => {
    onPointerUpRef.current = onPointerUp;
  }, [onPointerUp]);

  function startDrag(
    e: React.PointerEvent,
    type: "move" | "top" | "bottom",
    shift: TeamShiftWithSeats
  ) {
    e.stopPropagation();
    dragState.current = {
      type,
      shiftId: shift.id,
      startY: e.clientY,
      origStart: shift.start_min,
      origEnd: shift.end_min,
      hasMoved: false,
      origOthers: shiftsRef.current
        .filter((s) => s.id !== shift.id)
        .map((s) => ({ id: s.id, start_min: s.start_min, end_min: s.end_min })),
    };
    setDraggingId(shift.id);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", stablePointerUp);
    document.addEventListener("pointercancel", stablePointerUp);
  }

  async function createShift(start: number, end: number) {
    const id = `${idPrefix}-${crypto.randomUUID()}`;
    const res = await fetch(`/api/team/${token}/shifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, start_min: start, end_min: end, boat_type: "8+" }),
    });
    if (res.ok) {
      const newShift = await res.json();
      onShiftsChangeRef.current([...shiftsRef.current, { ...newShift, seats: [] }]);
    }
  }

  async function addShift() {
    const lastEnd =
      shiftsRef.current.length > 0
        ? Math.max(...shiftsRef.current.map((s) => s.end_min))
        : eventStart;
    if (lastEnd >= eventEnd) {
      setNoRoomMsg(true);
      setTimeout(() => setNoRoomMsg(false), 2500);
      return;
    }
    await createShift(lastEnd, Math.min(lastEnd + 120, eventEnd));
  }

  // Tap-friendly alternative to dragging — inserts a new shift directly above
  // or below `anchor`, filling the minimum of the available gap and 2h.
  // Only called when the caller has already verified room exists.
  async function insertAdjacent(anchor: TeamShiftWithSeats, side: "above" | "below") {
    const sorted = [...shiftsRef.current].sort((a, b) => a.start_min - b.start_min);
    const idx = sorted.findIndex((s) => s.id === anchor.id);
    if (idx === -1) return;
    if (side === "above") {
      const prevEnd = idx > 0 ? sorted[idx - 1].end_min : eventStart;
      const end = anchor.start_min;
      if (end <= prevEnd) return;
      await createShift(Math.max(prevEnd, end - 120), end);
    } else {
      const nextStart = idx < sorted.length - 1 ? sorted[idx + 1].start_min : eventEnd;
      const start = anchor.end_min;
      if (start >= nextStart) return;
      await createShift(start, Math.min(nextStart, start + 120));
    }
  }

  // Tap-friendly move-by-SNAP, using the same neighbor "bounce" logic as drag-move.
  async function stepMove(shift: TeamShiftWithSeats, deltaMin: number) {
    const origSnapshot = shiftsRef.current;
    const rawNs = shift.start_min + deltaMin;
    const others = origSnapshot
      .filter((s) => s.id !== shift.id)
      .map((s) => ({ id: s.id, start_min: s.start_min, end_min: s.end_min }));
    const overrides = computeMovePositions({
      eventStart,
      eventEnd,
      draggedId: shift.id,
      origStart: shift.start_min,
      origEnd: shift.end_min,
      others,
      rawNs,
    });
    const newShifts = origSnapshot.map((s) => {
      const ov = overrides.get(s.id);
      return ov ? { ...s, start_min: ov.start_min, end_min: ov.end_min } : s;
    });
    onShiftsChangeRef.current(newShifts);
    for (const s of newShifts) {
      const orig = origSnapshot.find((o) => o.id === s.id);
      if (orig && (orig.start_min !== s.start_min || orig.end_min !== s.end_min)) {
        await fetch(`/api/team/${token}/shifts/${s.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            start_min: s.start_min,
            end_min: s.end_min,
            boat_type: s.boat_type,
          }),
        });
      }
    }
  }

  // Tap-friendly resize-by-SNAP on a single edge, clamped like drag-resize.
  async function stepResize(shift: TeamShiftWithSeats, edge: "top" | "bottom", deltaMin: number) {
    const others = shiftsRef.current.filter((s) => s.id !== shift.id);
    let ns = shift.start_min;
    let ne = shift.end_min;
    if (edge === "top") {
      ns = Math.max(eventStart, Math.min(ne - SNAP, snap(shift.start_min + deltaMin)));
      const above = others.filter((o) => o.end_min > ns && o.end_min < ne);
      if (above.length > 0) ns = Math.min(ne - SNAP, Math.max(...above.map((o) => o.end_min)));
    } else {
      ne = Math.min(eventEnd, Math.max(ns + SNAP, snap(shift.end_min + deltaMin)));
      const below = others.filter((o) => o.start_min > ns && o.start_min < ne);
      if (below.length > 0) ne = Math.min(...below.map((o) => o.start_min));
    }
    if (ns === shift.start_min && ne === shift.end_min) return;
    onShiftsChangeRef.current(
      shiftsRef.current.map((s) => (s.id === shift.id ? { ...s, start_min: ns, end_min: ne } : s))
    );
    await fetch(`/api/team/${token}/shifts/${shift.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ start_min: ns, end_min: ne, boat_type: shift.boat_type }),
    });
  }

  function handleContainerPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const rect = containerRef.current!.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    if (relX < LABEL_W) return; // clicked the label column — ignore
    const startMins = Math.max(
      eventStart,
      Math.min(eventEnd - SNAP, snap(relY / PX_PER_MIN + eventStart))
    );
    if (startMins >= eventEnd) return;
    const id = `${idPrefix}-${Date.now()}`;
    const newShift = {
      id,
      team_id: "",
      start_min: startMins,
      end_min: startMins, // 0 duration — grows as user drags
      boat_type: "8+" as const,
      created_at: new Date().toISOString(),
      seats: [] as [],
    };
    pendingCreateRef.current.add(id);
    onShiftsChange([...shiftsRef.current, newShift]);
    dragState.current = {
      type: "bottom",
      shiftId: id,
      startY: e.clientY,
      origStart: startMins,
      origEnd: startMins, // grow from 0
      hasMoved: false,
      origOthers: [],
    };
    setDraggingId(id);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", stablePointerUp);
    document.addEventListener("pointercancel", stablePointerUp);
  }

  async function applyDefault() {
    if (shiftsRef.current.length > 0) {
      const hasRowers = shiftsRef.current.some((s) =>
        s.seats.some((seat) => seat.rower_name.trim())
      );
      const msg = hasRowers
        ? "This will delete ALL existing shifts, including rower assignments, and replace them with a default 2h schedule. This cannot be undone. Continue?"
        : "This will delete all existing shifts and replace them with a default 2h schedule. Continue?";
      if (!confirm(msg)) return;
    }
    for (const s of shifts) {
      await fetch(`/api/team/${token}/shifts/${s.id}`, { method: "DELETE" });
    }
    const newShifts: TeamShiftWithSeats[] = [];
    let cur = eventStart;
    let idx = 0;
    while (cur < eventEnd) {
      const end = Math.min(cur + 120, eventEnd);
      const id = `${idPrefix}-def-${idx++}`;
      const res = await fetch(`/api/team/${token}/shifts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, start_min: cur, end_min: end, boat_type: "8+" }),
      });
      if (res.ok) {
        const shift = await res.json();
        newShifts.push({ ...shift, seats: [] });
      }
      cur = end;
    }
    onShiftsChange(newShifts);
  }

  async function deleteAllShifts() {
    if (shiftsRef.current.length === 0) return;
    const hasRowers = shiftsRef.current.some((s) => s.seats.some((seat) => seat.rower_name.trim()));
    const msg = hasRowers
      ? "This will delete ALL existing shifts, including rower assignments. This cannot be undone. Continue?"
      : "This will delete all existing shifts. Continue?";
    if (!confirm(msg)) return;
    for (const s of shiftsRef.current) {
      await fetch(`/api/team/${token}/shifts/${s.id}`, { method: "DELETE" });
    }
    onShiftsChange([]);
  }

  const hourMarks: number[] = [];
  const start30 = Math.ceil(eventStart / 30) * 30;
  for (let m = start30; m <= eventEnd; m += 30) hourMarks.push(m);

  return (
    <div className="space-y-3 mx-auto" style={{ maxWidth: TIMELINE_W }}>
      <div className="relative">
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <button
            onClick={addShift}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-forest-200 text-xs rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Shift
          </button>
          <button
            onClick={applyDefault}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-forest-200 text-xs rounded-lg transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Apply 2h Default
          </button>
          <button
            onClick={deleteAllShifts}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-red-500/30 text-forest-200 hover:text-red-200 text-xs rounded-lg transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete All Shifts
          </button>
        </div>

        {noRoomMsg && (
          <div className="absolute left-0 top-full mt-1.5 z-10 flex items-center gap-2 px-3 py-1.5 bg-red-500/20 border border-red-500/40 text-red-200 text-xs rounded-lg whitespace-nowrap shadow-lg">
            No available slots left in the day
            <button
              onClick={() => setNoRoomMsg(false)}
              className="hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={containerRef}
        id="shift-timeline-container"
        className="relative select-none overflow-hidden rounded-xl border border-white/10 bg-white/5 cursor-crosshair mx-auto"
        style={{ width: TIMELINE_W, height: totalPx, touchAction: "none" }}
        onPointerDown={handleContainerPointerDown}
      >
        {/* Hour/30-min grid lines + labels */}
        {hourMarks.map((m) => {
          const y = minToPx(m);
          const isHour = m % 60 === 0;
          const fromStart = m - eventStart;
          return (
            <div key={m} className="absolute w-full" style={{ top: y }}>
              <div
                className={`absolute left-0 w-full ${
                  isHour ? "border-t border-solstice-gold/25" : "border-t border-white/8"
                }`}
              />
              {isHour && (
                <>
                  <span
                    className="absolute left-1 text-xs text-forest-400 -translate-y-1/2"
                    style={{ fontSize: 10, top: 0, lineHeight: 1 }}
                  >
                    {fmtTime(m)}
                  </span>
                  <span
                    className="absolute right-1 text-xs text-forest-500 -translate-y-1/2"
                    style={{ fontSize: 10, top: 0, lineHeight: 1 }}
                  >
                    +{Math.floor(fromStart / 60)}h
                  </span>
                </>
              )}
            </div>
          );
        })}

        {/* Shift blocks */}
        {(() => {
          const sortedForGaps = [...shifts].sort((a, b) => a.start_min - b.start_min);
          return shifts.map((shift, i) => {
            const y = minToPx(shift.start_min);
            const h = (shift.end_min - shift.start_min) * PX_PER_MIN;
            const colorClass = SHIFT_COLORS[i % SHIFT_COLORS.length];
            const dur = fmtDuration(shift.end_min - shift.start_min);
            const isConfirming = confirmDeleteId === shift.id;
            const blockHeight = Math.max(h - 2, HANDLE_H * 2 + 4);

            // Gap-aware insert anchors — only offered where there's actually room,
            // and only once per gap (the shift below owns the "above" gap; only the
            // very last shift owns a trailing "below" gap) to avoid duplicate buttons.
            const gIdx = sortedForGaps.findIndex((s) => s.id === shift.id);
            const prevEnd = gIdx > 0 ? sortedForGaps[gIdx - 1].end_min : eventStart;
            const nextStart =
              gIdx < sortedForGaps.length - 1 ? sortedForGaps[gIdx + 1].start_min : eventEnd;
            const canInsertAbove = shift.start_min > prevEnd;
            const canInsertBelow = gIdx === sortedForGaps.length - 1 && nextStart > shift.end_min;
            const showNudges = h > 90;

            return (
              <div
                key={shift.id}
                className="absolute"
                style={{
                  left: LABEL_W,
                  top: y + 1,
                  width: BLOCK_W,
                  height: blockHeight,
                  transition:
                    shift.id === draggingId ? "none" : "top 150ms ease, height 150ms ease",
                }}
              >
                {/* Insert-above anchor — shown only when there's room above this shift */}
                {!isConfirming && canInsertAbove && (
                  <button
                    className="sm:hidden absolute left-1/2 -translate-x-1/2 z-30 flex items-center justify-center gap-1 px-3 rounded-full bg-white/15 hover:bg-white/30 border border-white/20"
                    style={{ top: -(ANCHOR_H + ANCHOR_MARGIN), height: ANCHOR_H }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      insertAdjacent(shift, "above");
                    }}
                    title="Insert shift above"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}

                <div
                  id={`shift-block-${shift.id}`}
                  className={`group absolute inset-0 border rounded-lg overflow-hidden ${isConfirming ? "cursor-default" : "cursor-move"} ${colorClass}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!isConfirming) startDrag(e, "move", shift);
                  }}
                >
                  {/* Top drag handle (visual only — the real hit-area is the oversized catcher below) */}
                  {!isConfirming && (
                    <div
                      className="absolute top-0 left-0 right-0 hover:bg-white/10 pointer-events-none"
                      style={{ height: HANDLE_H }}
                    />
                  )}

                  {/* Duration label */}
                  {!isConfirming && (
                    <div
                      className="absolute inset-x-0 flex items-center justify-center pointer-events-none"
                      style={{ top: HANDLE_H, bottom: HANDLE_H }}
                    >
                      <span className="text-xs font-semibold">{dur}</span>
                    </div>
                  )}

                  {/* Trash delete button — visible on hover (desktop) / always (mobile) */}
                  {!isConfirming && (
                    <button
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/25 hover:bg-red-500/70 flex items-center justify-center z-10 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                      onClick={(e) => requestDelete(e, shift)}
                      onPointerDown={(e) => e.stopPropagation()}
                      title="Delete shift"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}

                  {/* Inline confirmation overlay */}
                  {isConfirming && (
                    <div
                      className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 z-20 gap-1.5 px-2"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <span className="text-white text-xs font-semibold text-center leading-tight">
                        Delete shift with rowers?
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            doDelete(shift);
                          }}
                          className="px-2 py-0.5 bg-red-500 hover:bg-red-400 text-white text-xs font-semibold rounded"
                        >
                          Delete
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                          }}
                          className="px-2 py-0.5 bg-white/20 hover:bg-white/35 text-white text-xs rounded"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Bottom drag handle (visual only) */}
                  {!isConfirming && (
                    <div
                      className="absolute bottom-0 left-0 right-0 hover:bg-white/10 pointer-events-none"
                      style={{ height: HANDLE_H }}
                    />
                  )}

                  {/* Top-edge nudge — larger tap targets for touch users */}
                  {!isConfirming && showNudges && (
                    <div className="sm:hidden absolute top-1 left-1 flex gap-1 z-10">
                      <button
                        className="w-7 h-7 rounded bg-black/35 hover:bg-black/55 flex items-center justify-center"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          stepResize(shift, "top", -SNAP);
                        }}
                        title="Move start earlier"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        className="w-7 h-7 rounded bg-black/35 hover:bg-black/55 flex items-center justify-center"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          stepResize(shift, "top", SNAP);
                        }}
                        title="Move start later"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Bottom-edge nudge — larger tap targets for touch users */}
                  {!isConfirming && showNudges && (
                    <div className="sm:hidden absolute bottom-1 left-1 flex gap-1 z-10">
                      <button
                        className="w-7 h-7 rounded bg-black/35 hover:bg-black/55 flex items-center justify-center"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          stepResize(shift, "bottom", -SNAP);
                        }}
                        title="Shorten end"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </button>
                      <button
                        className="w-7 h-7 rounded bg-black/35 hover:bg-black/55 flex items-center justify-center"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          stepResize(shift, "bottom", SNAP);
                        }}
                        title="Extend end"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Whole-shift move nudge — larger tap targets for touch users */}
                  {!isConfirming && showNudges && (
                    <div className="sm:hidden absolute right-1 top-1/2 -translate-y-1/2 flex flex-col gap-1 z-10">
                      <button
                        className="w-7 h-7 rounded bg-black/35 hover:bg-black/55 flex items-center justify-center"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          stepMove(shift, -SNAP);
                        }}
                        title="Move shift earlier"
                      >
                        <ChevronsUp className="w-4 h-4" />
                      </button>
                      <button
                        className="w-7 h-7 rounded bg-black/35 hover:bg-black/55 flex items-center justify-center"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          stepMove(shift, SNAP);
                        }}
                        title="Move shift later"
                      >
                        <ChevronsDown className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Oversized top resize catcher — generous hit-area, but kept entirely inside
                    the shift's own boundary (never stretches into the gap above) so that gap
                    remains clickable for creating a new adjacent shift. No z-index (stacks
                    below the z-10 nudge/delete buttons) so those remain tappable even where
                    their box overlaps this catcher's box. */}
                {!isConfirming && (
                  <div
                    className="absolute left-0 right-0 top-0 cursor-ns-resize hover:bg-white/10"
                    style={{
                      height: HANDLE_H + RESIZE_SLOP,
                      touchAction: "none",
                    }}
                    onPointerDown={(e) => startDrag(e, "top", shift)}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}

                {/* Oversized bottom resize catcher — same reasoning as the top catcher above,
                    kept entirely inside the shift's own boundary. */}
                {!isConfirming && (
                  <div
                    className="absolute left-0 right-0 bottom-0 cursor-ns-resize hover:bg-white/10"
                    style={{
                      height: HANDLE_H + RESIZE_SLOP,
                      touchAction: "none",
                    }}
                    onPointerDown={(e) => startDrag(e, "bottom", shift)}
                    onClick={(e) => e.stopPropagation()}
                  />
                )}

                {/* Insert-below anchor — only offered after the very last shift */}
                {!isConfirming && canInsertBelow && (
                  <button
                    className="sm:hidden absolute left-1/2 -translate-x-1/2 z-30 flex items-center justify-center gap-1 px-3 rounded-full bg-white/15 hover:bg-white/30 border border-white/20"
                    style={{ bottom: -(ANCHOR_H + ANCHOR_MARGIN), height: ANCHOR_H }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      insertAdjacent(shift, "below");
                    }}
                    title="Insert shift below"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          });
        })()}
      </div>

      <p className="text-forest-500 text-xs">
        Click a shift to edit seats. Drag edges to resize (snaps to 15 min), or use the arrow
        buttons on mobile.
      </p>
    </div>
  );
}
