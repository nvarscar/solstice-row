import { notFound } from "next/navigation";
import { getDb, getTeamByPledgeToken, getEventConfig } from "@/lib/db";
import PledgeForm from "./PledgeForm";

export const dynamic = "force-dynamic";

export default async function TeamPledgePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = getDb();
  const team = getTeamByPledgeToken(db, token);
  if (!team) notFound();

  const eventConfig = getEventConfig(db);
  const siteKey = process.env.TURNSTILE_SITE_KEY ?? "1x00000000000000000000AA";

  return (
    <PledgeForm
      token={token}
      teamName={team.name}
      eventName={eventConfig.name}
      cause={eventConfig.cause}
      siteKey={siteKey}
    />
  );
}
