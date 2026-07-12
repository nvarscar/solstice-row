"use client";

import { useRef, useCallback, useId, useEffect, useState } from "react";
import { Plus, LayoutGrid, Trash2, X } from "lucide-react";
import type { TeamShiftWithSeats } from "@/lib/db";
import { computeMovePositions } from "@/lib/shiftBounce";

const SNAP = 15;
const PX_PER_MIN = 2.4;
const TIMELINE_W = 320;
const LABEL_W = 60;
const BLOCK_W = TIMELINE_W - LABEL_W - 16;
const HANDLE_H = 10;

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

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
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

  const onMouseUpRef = useRef<() => void>(() => {});
  const stableMouseUp = useCallback(() => {
    onMouseUpRef.current();
  }, []);

  const onMouseUp = useCallback(async () => {
    const ds = dragState.current;
    dragState.current = null;
    setDraggingId(null);
    document.removeEventListener("mousemove", onMouseMove);
    document.removeEventListener("mouseup", stableMouseUp);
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
  }, [onMouseMove, token, stableMouseUp]);

  useEffect(() => {
    onMouseUpRef.current = onMouseUp;
  }, [onMouseUp]);

  function startDrag(
    e: React.MouseEvent,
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
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", stableMouseUp);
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
    const start = lastEnd;
    const end = Math.min(start + 120, eventEnd);
    const id = `${idPrefix}-${Date.now()}`;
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

  function handleContainerMouseDown(e: React.MouseEvent<HTMLDivElement>) {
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
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", stableMouseUp);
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
    <div className="space-y-3">
      <div className="relative">
        <div className="flex items-center gap-2 flex-wrap">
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
        className="relative select-none overflow-hidden rounded-xl border border-white/10 bg-white/5 cursor-crosshair"
        style={{ width: TIMELINE_W, height: totalPx }}
        onMouseDown={handleContainerMouseDown}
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
        {shifts.map((shift, i) => {
          const y = minToPx(shift.start_min);
          const h = (shift.end_min - shift.start_min) * PX_PER_MIN;
          const colorClass = SHIFT_COLORS[i % SHIFT_COLORS.length];
          const dur = fmtDuration(shift.end_min - shift.start_min);

          const isConfirming = confirmDeleteId === shift.id;

          return (
            <div
              key={shift.id}
              id={`shift-block-${shift.id}`}
              className={`group absolute border rounded-lg overflow-hidden ${isConfirming ? "cursor-default" : "cursor-move"} ${colorClass}`}
              style={{
                left: LABEL_W,
                top: y + 1,
                width: BLOCK_W,
                height: Math.max(h - 2, HANDLE_H * 2 + 4),
                transition: shift.id === draggingId ? "none" : "top 150ms ease, height 150ms ease",
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                if (!isConfirming) startDrag(e, "move", shift);
              }}
            >
              {/* Top drag handle */}
              {!isConfirming && (
                <div
                  className="absolute top-0 left-0 right-0 cursor-ns-resize hover:bg-white/10"
                  style={{ height: HANDLE_H }}
                  onMouseDown={(e) => startDrag(e, "top", shift)}
                  onClick={(e) => e.stopPropagation()}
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

              {/* Trash delete button — visible on hover */}
              {!isConfirming && (
                <button
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/25 hover:bg-red-500/70 flex items-center justify-center z-10 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={(e) => requestDelete(e, shift)}
                  onMouseDown={(e) => e.stopPropagation()}
                  title="Delete shift"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              )}

              {/* Inline confirmation overlay */}
              {isConfirming && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 z-20 gap-1.5 px-2"
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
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

              {/* Bottom drag handle */}
              {!isConfirming && (
                <div
                  className="absolute bottom-0 left-0 right-0 cursor-ns-resize hover:bg-white/10"
                  style={{ height: HANDLE_H }}
                  onMouseDown={(e) => startDrag(e, "bottom", shift)}
                  onClick={(e) => e.stopPropagation()}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="text-forest-500 text-xs">
        Click a shift to edit seats. Drag edges to resize (snaps to 15 min).
      </p>
    </div>
  );
}
