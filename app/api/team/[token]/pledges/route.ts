import { NextRequest, NextResponse } from "next/server";
import { getDb, getTeamByToken, getPledgesForTeam } from "@/lib/db";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const db = getDb();
  const team = getTeamByToken(db, token);
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(getPledgesForTeam(db, team.id));
}
