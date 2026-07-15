import { notFound } from "next/navigation";
import {
  getDb,
  getTeamByToken,
  getEventConfig,
  getShiftsForTeam,
  getPledgesForTeam,
} from "@/lib/db";
import ManagePage from "./ManagePage";

export const dynamic = "force-dynamic";

export default async function TeamManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = getDb();
  const team = getTeamByToken(db, token);
  if (!team) notFound();

  const eventConfig = getEventConfig(db);
  const shifts = getShiftsForTeam(db, team.id);
  const pledges = getPledgesForTeam(db, team.id);

  return (
    <ManagePage
      token={token}
      team={team}
      eventConfig={eventConfig}
      initialShifts={shifts}
      initialPledges={pledges}
    />
  );
}
