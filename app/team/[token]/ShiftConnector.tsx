"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";

interface ShiftConnectorProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  fromId: string; // element whose right-middle is the line's start
  toId: string; // element whose left-middle is the line's end
  color: string;
  margin?: number;
  radius?: number;
}

// Draws a standard "elbow" connector: horizontal run, rounded turn, vertical run,
// rounded turn, horizontal run. The turn radius is identical on both ends.
export default function ShiftConnector({
  containerRef,
  fromId,
  toId,
  color,
  margin = 0,
  radius = 16,
}: ShiftConnectorProps) {
  const [path, setPath] = useState<string | null>(null);

  const recompute = useCallback(() => {
    const container = containerRef.current;
    const from = document.getElementById(fromId);
    const to = document.getElementById(toId);
    if (!container || !from || !to) {
      setPath(null);
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const fromRect = from.getBoundingClientRect();
    const toRect = to.getBoundingClientRect();

    const x1 = fromRect.right - containerRect.left + margin;
    const y1 = fromRect.top + fromRect.height / 2 - containerRect.top;
    const x2 = toRect.left - containerRect.left - margin;
    const y2 = toRect.top + toRect.height / 2 - containerRect.top;

    if (x2 <= x1) {
      setPath(null);
      return;
    }

    if (Math.abs(y2 - y1) < 1) {
      setPath(`M ${x1} ${y1} L ${x2} ${y2}`);
      return;
    }

    const midX = (x1 + x2) / 2;
    const r = Math.min(radius, midX - x1, x2 - midX, Math.abs(y2 - y1) / 2);
    const dir = y2 > y1 ? 1 : -1;

    setPath(
      `M ${x1} ${y1} ` +
        `L ${midX - r} ${y1} ` +
        `Q ${midX} ${y1} ${midX} ${y1 + r * dir} ` +
        `L ${midX} ${y2 - r * dir} ` +
        `Q ${midX} ${y2} ${midX + r} ${y2} ` +
        `L ${x2} ${y2}`
    );
  }, [containerRef, fromId, toId, margin, radius]);

  // Recompute on every render — cheap, and picks up live drag repositioning
  useLayoutEffect(() => {
    recompute();
  });

  useEffect(() => {
    window.addEventListener("resize", recompute);
    const ro = new ResizeObserver(recompute);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => {
      window.removeEventListener("resize", recompute);
      ro.disconnect();
    };
  }, [recompute, containerRef]);

  if (!path) return null;

  return (
    <svg
      className="hidden sm:block absolute inset-0 pointer-events-none overflow-visible"
      style={{ width: "100%", height: "100%" }}
    >
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}
