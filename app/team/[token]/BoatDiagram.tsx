"use client";

import type { BoatType } from "@/lib/db";

export interface SeatConfig {
  seat_pos: number;
  rower_name: string;
}

interface BoatDiagramProps {
  boatType: BoatType;
  seats: SeatConfig[];
  onChange: (seats: SeatConfig[]) => void;
}

export const BOAT_CONFIG: Record<BoatType, { rowers: number; cox: boolean; label: string }> = {
  "8+": { rowers: 8, cox: true, label: "Eight (8+)" },
  "4+": { rowers: 4, cox: true, label: "Coxed Four (4+)" },
  "4x": { rowers: 4, cox: false, label: "Quad (4x)" },
  "2x": { rowers: 2, cox: false, label: "Double (2x)" },
  "1x": { rowers: 1, cox: false, label: "Single (1x)" },
  "4-": { rowers: 4, cox: false, label: "Coxless Four (4-)" },
  "2-": { rowers: 2, cox: false, label: "Coxless Pair (2-)" },
};

// ── Layout constants ──────────────────────────────────────────────────────────
const W = 196; // container width
const HULL_W = 156; // hull max width
const CX = W / 2; // 98
const HL = (W - HULL_W) / 2; // 20
const HR = HL + HULL_W; // 176

const TOP_PAD = 4; // space above bow tip
const BOW_TAPER = 26; // diagonal section at bow (sharp straight taper)
const SEAT_H = 40;
const SEAT_GAP = 6;
const SEAT_PAD = 10; // horizontal inset from hull edge to seat rect
const SEAT_W = HULL_W - SEAT_PAD * 2; // 136
const SEAT_L = HL + SEAT_PAD; // 30
const STERN_TAPER = 26; // diagonal section at stern
const BOT_PAD = 4; // space below stern tip

function seatLabel(pos: number, rowers: number, cox: boolean): string {
  if (cox && pos === rowers) return "Cox";
  if (pos === 0) return "Bow";
  if (pos === rowers - 1) return "Stroke";
  return String(pos + 1);
}

export default function BoatDiagram({ boatType, seats, onChange }: BoatDiagramProps) {
  const { rowers, cox, label } = BOAT_CONFIG[boatType];

  function getName(pos: number) {
    return seats.find((s) => s.seat_pos === pos)?.rower_name ?? "";
  }
  function setName(pos: number, value: string) {
    const updated = seats.filter((s) => s.seat_pos !== pos);
    if (value.trim()) updated.push({ seat_pos: pos, rower_name: value });
    onChange(updated);
  }

  // ── Y positions ──────────────────────────────────────────────────────────
  const firstSeatY = TOP_PAD + BOW_TAPER; // seats start after bow taper

  const rowerYs: number[] = [];
  for (let i = 0; i < rowers; i++) {
    rowerYs.push(firstSeatY + i * (SEAT_H + SEAT_GAP));
  }

  const coxY: number | null = cox ? firstSeatY + rowers * (SEAT_H + SEAT_GAP) : null;

  const contentEndY = cox ? coxY! + SEAT_H : firstSeatY + rowers * (SEAT_H + SEAT_GAP) - SEAT_GAP;

  const sternStart = contentEndY + SEAT_GAP;
  const totalH = sternStart + STERN_TAPER + BOT_PAD;

  // ── Hull SVG path — all straight lines, sharp bow & stern ────────────────
  const bowTipY = TOP_PAD;
  const sternTipY = totalH - BOT_PAD;

  const hullPath = [
    `M ${CX} ${bowTipY}`, // bow tip (sharp point)
    `L ${HL} ${firstSeatY}`, // straight diagonal left bow taper
    `L ${HL} ${sternStart}`, // straight left wall
    `L ${CX} ${sternTipY}`, // straight diagonal left stern taper
    `L ${HR} ${sternStart}`, // straight diagonal right stern taper
    `L ${HR} ${firstSeatY}`, // straight right wall
    "Z", // closes back to bow tip
  ].join(" ");

  // Inner deck strip — same shape, slightly inset
  const IL = HL + 5,
    IR = HR - 5;
  const deckPath = [
    `M ${CX} ${bowTipY + 5}`,
    `L ${IL} ${firstSeatY + 3}`,
    `L ${IL} ${sternStart - 3}`,
    `L ${CX} ${sternTipY - 5}`,
    `L ${IR} ${sternStart - 3}`,
    `L ${IR} ${firstSeatY + 3}`,
    "Z",
  ].join(" ");

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="text-xs text-forest-400 font-medium">{label}</div>

      {/* overflow-hidden keeps absolutely-positioned inputs inside the hull visually */}
      <div className="relative overflow-hidden" style={{ width: W, height: totalH }}>
        {/* ── SVG hull (pointer-events:none so inputs are clickable) ── */}
        <svg
          width={W}
          height={totalH}
          viewBox={`0 0 ${W} ${totalH}`}
          className="absolute inset-0 pointer-events-none"
          aria-hidden
        >
          {/* Outer hull */}
          <path d={hullPath} fill="#16302A" stroke="#3d6050" strokeWidth="2" />

          {/* Inner deck tone */}
          <path d={deckPath} fill="#1a3828" />

          {/* Gunwale lines */}
          <line
            x1={HL + 7}
            y1={firstSeatY}
            x2={HL + 7}
            y2={sternStart}
            stroke="#2d5040"
            strokeWidth="1.5"
          />
          <line
            x1={HR - 7}
            y1={firstSeatY}
            x2={HR - 7}
            y2={sternStart}
            stroke="#2d5040"
            strokeWidth="1.5"
          />

          {/* Rower seat backgrounds */}
          {rowerYs.map((y, i) => (
            <rect
              key={i}
              x={SEAT_L}
              y={y}
              width={SEAT_W}
              height={SEAT_H}
              rx="5"
              fill="#1e3d2e"
              stroke="#2d5040"
              strokeWidth="1"
            />
          ))}

          {/* Cox seat background */}
          {cox && coxY !== null && (
            <rect
              x={SEAT_L}
              y={coxY}
              width={SEAT_W}
              height={SEAT_H}
              rx="5"
              fill="#1e3530"
              stroke="#5a7060"
              strokeWidth="1"
              strokeDasharray="4 2"
            />
          )}

          {/* Bow-ball dot */}
          <circle cx={CX} cy={bowTipY} r="3" fill="#4a7a5a" />
        </svg>

        {/* ── Rower name inputs ── */}
        {rowerYs.map((y, i) => (
          <div
            key={i}
            className="absolute flex items-center gap-1"
            style={{
              left: SEAT_L + 4,
              top: y + Math.round((SEAT_H - 26) / 2),
              width: SEAT_W - 8,
              height: 26,
            }}
          >
            <span
              className="flex-shrink-0 text-center font-semibold text-forest-400"
              style={{ width: 38, fontSize: 10 }}
            >
              {seatLabel(i, rowers, cox)}
            </span>
            <input
              type="text"
              value={getName(i)}
              onChange={(e) => setName(i, e.target.value)}
              placeholder="Name"
              maxLength={40}
              className="flex-1 min-w-0 rounded bg-white/10 px-1.5 py-0.5 text-white focus:outline-none focus:ring-1 focus:ring-solstice-gold/50 placeholder-white/55"
              style={{ fontSize: 11 }}
            />
          </div>
        ))}

        {/* ── Cox name input ── */}
        {cox && coxY !== null && (
          <div
            className="absolute flex items-center gap-1"
            style={{
              left: SEAT_L + 4,
              top: coxY + Math.round((SEAT_H - 26) / 2),
              width: SEAT_W - 8,
              height: 26,
            }}
          >
            <span
              className="flex-shrink-0 text-center font-semibold text-solstice-gold"
              style={{ width: 38, fontSize: 10 }}
            >
              Cox
            </span>
            <input
              type="text"
              value={getName(rowers)}
              onChange={(e) => setName(rowers, e.target.value)}
              placeholder="Coxswain"
              maxLength={40}
              className="flex-1 min-w-0 rounded bg-solstice-gold/10 px-1.5 py-0.5 text-solstice-gold focus:outline-none focus:ring-1 focus:ring-solstice-gold/50 placeholder-solstice-gold/55"
              style={{ fontSize: 11 }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
