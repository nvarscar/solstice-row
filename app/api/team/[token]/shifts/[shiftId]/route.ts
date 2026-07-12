import { NextRequest, NextResponse } from "next/server";
import {
  getDb,
  getTeamByToken,
  upsertShift,
  deleteShift,
  BoatType,
  VALID_BOAT_TYPES,
} from "@/lib/db";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ token: string; shiftId: string }> }
) {
  const { token, shiftId } = await params;
  const db = getDb();
  const team = getTeamByToken(db, token);
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json();
  const { start_min, end_min, boat_type } = body as {
    start_min: number;
    end_min: number;
    boat_type: BoatType;
  };

  if (typeof start_min !== "number" || typeof end_min !== "number") {
    return NextResponse.json({ error: "start_min and end_min are required" }, { status: 400 });
  }
  if (start_min >= end_min) {
    return NextResponse.json({ error: "start_min must be less than end_min" }, { status: 400 });
  }
  if (boat_type && !VALID_BOAT_TYPES.includes(boat_type)) {
    return NextResponse.json({ error: "Invalid boat_type" }, { status: 400 });
  }

  const shift = upsertShift(db, {
    id: shiftId,
    team_id: team.id,
    start_min,
    end_min,
    boat_type: boat_type ?? "8+",
  });
  return NextResponse.json(shift);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string; shiftId: string }> }
) {
  const { token, shiftId } = await params;
  const db = getDb();
  const team = getTeamByToken(db, token);
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const deleted = deleteShift(db, shiftId, team.id);
  if (!deleted) return NextResponse.json({ error: "Shift not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
