"use client";

import { useState } from "react";
import { Waves, Copy, Check, FileDown } from "lucide-react";
import type { Team, EventConfig, TeamShiftWithSeats } from "@/lib/db";
import ShiftTimeline from "./ShiftTimeline";
import ShiftEditor from "./ShiftEditor";

interface ManagePageProps {
  token: string;
  team: Team;
  eventConfig: EventConfig;
  initialShifts: TeamShiftWithSeats[];
}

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

const SEAT_LABELS: Record<string, (pos: number, rowers: number, cox: boolean) => string> = {
  default: (pos, rowers, cox) => {
    if (cox && pos === rowers) return "Cox";
    if (pos === 0) return "Bow";
    if (pos === rowers - 1) return "Stroke";
    return String(pos + 1);
  },
};

const BOAT_ROWERS: Record<string, { rowers: number; cox: boolean }> = {
  "8+": { rowers: 8, cox: true },
  "4+": { rowers: 4, cox: true },
  "4x": { rowers: 4, cox: false },
  "2x": { rowers: 2, cox: false },
  "1x": { rowers: 1, cox: false },
  "4-": { rowers: 4, cox: false },
  "2-": { rowers: 2, cox: false },
};

function getSeatLabel(pos: number, boatType: string): string {
  const cfg = BOAT_ROWERS[boatType] ?? { rowers: 8, cox: true };
  if (cfg.cox && pos === cfg.rowers) return "Cox";
  if (pos === 0) return "Bow";
  if (pos === cfg.rowers - 1) return "Stroke";
  return String(pos + 1);
}

export default function ManagePage({ token, team, eventConfig, initialShifts }: ManagePageProps) {
  const [shifts, setShifts] = useState<TeamShiftWithSeats[]>(initialShifts);
  const [activeShift, setActiveShift] = useState<TeamShiftWithSeats | null>(null);
  const [copied, setCopied] = useState(false);

  const eventStart = parseEventTime(eventConfig.sunriseTime);
  const eventEnd = parseEventTime(eventConfig.sunsetTime);

  const manageUrl = typeof window !== "undefined"
    ? `${window.location.origin}/team/${token}`
    : `/team/${token}`;

  function handleShiftSaved(updated: TeamShiftWithSeats) {
    setShifts((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setActiveShift(updated);
  }

  function handleShiftsChange(newShifts: TeamShiftWithSeats[]) {
    setShifts(newShifts);
    if (activeShift) {
      const updated = newShifts.find((s) => s.id === activeShift.id);
      if (updated) setActiveShift(updated);
    }
  }

  const populatedShifts = shifts
    .filter((s) => s.seats.some((seat) => seat.rower_name.trim()))
    .sort((a, b) => a.start_min - b.start_min);

  async function downloadPDF() {
    const { jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    doc.setFontSize(16);
    doc.text(`${team.name} – Shift Schedule`, 14, 16);
    doc.setFontSize(10);
    doc.text(`${eventConfig.name} · ${eventConfig.date}`, 14, 23);

    const head = [["#", "Time", "Boat", "Bow", "2", "3", "4", "5", "6", "7", "Stroke", "Cox"]];
    const body = populatedShifts.map((s, i) => {
      const { rowers, cox } = BOAT_ROWERS[s.boat_type] ?? { rowers: 8, cox: true };
      const getName = (pos: number) =>
        s.seats.find((seat) => seat.seat_pos === pos)?.rower_name ?? "";
      const rowCells: string[] = [
        String(i + 1),
        `${fmtTime(s.start_min)} – ${fmtTime(s.end_min)}`,
        s.boat_type,
      ];
      for (let p = 0; p < 8; p++) {
        if (p < rowers) rowCells.push(getName(p));
        else rowCells.push("—");
      }
      rowCells.push(cox ? getName(rowers) : "—");
      return rowCells;
    });

    autoTable(doc, {
      head,
      body,
      startY: 28,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 100, 60] },
    });

    doc.save(`${team.name.replace(/\s+/g, "-")}-schedule.pdf`);
  }

  return (
    <div className="min-h-screen admin-bg">
      <header className="border-b border-white/10 px-4 sm:px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-2 group">
            <Waves className="w-5 h-5 text-solstice-gold" />
            <span className="font-bold text-white text-lg tracking-tight">
              Solstice<span className="text-solstice-gold">Row</span>
            </span>
          </a>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-forest-300 text-sm truncate hidden sm:block font-mono">
              {manageUrl}
            </span>
            <button
              onClick={() => {
                navigator.clipboard.writeText(manageUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-forest-300 hover:text-white transition-colors flex-shrink-0"
              title="Copy management link"
            >
              {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6">
          <h1 className="text-white text-2xl font-bold">{team.name}</h1>
          <p className="text-forest-400 text-sm mt-1">
            {eventConfig.name} · {eventConfig.date} · {eventConfig.sunriseTime} – {eventConfig.sunsetTime}
          </p>
        </div>

        <div className="flex gap-6 items-start">
          {/* Timeline */}
          <div className="flex-shrink-0">
            <h2 className="text-white font-semibold mb-3 text-sm">Shift Schedule</h2>
            <ShiftTimeline
              eventStart={eventStart}
              eventEnd={eventEnd}
              shifts={shifts}
              onShiftsChange={handleShiftsChange}
              onShiftClick={(s) => setActiveShift(s)}
              token={token}
            />
          </div>

          {/* Shift editor side panel */}
          {activeShift ? (
            <div className="flex-1 card-glass rounded-2xl overflow-hidden" style={{ minWidth: 280, maxWidth: 420 }}>
              <ShiftEditor
                key={activeShift.id}
                shift={activeShift}
                token={token}
                onClose={() => setActiveShift(null)}
                onSaved={handleShiftSaved}
              />
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-forest-500 text-sm py-16">
              ← Click a shift to assign seats
            </div>
          )}
        </div>

        {/* Schedule table */}
        {populatedShifts.length > 0 && (
          <div className="mt-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">Crew Schedule</h2>
              <button
                onClick={downloadPDF}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-forest-200 text-xs rounded-lg transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">#</th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">Time</th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">Boat</th>
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                      <th key={i} className="text-left py-2 px-2 text-forest-400 font-medium text-xs">
                        {i === 0 ? "Bow" : i === 7 ? "Str." : String(i + 1)}
                      </th>
                    ))}
                    <th className="text-left py-2 px-2 text-forest-400 font-medium text-xs">Cox</th>
                  </tr>
                </thead>
                <tbody>
                  {populatedShifts.map((s, i) => {
                    const { rowers, cox } = BOAT_ROWERS[s.boat_type] ?? { rowers: 8, cox: true };
                    const getName = (pos: number) =>
                      s.seats.find((seat) => seat.seat_pos === pos)?.rower_name ?? "";
                    return (
                      <tr
                        key={s.id}
                        className="border-b border-white/5 hover:bg-white/5 cursor-pointer"
                        onClick={() => setActiveShift(s)}
                      >
                        <td className="py-2 px-3 text-forest-400 text-xs">{i + 1}</td>
                        <td className="py-2 px-3 text-forest-200 text-xs whitespace-nowrap">
                          {fmtTime(s.start_min)} – {fmtTime(s.end_min)}
                        </td>
                        <td className="py-2 px-3 text-solstice-gold text-xs font-mono">{s.boat_type}</td>
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((pos) => (
                          <td key={pos} className="py-2 px-2 text-white text-xs">
                            {pos < rowers ? getName(pos) : <span className="text-forest-600">—</span>}
                          </td>
                        ))}
                        <td className="py-2 px-2 text-xs">
                          {cox ? (
                            <span className="text-white">{getName(rowers)}</span>
                          ) : (
                            <span className="text-forest-600">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
