import { NextRequest, NextResponse } from "next/server";
import { getDb, getTeamByToken, upsertSeats } from "@/lib/db";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ token: string; shiftId: string }> }
) {
  const { token, shiftId } = await params;
  const db = getDb();
  const team = getTeamByToken(db, token);
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const shift = db
    .prepare("SELECT id FROM team_shifts WHERE id = ? AND team_id = ?")
    .get(shiftId, team.id);
  if (!shift) return NextResponse.json({ error: "Shift not found" }, { status: 404 });

  const body = await request.json();
  if (!Array.isArray(body.seats)) {
    return NextResponse.json({ error: "seats array required" }, { status: 400 });
  }

  const seats = (body.seats as { seat_pos: number; rower_name: string }[]).filter(
    (s) => typeof s.seat_pos === "number" && typeof s.rower_name === "string"
  );

  upsertSeats(db, shiftId, seats);
  return NextResponse.json({ success: true });
}
