import { NextRequest, NextResponse } from "next/server";
import {
  getDb,
  getTeamByToken,
  getShiftsForTeam,
  upsertShift,
  BoatType,
  VALID_BOAT_TYPES,
} from "@/lib/db";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const db = getDb();
  const team = getTeamByToken(db, token);
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(getShiftsForTeam(db, team.id));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const db = getDb();
  const team = getTeamByToken(db, token);
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json();
  const {
    id,
    start_min,
    end_min,
    boat_type = "8+",
  } = body as {
    id: string;
    start_min: number;
    end_min: number;
    boat_type?: BoatType;
  };

  if (!id || typeof start_min !== "number" || typeof end_min !== "number") {
    return NextResponse.json({ error: "id, start_min and end_min are required" }, { status: 400 });
  }
  if (start_min >= end_min) {
    return NextResponse.json({ error: "start_min must be less than end_min" }, { status: 400 });
  }
  if (!VALID_BOAT_TYPES.includes(boat_type)) {
    return NextResponse.json({ error: "Invalid boat_type" }, { status: 400 });
  }

  const shift = upsertShift(db, { id, team_id: team.id, start_min, end_min, boat_type });
  return NextResponse.json(shift, { status: 201 });
}
