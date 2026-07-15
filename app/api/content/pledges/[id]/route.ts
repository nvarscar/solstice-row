import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCredentials, verifyToken } from "@/lib/auth";
import { getDb, markPledgeReceived } from "@/lib/db";

async function isAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get("solstice_auth")?.value;
  if (!token) return false;
  const creds = getCredentials();
  if (!creds) return false;
  return verifyToken(token, creds) !== null;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const body = (await request.json()) as { received?: boolean };
  if (typeof body.received !== "boolean") {
    return NextResponse.json({ error: "received (boolean) is required" }, { status: 400 });
  }

  const db = getDb();
  const updated = markPledgeReceived(db, id, body.received);
  if (!updated) {
    return NextResponse.json({ error: "Pledge not found" }, { status: 404 });
  }
  return NextResponse.json(updated);
}
