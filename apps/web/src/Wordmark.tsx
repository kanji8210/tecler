/** TECLER "Receipt E" wordmark: both E's drawn as three receipt lines, amber middle line. */
export function Wordmark({ size = 28, color = "#0B3B47" }: { size?: number; color?: string }) {
  const capH = size * 0.7;
  const bar = Math.max(2, Math.round(size * 0.13));
  const E = (
    <span style={{ display: "inline-block", position: "relative", width: size * 0.5, height: capH, margin: `0 ${size * 0.08}px 0 ${size * 0.06}px` }}>
      <span style={{ position: "absolute", left: 0, top: 0, width: "100%", height: bar, borderRadius: 2, background: color }} />
      <span style={{ position: "absolute", left: 0, top: (capH - bar) / 2, width: "73%", height: bar, borderRadius: 2, background: "#F0A43A" }} />
      <span style={{ position: "absolute", left: 0, bottom: 0, width: "100%", height: bar, borderRadius: 2, background: color }} />
    </span>
  );
  return (
    <span aria-label="TECLER" role="img" style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif", fontWeight: 700, fontSize: size, lineHeight: 1, color, whiteSpace: "nowrap" }}>
      T{E}CL{E}R
    </span>
  );
}
