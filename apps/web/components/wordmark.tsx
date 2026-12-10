/** TECLER "Receipt E" wordmark: both E's are three receipt lines with an amber middle bar. */
export function Wordmark({ size = 28, light = false }: { size?: number; light?: boolean }) {
  const color = light ? "#FFFFFF" : "#0B3B47";
  const capH = size * 0.7;
  const bar = Math.max(2, Math.round(size * 0.13));
  const e = (
    <span
      aria-hidden="true"
      style={{ display: "inline-block", position: "relative", width: size * 0.5, height: capH, margin: `0 ${size * 0.08}px 0 ${size * 0.06}px` }}
    >
      <span style={{ position: "absolute", left: 0, top: 0, width: "100%", height: bar, borderRadius: 2, background: color }} />
      <span style={{ position: "absolute", left: 0, top: (capH - bar) / 2, width: "73%", height: bar, borderRadius: 2, background: "#F0A43A" }} />
      <span style={{ position: "absolute", left: 0, bottom: 0, width: "100%", height: bar, borderRadius: 2, background: color }} />
    </span>
  );
  return (
    <span role="img" aria-label="TECLER" className="font-display" style={{ fontWeight: 700, fontSize: size, lineHeight: 1, color, whiteSpace: "nowrap" }}>
      <span aria-hidden="true">T</span>
      {e}
      <span aria-hidden="true">CL</span>
      {e}
      <span aria-hidden="true">R</span>
    </span>
  );
}
