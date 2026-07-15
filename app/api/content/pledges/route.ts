import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCredentials, verifyToken } from "@/lib/auth";
import { getDb, getAllPledges } from "@/lib/db";

async function isAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get("solstice_auth")?.value;
  if (!token) return false;
  const creds = getCredentials();
  if (!creds) return false;
  return verifyToken(token, creds) !== null;
}

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();
  return NextResponse.json(getAllPledges(db));
}
