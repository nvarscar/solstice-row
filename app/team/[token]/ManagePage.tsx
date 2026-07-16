"use client";

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import Link from "next/link";
import { Waves, Copy, Check, FileDown, HandCoins } from "lucide-react";
import type { Team, EventConfig, TeamShiftWithSeats, Pledge } from "@/lib/db";
import { downloadPledgePdf } from "@/lib/pledgePdf";
import ShiftTimeline, { SHIFT_STROKE_COLORS } from "./ShiftTimeline";
import ShiftEditor from "./ShiftEditor";
import ShiftConnector from "./ShiftConnector";

interface ManagePageProps {
  token: string;
  team: Team;
  eventConfig: EventConfig;
  initialShifts: TeamShiftWithSeats[];
  initialPledges: Pledge[];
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

const BOAT_ROWERS: Record<string, { rowers: number; cox: boolean }> = {
  "8+": { rowers: 8, cox: true },
  "4+": { rowers: 4, cox: true },
  "4x": { rowers: 4, cox: false },
  "2x": { rowers: 2, cox: false },
  "1x": { rowers: 1, cox: false },
  "4-": { rowers: 4, cox: false },
  "2-": { rowers: 2, cox: false },
};

export default function ManagePage({
  token,
  team,
  eventConfig,
  initialShifts,
  initialPledges,
}: ManagePageProps) {
  const [shifts, setShifts] = useState<TeamShiftWithSeats[]>(initialShifts);
  const [pledges] = useState<Pledge[]>(initialPledges);
  const [activeShift, setActiveShift] = useState<TeamShiftWithSeats | null>(null);
  const [copied, setCopied] = useState(false);
  const [pledgeLinkCopied, setPledgeLinkCopied] = useState(false);

  const eventStart = parseEventTime(eventConfig.sunriseTime);
  const eventEnd = parseEventTime(eventConfig.sunsetTime);

  const [manageUrl, setManageUrl] = useState(`/team/${token}`);
  const [pledgeUrl, setPledgeUrl] = useState(`/pledge/${team.pledge_token}`);
  useEffect(() => {
    setManageUrl(`${window.location.origin}/team/${token}`);
    setPledgeUrl(`${window.location.origin}/pledge/${team.pledge_token}`);
  }, [token, team.pledge_token]);

  const totalFlat = pledges.filter((p) => p.type === "flat").reduce((sum, p) => sum + p.amount, 0);
  const totalPerKm = pledges
    .filter((p) => p.type === "per_km")
    .reduce((sum, p) => sum + p.amount, 0);

  const rowRef = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [editorTopOffset, setEditorTopOffset] = useState(0);

  useLayoutEffect(() => {
    function checkMobile() {
      setIsMobile(window.innerWidth < 640);
    }
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  useLayoutEffect(() => {
    function recalc() {
      if (isMobile) {
        setEditorTopOffset(0);
        return;
      }
      const row = rowRef.current;
      const timelineBox = document.getElementById("shift-timeline-container");
      if (!row || !timelineBox) return;
      const rowRect = row.getBoundingClientRect();

      // Default: align with the top of the timeline (used before any shift is selected).
      let desiredTop = timelineBox.getBoundingClientRect().top - rowRect.top;

      if (activeShift) {
        const shiftEl = document.getElementById(`shift-block-${activeShift.id}`);
        if (shiftEl) {
          desiredTop = shiftEl.getBoundingClientRect().top - rowRect.top;
        }

        // Clamp so the panel stays fully within the current viewport instead of
        // always jumping to the top of the page.
        const panelEl = document.getElementById("shift-editor-panel");
        const panelHeight = panelEl?.getBoundingClientRect().height ?? 0;
        const margin = 16;
        const viewportTop = rowRect.top + desiredTop;
        const maxViewportTop = Math.max(margin, window.innerHeight - panelHeight - margin);
        const clampedViewportTop = Math.min(Math.max(viewportTop, margin), maxViewportTop);
        desiredTop += clampedViewportTop - viewportTop;
      }

      setEditorTopOffset(Math.max(0, desiredTop));
    }
    recalc();
    window.addEventListener("resize", recalc);
    return () => window.removeEventListener("resize", recalc);
    // Deliberately depend on primitives, not `activeShift` itself: handleShiftsChange
    // replaces it with a new object on every drag tick even when unchanged, which
    // would reintroduce needless recalculation on unrelated interactions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeShift?.id, activeShift?.start_min, activeShift?.end_min, isMobile]);

  function handleShiftSaved(updated: TeamShiftWithSeats) {
    setShifts((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setActiveShift(updated);
  }

  function handleShiftTimeChange(startMin: number, endMin: number) {
    if (!activeShift) return;
    const updated = { ...activeShift, start_min: startMin, end_min: endMin };
    setActiveShift(updated);
    setShifts((prev) => prev.map((s) => (s.id === activeShift.id ? updated : s)));
  }

  function handleShiftsChange(newShifts: TeamShiftWithSeats[]) {
    setShifts(newShifts);
    if (activeShift) {
      const updated = newShifts.find((s) => s.id === activeShift.id);
      setActiveShift(updated ?? null);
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

    const head = [["#", "Time", "Boat", "Crew (Bow → Stroke)"]];
    const body = populatedShifts.map((s, i) => {
      const { rowers, cox } = BOAT_ROWERS[s.boat_type] ?? { rowers: 8, cox: true };
      const getName = (pos: number) =>
        s.seats.find((seat) => seat.seat_pos === pos)?.rower_name ?? "";
      const labels = [
        ...Array.from({ length: rowers }, (_, p) =>
          p === 0 ? "Bow" : p === rowers - 1 ? "Stroke" : String(p + 1)
        ),
        ...(cox ? ["Cox"] : []),
      ];
      const crew = labels.map((lbl, p) => `${lbl}: ${getName(p) || "—"}`).join("\n");
      return [String(i + 1), `${fmtTime(s.start_min)} – ${fmtTime(s.end_min)}`, s.boat_type, crew];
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

  async function downloadPledgesPDF() {
    await downloadPledgePdf(team.name, pledges, eventConfig.name);
  }

  return (
    <div className="min-h-screen admin-bg">
      <header className="border-b border-white/10 px-4 sm:px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 group">
            <Waves className="w-5 h-5 text-solstice-gold" />
            <span className="font-bold text-white text-lg tracking-tight">
              Solstice<span className="text-solstice-gold">Row</span>
            </span>
          </Link>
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
            {eventConfig.name} · {eventConfig.date} · {eventConfig.sunriseTime} –{" "}
            {eventConfig.sunsetTime}
          </p>
        </div>

        <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-4 py-3 mb-8">
          <HandCoins className="w-4 h-4 text-solstice-gold flex-shrink-0" />
          <span className="text-forest-400 text-xs flex-shrink-0">Pledge link:</span>
          <span className="text-forest-200 text-sm truncate flex-1 font-mono">{pledgeUrl}</span>
          <button
            onClick={() => {
              navigator.clipboard.writeText(pledgeUrl);
              setPledgeLinkCopied(true);
              setTimeout(() => setPledgeLinkCopied(false), 2000);
            }}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-forest-300 hover:text-white transition-colors flex-shrink-0"
            title="Copy pledge link"
          >
            {pledgeLinkCopied ? (
              <Check className="w-4 h-4 text-green-400" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        </div>

        <div
          ref={rowRef}
          className="relative flex flex-col items-center sm:flex-row sm:items-start gap-6"
        >
          {/* Timeline */}
          <div className="flex-shrink-0 w-full flex flex-col items-center sm:w-auto sm:items-stretch">
            <h2 className="text-white font-semibold mb-3 text-sm text-center sm:text-left">
              Shift Schedule
            </h2>
            <ShiftTimeline
              eventStart={eventStart}
              eventEnd={eventEnd}
              shifts={shifts}
              onShiftsChange={handleShiftsChange}
              onShiftClick={(s) => setActiveShift(s)}
              token={token}
            />
          </div>

          {/* Shift editor side panel (desktop only — mobile uses a bottom-sheet overlay) */}
          {!isMobile &&
            (activeShift ? (
              <div
                id="shift-editor-panel"
                className="flex-1 min-w-[280px] max-w-[420px] card-glass rounded-2xl overflow-hidden"
                style={{
                  marginTop: editorTopOffset,
                  borderColor:
                    SHIFT_STROKE_COLORS[
                      shifts.findIndex((s) => s.id === activeShift.id) % SHIFT_STROKE_COLORS.length
                    ],
                }}
              >
                <ShiftEditor
                  key={activeShift.id}
                  shift={activeShift}
                  token={token}
                  eventStart={eventStart}
                  eventEnd={eventEnd}
                  onClose={() => setActiveShift(null)}
                  onSaved={handleShiftSaved}
                  onTimeChange={handleShiftTimeChange}
                />
              </div>
            ) : (
              <div
                className="flex-1 flex items-center justify-center text-forest-500 text-sm py-16"
                style={{ marginTop: editorTopOffset }}
              >
                ← Click a shift to assign seats
              </div>
            ))}

          {!isMobile && activeShift && (
            <ShiftConnector
              containerRef={rowRef}
              fromId={`shift-block-${activeShift.id}`}
              toId="shift-editor-panel"
              color={
                SHIFT_STROKE_COLORS[
                  shifts.findIndex((s) => s.id === activeShift.id) % SHIFT_STROKE_COLORS.length
                ]
              }
            />
          )}
        </div>

        {/* Mobile bottom-sheet overlay for the shift editor */}
        {isMobile && activeShift && (
          <div className="fixed inset-0 z-50">
            <div className="absolute inset-0 bg-black/60" onClick={() => setActiveShift(null)} />
            <div
              className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto card-glass rounded-t-2xl"
              style={{
                borderColor:
                  SHIFT_STROKE_COLORS[
                    shifts.findIndex((s) => s.id === activeShift.id) % SHIFT_STROKE_COLORS.length
                  ],
              }}
            >
              <ShiftEditor
                key={activeShift.id}
                shift={activeShift}
                token={token}
                eventStart={eventStart}
                eventEnd={eventEnd}
                onClose={() => setActiveShift(null)}
                onSaved={(updated) => {
                  handleShiftSaved(updated);
                  setActiveShift(null);
                }}
                onTimeChange={handleShiftTimeChange}
              />
            </div>
          </div>
        )}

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
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs w-6">
                      #
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs whitespace-nowrap">
                      Time
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Boat
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Crew (Bow → Stroke)
                    </th>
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
                        <td className="py-2 px-3 text-forest-400 text-xs align-top">{i + 1}</td>
                        <td className="py-2 px-3 text-forest-200 text-xs whitespace-nowrap align-top">
                          {fmtTime(s.start_min)} – {fmtTime(s.end_min)}
                        </td>
                        <td className="py-2 px-3 text-solstice-gold text-xs font-mono align-top">
                          {s.boat_type}
                        </td>
                        <td className="py-2 px-3 align-top">
                          <ol className="space-y-0.5">
                            {Array.from({ length: rowers }, (_, p) => {
                              const lbl =
                                p === 0 ? "Bow" : p === rowers - 1 ? "Stroke" : String(p + 1);
                              return (
                                <li key={p} className="flex items-baseline gap-1.5 text-xs">
                                  <span className="text-forest-500 w-10 flex-shrink-0 text-right">
                                    {lbl}
                                  </span>
                                  <span className="text-white">
                                    {getName(p) || <span className="text-forest-600">—</span>}
                                  </span>
                                </li>
                              );
                            })}
                            {cox && (
                              <li className="flex items-baseline gap-1.5 text-xs">
                                <span className="text-solstice-gold/70 w-10 flex-shrink-0 text-right">
                                  Cox
                                </span>
                                <span className="text-solstice-gold">
                                  {getName(rowers) || <span className="text-forest-600">—</span>}
                                </span>
                              </li>
                            )}
                          </ol>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Pledges table */}
        <div className="mt-10">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h2 className="text-white font-semibold">Pledges</h2>
            <div className="flex items-center gap-4 text-xs">
              <span className="text-forest-400">
                Total pledged:{" "}
                <span className="text-solstice-gold font-semibold">${totalFlat.toFixed(2)}</span>
              </span>
              <span className="text-forest-400">
                Total per-km:{" "}
                <span className="text-solstice-gold font-semibold">
                  ${totalPerKm.toFixed(2)} / km
                </span>
              </span>
              {pledges.length > 0 && (
                <button
                  onClick={downloadPledgesPDF}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-forest-200 text-xs rounded-lg transition-colors"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              )}
            </div>
          </div>
          {pledges.length === 0 ? (
            <p className="text-forest-500 text-sm">
              No pledges yet. Share your pledge link above to start collecting support.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Name
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Email
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Type
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Amount
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Received
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pledges.map((p) => (
                    <tr key={p.id} className="border-b border-white/5">
                      <td className="py-2 px-3 text-white text-xs">{p.name}</td>
                      <td className="py-2 px-3 text-forest-300 text-xs">{p.email}</td>
                      <td className="py-2 px-3 text-forest-300 text-xs">
                        {p.type === "flat" ? "Flat $" : "$ / km"}
                      </td>
                      <td className="py-2 px-3 text-solstice-gold text-xs font-mono">
                        ${p.amount.toFixed(2)}
                        {p.type === "per_km" ? " / km" : ""}
                      </td>
                      <td className="py-2 px-3 text-xs">
                        {p.received ? (
                          <span className="text-green-400">Received</span>
                        ) : (
                          <span className="text-forest-500">Pending</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
