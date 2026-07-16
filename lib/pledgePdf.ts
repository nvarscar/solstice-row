import type { Pledge } from "@/lib/db";

export async function downloadPledgePdf(teamName: string, pledges: Pledge[], eventName?: string) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;

  const totalFlat = pledges.filter((p) => p.type === "flat").reduce((sum, p) => sum + p.amount, 0);
  const totalPerKm = pledges
    .filter((p) => p.type === "per_km")
    .reduce((sum, p) => sum + p.amount, 0);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  doc.setFontSize(16);
  doc.text(`${teamName} – Pledge Report`, 14, 16);
  doc.setFontSize(10);
  const subtitle = eventName
    ? `${eventName} · Generated ${new Date().toLocaleDateString()}`
    : `Generated ${new Date().toLocaleDateString()}`;
  doc.text(subtitle, 14, 23);
  doc.text(
    `Total pledged: $${totalFlat.toFixed(2)}    Total per-km: $${totalPerKm.toFixed(2)} / km`,
    14,
    29
  );

  const head = [["Name", "Email", "Type", "Amount", "Submitted", "Received"]];
  const receivedColumn = head[0].length - 1;
  const body = pledges.map((p) => [
    p.name,
    p.email,
    p.type === "flat" ? "Flat $" : "$ / km",
    `$${p.amount.toFixed(2)}${p.type === "per_km" ? " / km" : ""}`,
    new Date(p.created_at).toLocaleDateString(),
    "",
  ]);

  autoTable(doc, {
    head,
    body,
    startY: 35,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 100, 60] },
    didDrawCell: (data) => {
      if (data.section !== "body" || data.column.index !== receivedColumn) return;
      if (!pledges[data.row.index]?.received) return;

      const { x, y, width, height } = data.cell;
      const cx = x + width / 2;
      const cy = y + height / 2;
      doc.setDrawColor(34, 139, 87);
      doc.setLineWidth(0.6);
      doc.lines(
        [
          [1.1, 1.3],
          [2.3, -2.9],
        ],
        cx - 1.7,
        cy - 0.3,
        [1, 1],
        "S"
      );
    },
  });

  doc.save(`${teamName.replace(/\s+/g, "-")}-pledges.pdf`);
}
