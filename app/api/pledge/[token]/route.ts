import { NextRequest, NextResponse } from "next/server";
import { getDb, getTeamByPledgeToken, createPledges, PledgeType } from "@/lib/db";
import { verifyTurnstileToken } from "@/lib/turnstile";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ROWS = 20;
const MAX_AMOUNT = 1_000_000;

interface PledgeInput {
  name: string;
  email: string;
  type: PledgeType;
  amount: number | string;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const db = getDb();
    const team = getTeamByPledgeToken(db, token);
    if (!team) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const body = await request.json();
    const { pledges, turnstileToken } = body as {
      pledges: PledgeInput[];
      turnstileToken: string;
    };

    if (!turnstileToken) {
      return NextResponse.json(
        { error: "CAPTCHA verification required. Please complete the challenge." },
        { status: 400 }
      );
    }
    const isValidToken = await verifyTurnstileToken(turnstileToken);
    if (!isValidToken) {
      return NextResponse.json(
        { error: "CAPTCHA verification failed. Please try again." },
        { status: 400 }
      );
    }

    if (!Array.isArray(pledges) || pledges.length === 0) {
      return NextResponse.json({ error: "At least one pledge entry is required" }, { status: 400 });
    }
    if (pledges.length > MAX_ROWS) {
      return NextResponse.json(
        { error: `A maximum of ${MAX_ROWS} pledge entries can be submitted at once` },
        { status: 400 }
      );
    }

    const validated: { name: string; email: string; type: PledgeType; amount: number }[] = [];
    for (const entry of pledges) {
      const name = String(entry.name ?? "").trim();
      const email = String(entry.email ?? "").trim();
      const type = entry.type === "per_km" ? "per_km" : "flat";
      const amount =
        typeof entry.amount === "number" ? entry.amount : parseFloat(String(entry.amount));

      if (!name) {
        return NextResponse.json(
          { error: "Name is required for every pledge entry" },
          { status: 400 }
        );
      }
      if (name.length > 100) {
        return NextResponse.json(
          { error: "Name exceeds maximum length of 100 characters" },
          { status: 400 }
        );
      }
      if (!EMAIL_RE.test(email)) {
        return NextResponse.json(
          { error: "A valid email is required for every pledge entry" },
          { status: 400 }
        );
      }
      if (email.length > 254) {
        return NextResponse.json(
          { error: "Email exceeds maximum length of 254 characters" },
          { status: 400 }
        );
      }
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
        return NextResponse.json(
          { error: "Pledge amount must be a positive number" },
          { status: 400 }
        );
      }
      validated.push({ name, email, type, amount });
    }

    const created = createPledges(db, team.id, validated);
    return NextResponse.json({ success: true, pledges: created }, { status: 201 });
  } catch (err) {
    console.error("Pledge submission error:", err);
    return NextResponse.json({ error: "Failed to submit pledge" }, { status: 500 });
  }
}
