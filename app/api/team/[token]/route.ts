import { NextRequest, NextResponse } from "next/server";
import { getDb, getTeamByToken } from "@/lib/db";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const team = getTeamByToken(getDb(), token);
  if (!team) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { manage_token: _mt, ...safe } = team;
  void _mt;
  return NextResponse.json(safe);
}
