"use client";

import { useState, useCallback, useEffect } from "react";
import { X, Save, Loader2, Check } from "lucide-react";
import type { TeamShiftWithSeats, BoatType } from "@/lib/db";
import BoatDiagram, { SeatConfig, BOAT_CONFIG } from "./BoatDiagram";

const BOAT_TYPES: { value: BoatType; label: string }[] = [
  { value: "8+", label: "Eight (8+)" },
  { value: "4+", label: "Coxed Four (4+)" },
  { value: "4x", label: "Quad (4x)" },
  { value: "2x", label: "Double (2x)" },
  { value: "1x", label: "Single (1x)" },
  { value: "4-", label: "Coxless Four (4-)" },
  { value: "2-", label: "Coxless Pair (2-)" },
];

function fmtTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

const SNAP = 15;

function minsToTimeStr(m: number): string {
  const h = Math.floor(m / 60) % 24;
  const min = m % 60;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function timeStrToMins(t: string): number {
  if (!t) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function snapClamp(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(val / SNAP) * SNAP));
}

interface ShiftEditorProps {
  shift: TeamShiftWithSeats;
  token: string;
  eventStart: number;
  eventEnd: number;
  onClose: () => void;
  onSaved: (updated: TeamShiftWithSeats) => void;
  onTimeChange?: (startMin: number, endMin: number) => void;
}

export default function ShiftEditor({ shift, token, eventStart, eventEnd, onClose, onSaved, onTimeChange }: ShiftEditorProps) {
  const [boatType, setBoatType] = useState<BoatType>(shift.boat_type);
  const [seats, setSeats] = useState<SeatConfig[]>(
    shift.seats.map((s) => ({ seat_pos: s.seat_pos, rower_name: s.rower_name }))
  );
  const [startMin, setStartMin] = useState(shift.start_min);
  const [endMin, setEndMin] = useState(shift.end_min);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setStartMin(shift.start_min);
    setEndMin(shift.end_min);
  }, [shift.start_min, shift.end_min]);

  function commitStart(raw: string) {
    const m = Math.max(eventStart, Math.min(endMin - 1, timeStrToMins(raw)));
    setStartMin(m);
    onTimeChange?.(m, endMin);
    setSaved(false);
  }

  function commitEnd(raw: string) {
    const m = Math.min(eventEnd, Math.max(startMin + 1, timeStrToMins(raw)));
    setEndMin(m);
    onTimeChange?.(startMin, m);
    setSaved(false);
  }

  const handleBoatChange = useCallback((bt: BoatType) => {
    setBoatType(bt);
    const { rowers, cox } = BOAT_CONFIG[bt];
    const maxPos = cox ? rowers : rowers - 1;
    setSeats((prev) => prev.filter((s) => s.seat_pos <= maxPos));
    setSaved(false);
  }, []);

  const handleSeatsChange = useCallback((s: SeatConfig[]) => {
    setSeats(s);
    setSaved(false);
  }, []);

  async function save() {
    setSaving(true);
    try {
      await fetch(`/api/team/${token}/shifts/${shift.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start_min: startMin, end_min: endMin, boat_type: boatType }),
      });
      await fetch(`/api/team/${token}/shifts/${shift.id}/seats`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seats }),
      });
      setSaved(true);
      onSaved({
        ...shift,
        start_min: startMin,
        end_min: endMin,
        boat_type: boatType,
        seats: seats.map((s, i) => ({ id: i, shift_id: shift.id, ...s })),
      });
    } finally {
      setSaving(false);
    }
  }

  const duration = endMin - startMin;
  const dh = Math.floor(duration / 60);
  const dm = duration % 60;
  const durationStr = dh > 0 ? (dm > 0 ? `${dh}h ${dm}m` : `${dh}h`) : `${dm}m`;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-5 py-4 border-b border-white/10">
        <div className="flex items-end gap-2 flex-wrap">
          <div className="flex flex-col gap-0.5">
            <label className="text-forest-500 text-xs">Start</label>
            <input
              type="time"
              step={60}
              value={minsToTimeStr(startMin)}
              onChange={(e) => { if (e.target.value) setStartMin(timeStrToMins(e.target.value)); }}
              onBlur={(e) => commitStart(e.target.value)}
              className="w-28 bg-white/10 border border-white/20 rounded-lg px-2 py-1 text-white text-sm focus:outline-none focus:ring-1 focus:ring-solstice-gold/50"
            />
          </div>
          <span className="text-forest-500 pb-1.5">–</span>
          <div className="flex flex-col gap-0.5">
            <label className="text-forest-500 text-xs">End</label>
            <input
              type="time"
              step={60}
              value={minsToTimeStr(endMin)}
              onChange={(e) => { if (e.target.value) setEndMin(timeStrToMins(e.target.value)); }}
              onBlur={(e) => commitEnd(e.target.value)}
              className="w-28 bg-white/10 border border-white/20 rounded-lg px-2 py-1 text-white text-sm focus:outline-none focus:ring-1 focus:ring-solstice-gold/50"
            />
          </div>
          <span className="text-forest-400 text-xs pb-2">{durationStr}</span>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-forest-400 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0 mt-0.5"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* Boat type */}
        <div>
          <label className="block text-xs text-forest-300 mb-2 font-medium">Boat Type</label>
          <div className="grid grid-cols-2 gap-1.5">
            {BOAT_TYPES.map((bt) => (
              <button
                key={bt.value}
                type="button"
                onClick={() => handleBoatChange(bt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors text-left ${
                  boatType === bt.value
                    ? "bg-solstice-gold text-forest-950"
                    : "bg-white/10 text-forest-200 hover:bg-white/20"
                }`}
              >
                {bt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Boat diagram + seat inputs */}
        <div>
          <label className="block text-xs text-forest-300 mb-3 font-medium">Seat Assignments</label>
          <BoatDiagram boatType={boatType} seats={seats} onChange={handleSeatsChange} />
        </div>
      </div>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-white/10">
        <button
          onClick={save}
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-solstice-gold text-forest-950 font-bold rounded-xl hover:bg-solstice-gold-light disabled:opacity-50 transition-colors text-sm"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : saved ? (
            <Check className="w-4 h-4" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          {saved ? "Saved!" : "Save Shift"}
        </button>
      </div>
    </div>
  );
}
