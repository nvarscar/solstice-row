"use client";

import { useState, useCallback } from "react";
import { X, Save, Loader2, Check } from "lucide-react";
import type { TeamShiftWithSeats, BoatType } from "@/lib/db";
import BoatDiagram, { SeatConfig } from "./BoatDiagram";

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

interface ShiftEditorProps {
  shift: TeamShiftWithSeats;
  token: string;
  onClose: () => void;
  onSaved: (updated: TeamShiftWithSeats) => void;
}

export default function ShiftEditor({ shift, token, onClose, onSaved }: ShiftEditorProps) {
  const [boatType, setBoatType] = useState<BoatType>(shift.boat_type);
  const [seats, setSeats] = useState<SeatConfig[]>(
    shift.seats.map((s) => ({ seat_pos: s.seat_pos, rower_name: s.rower_name }))
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleBoatChange = useCallback((bt: BoatType) => {
    setBoatType(bt);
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
        body: JSON.stringify({
          start_min: shift.start_min,
          end_min: shift.end_min,
          boat_type: boatType,
        }),
      });
      await fetch(`/api/team/${token}/shifts/${shift.id}/seats`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seats }),
      });
      setSaved(true);
      onSaved({
        ...shift,
        boat_type: boatType,
        seats: seats.map((s, i) => ({ id: i, shift_id: shift.id, ...s })),
      });
    } finally {
      setSaving(false);
    }
  }

  const duration = shift.end_min - shift.start_min;
  const dh = Math.floor(duration / 60);
  const dm = duration % 60;
  const durationStr = dh > 0 ? (dm > 0 ? `${dh}h ${dm}m` : `${dh}h`) : `${dm}m`;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div>
          <div className="text-white font-semibold">
            {fmtTime(shift.start_min)} – {fmtTime(shift.end_min)}
          </div>
          <div className="text-forest-400 text-xs mt-0.5">{durationStr}</div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-forest-400 hover:text-white hover:bg-white/10 transition-colors"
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
