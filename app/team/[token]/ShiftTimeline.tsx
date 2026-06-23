"use client";

import { useRef, useCallback, useId } from "react";
import { Plus, LayoutGrid } from "lucide-react";
import type { TeamShiftWithSeats } from "@/lib/db";

const SNAP = 15;
const PX_PER_MIN = 2.4;
const TIMELINE_W = 320;
const LABEL_W = 60;
const BLOCK_W = TIMELINE_W - LABEL_W - 16;
const HANDLE_H = 10;

function parseEventTime(t: string): number {
  const m = t.match(/^(\d+):(\d+)\s*(AM|PM)$/i);
  if (!m) return 0;
  let h = parseInt(m[1]);
  const min = parseInt(m[2]);
  if (m[3].toUpperCase() === "PM" && h !== 12) h += 12;
  if (m[3].toUpperCase() === "AM" && h === 12) h = 0;
  return h * 60 + min;
}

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
  } | null>(null);

  function minToPx(m: number) {
    return (m - eventStart) * PX_PER_MIN;
  }

  function pxToMin(px: number) {
    return snap(px / PX_PER_MIN + eventStart);
  }

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      const ds = dragState.current;
      if (!ds) return;
      const dy = e.clientY - ds.startY;
      const deltaMin = snap(dy / PX_PER_MIN);

      onShiftsChange(
        shifts.map((s) => {
          if (s.id !== ds.shiftId) return s;
          let ns = ds.origStart;
          let ne = ds.origEnd;
          if (ds.type === "move") {
            const dur = ne - ns;
            ns = Math.max(eventStart, Math.min(eventEnd - dur, snap(ds.origStart + deltaMin)));
            ne = ns + dur;
          } else if (ds.type === "top") {
            ns = Math.max(eventStart, Math.min(ne - SNAP, snap(ds.origStart + deltaMin)));
          } else {
            ne = Math.min(eventEnd, Math.max(ns + SNAP, snap(ds.origEnd + deltaMin)));
          }
          return { ...s, start_min: ns, end_min: ne };
        })
      );
    },
    [shifts, onShiftsChange, eventStart, eventEnd]
  );

  const onMouseUp = useCallback(
    async () => {
      const ds = dragState.current;
      dragState.current = null;
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      if (!ds) return;
      const s = shifts.find((sh) => sh.id === ds.shiftId);
      if (!s) return;
      await fetch(`/api/team/${token}/shifts/${s.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start_min: s.start_min, end_min: s.end_min, boat_type: s.boat_type }),
      });
    },
    [shifts, onMouseMove, token]
  );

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
    };
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  }

  async function addShift() {
    const lastEnd = shifts.length > 0 ? Math.max(...shifts.map((s) => s.end_min)) : eventStart;
    const start = Math.min(lastEnd, eventEnd - SNAP);
    const end = Math.min(start + 120, eventEnd);
    if (start >= eventEnd) return;
    const id = `${idPrefix}-${Date.now()}`;
    const res = await fetch(`/api/team/${token}/shifts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, start_min: start, end_min: end, boat_type: "8+" }),
    });
    if (res.ok) {
      const newShift = await res.json();
      onShiftsChange([...shifts, { ...newShift, seats: [] }]);
    }
  }

  async function applyDefault() {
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

  const hourMarks: number[] = [];
  const start30 = Math.ceil(eventStart / 30) * 30;
  for (let m = start30; m <= eventEnd; m += 30) hourMarks.push(m);

  return (
    <div className="space-y-3">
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
      </div>

      <div
        ref={containerRef}
        className="relative select-none overflow-hidden rounded-xl border border-white/10 bg-white/5"
        style={{ width: TIMELINE_W, height: totalPx }}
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
                  <span className="absolute left-1 text-xs text-forest-400 -translate-y-1/2" style={{ fontSize: 10, top: 0, lineHeight: 1 }}>
                    {fmtTime(m)}
                  </span>
                  <span className="absolute right-1 text-xs text-forest-500 -translate-y-1/2" style={{ fontSize: 10, top: 0, lineHeight: 1 }}>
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

          return (
            <div
              key={shift.id}
              className={`absolute border rounded-lg overflow-hidden cursor-pointer ${colorClass}`}
              style={{
                left: LABEL_W,
                top: y + 1,
                width: BLOCK_W,
                height: Math.max(h - 2, HANDLE_H * 2 + 4),
              }}
              onClick={() => onShiftClick(shift)}
            >
              {/* Top drag handle */}
              <div
                className="absolute top-0 left-0 right-0 cursor-ns-resize hover:bg-white/10"
                style={{ height: HANDLE_H }}
                onMouseDown={(e) => startDrag(e, "top", shift)}
                onClick={(e) => e.stopPropagation()}
              />
              {/* Label */}
              <div className="absolute inset-x-0 flex items-center justify-center pointer-events-none" style={{ top: HANDLE_H, bottom: HANDLE_H }}>
                <span className="text-xs font-semibold">{dur}</span>
              </div>
              {/* Bottom drag handle */}
              <div
                className="absolute bottom-0 left-0 right-0 cursor-ns-resize hover:bg-white/10"
                style={{ height: HANDLE_H }}
                onMouseDown={(e) => startDrag(e, "bottom", shift)}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          );
        })}
      </div>
      <p className="text-forest-500 text-xs">Click a shift to edit seats. Drag edges to resize (snaps to 15 min).</p>
    </div>
  );
}
