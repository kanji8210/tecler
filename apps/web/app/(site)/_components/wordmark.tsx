/** TECLER "Receipt E" wordmark: both E's are three receipt lines, the middle one amber (white when it stands on amber). */
export function Wordmark({ tone = "night" }: { tone?: "night" | "day" | "amber" }) {
  const e = <i aria-hidden="true"><b /><b /><b /></i>;
  return (
    <span role="img" aria-label="TECLER" className={`wordmark wordmark-${tone}`}>
      <span aria-hidden="true">T</span>{e}<span aria-hidden="true">CL</span>{e}<span aria-hidden="true">R</span>
    </span>
  );
}
