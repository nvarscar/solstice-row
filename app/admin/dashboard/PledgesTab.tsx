"use client";

import { useState, useEffect, useCallback } from "react";
import { Loader2, AlertCircle, HandCoins, FileDown } from "lucide-react";
import type { Pledge } from "@/lib/db";
import { downloadPledgePdf } from "@/lib/pledgePdf";

interface PledgeRow extends Pledge {
  teamName: string;
}

export default function PledgesTab() {
  const [pledges, setPledges] = useState<PledgeRow[] | null>(null);
  const [error, setError] = useState("");
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/content/pledges");
      if (res.status === 401) {
        setError("Session expired. Please refresh and log in again.");
        return;
      }
      if (!res.ok) throw new Error("Failed to load pledges");
      setPledges(await res.json());
    } catch {
      setError("Failed to load pledges");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleReceived(id: string, received: boolean) {
    setUpdatingIds((prev) => new Set(prev).add(id));
    setPledges((prev) =>
      prev ? prev.map((p) => (p.id === id ? { ...p, received: received ? 1 : 0 } : p)) : prev
    );
    try {
      const res = await fetch(`/api/content/pledges/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ received }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setError("Failed to update pledge. Reloading…");
      load();
    }
    setUpdatingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  if (error) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-300 text-sm">
        <AlertCircle className="w-4 h-4 flex-shrink-0" />
        {error}
      </div>
    );
  }

  if (!pledges) {
    return (
      <div className="flex items-center justify-center py-16 text-forest-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2" />
        Loading pledges…
      </div>
    );
  }

  if (pledges.length === 0) {
    return (
      <div className="text-center py-16 text-forest-400">
        <HandCoins className="w-8 h-8 mx-auto mb-3 text-forest-500" />
        No pledges have been submitted yet.
      </div>
    );
  }

  const byTeam = new Map<string, PledgeRow[]>();
  for (const p of pledges) {
    const list = byTeam.get(p.teamName) ?? [];
    list.push(p);
    byTeam.set(p.teamName, list);
  }

  return (
    <div className="space-y-8">
      <h2 className="text-white text-xl font-bold">Pledges</h2>
      {Array.from(byTeam.entries()).map(([teamName, rows]) => {
        const totalFlat = rows.filter((r) => r.type === "flat").reduce((s, r) => s + r.amount, 0);
        const totalPerKm = rows
          .filter((r) => r.type === "per_km")
          .reduce((s, r) => s + r.amount, 0);
        return (
          <div key={teamName} className="card-glass rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <h3 className="text-white font-semibold">{teamName}</h3>
              <div className="flex items-center gap-4 text-xs">
                <span className="text-forest-400">
                  Total:{" "}
                  <span className="text-solstice-gold font-semibold">${totalFlat.toFixed(2)}</span>
                </span>
                <span className="text-forest-400">
                  Per-km:{" "}
                  <span className="text-solstice-gold font-semibold">
                    ${totalPerKm.toFixed(2)} / km
                  </span>
                </span>
                <button
                  onClick={() => downloadPledgePdf(teamName, rows)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-forest-200 text-xs rounded-lg transition-colors"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Name
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Email
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Type
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Amount
                    </th>
                    <th className="text-left py-2 px-3 text-forest-400 font-medium text-xs">
                      Submitted
                    </th>
                    <th className="text-center py-2 px-3 text-forest-400 font-medium text-xs">
                      Received
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className="border-b border-white/5">
                      <td className="py-2 px-3 text-white text-xs">{p.name}</td>
                      <td className="py-2 px-3 text-forest-300 text-xs">{p.email}</td>
                      <td className="py-2 px-3 text-forest-300 text-xs">
                        {p.type === "flat" ? "Flat $" : "$ / km"}
                      </td>
                      <td className="py-2 px-3 text-solstice-gold text-xs font-mono">
                        ${p.amount.toFixed(2)}
                        {p.type === "per_km" ? " / km" : ""}
                      </td>
                      <td className="py-2 px-3 text-forest-400 text-xs whitespace-nowrap">
                        {new Date(p.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={!!p.received}
                          disabled={updatingIds.has(p.id)}
                          onChange={(e) => toggleReceived(p.id, e.target.checked)}
                          className="w-4 h-4 accent-solstice-gold cursor-pointer disabled:opacity-50"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
