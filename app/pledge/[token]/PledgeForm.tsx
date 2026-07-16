"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Waves, ArrowLeft, CheckCircle, AlertCircle, Loader2, Plus, Trash2 } from "lucide-react";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";

interface PledgeRow {
  key: string;
  name: string;
  email: string;
  type: "flat" | "per_km";
  amount: string;
}

function newRow(): PledgeRow {
  return {
    key: crypto.randomUUID(),
    name: "",
    email: "",
    type: "flat",
    amount: "",
  };
}

const inputClass =
  "w-full bg-white/10 border border-white/20 rounded-lg px-4 py-2.5 text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-solstice-gold/50 focus:border-solstice-gold/50 transition-all";

export default function PledgeForm({
  token,
  teamName,
  eventName,
  cause,
  siteKey,
}: {
  token: string;
  teamName: string;
  eventName: string;
  cause: string;
  siteKey: string;
}) {
  const [rows, setRows] = useState<PledgeRow[]>([newRow()]);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const turnstileRef = useRef<TurnstileInstance>(null);

  function updateRow(key: string, field: keyof PledgeRow, value: string) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
    if (error) setError("");
  }

  function addRow() {
    setRows((prev) => [...prev, newRow()]);
  }

  function removeRow(key: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  }

  function resetCaptcha() {
    turnstileRef.current?.reset();
    setTurnstileToken("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!turnstileToken) {
      setError("Please complete the CAPTCHA verification.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/pledge/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pledges: rows.map((r) => ({
            name: r.name,
            email: r.email,
            type: r.type,
            amount: parseFloat(r.amount) || 0,
          })),
          turnstileToken,
        }),
      });
      if (res.ok) {
        setSubmitted(true);
      } else {
        const d = await res.json();
        setError(d.error || "Submission failed. Please try again.");
        resetCaptcha();
      }
    } catch {
      setError("Network error. Please try again.");
      resetCaptcha();
    }
    setSubmitting(false);
  }

  return (
    <div className="min-h-screen admin-bg">
      <header className="border-b border-white/10 px-4 sm:px-6 py-4">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 group">
            <Waves className="w-5 h-5 text-solstice-gold group-hover:text-solstice-gold-light transition-colors" />
            <span className="font-bold text-white text-lg tracking-tight">
              Solstice<span className="text-solstice-gold">Row</span>
            </span>
          </Link>
          <Link
            href="/"
            className="flex items-center gap-1.5 text-forest-300 text-sm hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to site
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        {submitted ? (
          <div className="py-12 max-w-xl mx-auto text-center">
            <div className="flex items-center justify-center w-16 h-16 rounded-full bg-green-500/20 border border-green-500/30 mx-auto mb-6">
              <CheckCircle className="w-8 h-8 text-green-400" />
            </div>
            <h1 className="text-white text-3xl font-bold mb-3">Your Pledge Is On Record</h1>
            <p className="text-forest-300 text-lg mb-8">
              Your pledge{rows.length > 1 ? "s" : ""} of support for{" "}
              <span className="text-solstice-gold font-semibold">{teamName}</span>{" "}
              {rows.length > 1 ? "have" : "has"} been formally entered into the record. Thank you
              for standing behind this crew and this cause &mdash; your commitment carries them
              forward.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-6 py-3 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl transition-colors"
            >
              Back to Main Site
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-8">
              <span className="text-solstice-gold text-sm font-semibold uppercase tracking-widest">
                Official Pledge of Support
              </span>
              <h1 className="text-white text-4xl font-bold mt-2 mb-2">{teamName}</h1>
              <p className="text-forest-300 mb-2">
                By completing this form, you are making a formal pledge to support{" "}
                <span className="text-white font-medium">{teamName}</span>&apos;s row at {eventName}
                , directed toward {cause}
              </p>
              <p className="text-forest-300">
                Consider this your signature of support &mdash; recorded and honoured the same as a
                pledge signed on paper.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              {rows.map((row, i) => (
                <div key={row.key} className="card-glass rounded-2xl p-6 relative">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-white font-semibold">Pledge Statement {i + 1}</h2>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.key)}
                        className="flex items-center gap-1 px-2 py-1 text-red-300 hover:text-red-200 text-xs rounded-lg hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm text-forest-200 mb-1.5">
                        Name <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateRow(row.key, "name", e.target.value)}
                        placeholder="Full name"
                        required
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-forest-200 mb-1.5">
                        Email <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="email"
                        value={row.email}
                        onChange={(e) => updateRow(row.key, "email", e.target.value)}
                        placeholder="you@example.com"
                        required
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-forest-200 mb-1.5">Pledge Type</label>
                      <div className="flex rounded-lg overflow-hidden border border-white/20">
                        <button
                          type="button"
                          onClick={() => updateRow(row.key, "type", "flat")}
                          className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                            row.type === "flat"
                              ? "bg-solstice-gold text-forest-950"
                              : "bg-white/10 text-forest-200 hover:bg-white/20"
                          }`}
                        >
                          Flat $
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRow(row.key, "type", "per_km")}
                          className={`flex-1 py-2.5 text-sm font-medium transition-colors ${
                            row.type === "per_km"
                              ? "bg-solstice-gold text-forest-950"
                              : "bg-white/10 text-forest-200 hover:bg-white/20"
                          }`}
                        >
                          $ per km
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm text-forest-200 mb-1.5">
                        Amount ({row.type === "flat" ? "$" : "$ / km"}){" "}
                        <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={row.amount}
                        onChange={(e) => updateRow(row.key, "amount", e.target.value)}
                        placeholder={row.type === "flat" ? "e.g. 50" : "e.g. 2.50"}
                        required
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={addRow}
                className="flex items-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-forest-200 text-sm rounded-xl transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add another pledge
              </button>

              <div className="flex justify-center">
                <Turnstile
                  ref={turnstileRef}
                  siteKey={siteKey}
                  onSuccess={(t) => setTurnstileToken(t)}
                  onError={() => {
                    setError("CAPTCHA verification failed. Please try again.");
                    setTurnstileToken("");
                  }}
                  onExpire={() => setTurnstileToken("")}
                  options={{
                    theme: "dark",
                    size: "normal",
                  }}
                />
              </div>

              {error && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-300 text-sm">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {error}
                </div>
              )}

              <p className="text-center text-forest-400 text-xs italic border-t border-white/10 pt-5">
                By submitting, I pledge the amount{rows.length > 1 ? "s" : ""} above in support of{" "}
                {teamName} and {eventName}. This constitutes my formal, good-faith commitment to
                honour this pledge in full.
              </p>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-4 bg-solstice-gold text-forest-950 font-bold text-base rounded-xl hover:bg-solstice-gold-light disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Submitting…
                  </>
                ) : (
                  "Sign & Submit My Pledge"
                )}
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
