import type { ProductId } from "../_lib/shop";

/** Bars of a printed barcode, drawn around the point where the beam crosses. */
function Barcode({ x, y, w }: { x: number; y: number; w: number }) {
  const bars = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3];
  const unit = (w - 10) / bars.reduce((a, b) => a + b + 1, 0);
  let at = x + 5;
  return (
    <g>
      <rect x={x} y={y - 21} width={w} height="42" rx="2" fill="#fff" />
      {bars.map((b, i) => {
        const left = at;
        at += (b + 1) * unit;
        return <rect key={i} x={left} y={y - 16} width={b * unit} height="32" fill="#13262b" />;
      })}
    </g>
  );
}

/** Each pack is 300 tall, stands on the bottom edge, and has its barcode 62 up from it. */
export function Goods({ id }: { id: ProductId }) {
  if (id === "unga") {
    return (
      <svg viewBox="0 0 176 300" aria-hidden="true">
        <path d="M14 58Q12 180 8 294Q88 303 168 294Q164 180 162 58Z" fill="#f3ead6" />
        <path d="M132 58Q134 180 130 297Q152 297 168 294Q164 180 162 58Z" fill="#d9ccb0" />
        <path d="M14 58Q12 90 11.500 122Q88 130 164.500 122Q163 90 162 58Z" fill="#c8402b" />
        <path d="M132 58Q133 92 133 126Q150 125 164.500 122Q163 90 162 58Z" fill="#a22f1e" />
        <path d="M14 58L22 30H154L162 58Z" fill="#fbf5e6" />
        <path d="M14 58L22 30H154L162 58" fill="none" stroke="#d9ccb0" strokeWidth="2" />
        <path d="M22 30L30 14H146L154 30Z" fill="#e6dbc1" />
        <path d="M40 22H136" stroke="#c7b893" strokeWidth="2" strokeDasharray="7 5" />
        <text x="73" y="104" textAnchor="middle" className="pack-name" fontSize="35" fill="#fff">UNGA</text>
        <g transform="translate(64 172) rotate(24)">
          <path d="M-15 34Q-32 4 -8 -18Q-12 10 0 40Z" fill="#6f8f3a" />
          <path d="M15 34Q32 4 8 -18Q12 10 0 40Z" fill="#567329" />
          <ellipse cy="-4" rx="13" ry="33" fill="#f0a43a" />
          {[-28, -20, -12, -4, 4, 12, 20].map((y) => <path key={y} d={`M-11 ${y}Q0 ${y + 5} 11 ${y}`} stroke="#c97f1d" strokeWidth="1.600" fill="none" />)}
          <path d="M-4 -34V24M4 -34V24" stroke="#c97f1d" strokeWidth="1.600" />
        </g>
        <text x="113" y="146" textAnchor="middle" className="pack-name" fontSize="17" fill="#13262b">2 kg</text>
        <Barcode x={30} y={238} w={84} />
        <path d="M20 64Q18 180 15 288" stroke="#fff" strokeWidth="4" fill="none" opacity=".55" />
      </svg>
    );
  }
  if (id === "milk") {
    return (
      <svg viewBox="0 0 104 300" aria-hidden="true">
        <path d="M8 142H76V298H8Z" fill="#fdfefe" />
        <path d="M76 142L98 134V290L76 298Z" fill="#b9d3dc" />
        <path d="M8 142L20 104H86L76 142Z" fill="#e4eff2" />
        <path d="M76 142L86 104L98 134Z" fill="#9dbfca" />
        <path d="M20 90H86V106H20Z" fill="#f7fbfc" />
        <path d="M20 98H86" stroke="#b9d3dc" strokeWidth="2" />
        <path d="M8 186Q26 172 42 186T76 184V212H8Z" fill="#2f7fa8" />
        <path d="M76 184Q88 176 98 180V204L76 212Z" fill="#22617f" />
        <text x="42" y="168" textAnchor="middle" className="pack-name" fontSize="22" fill="#22617f">MILK</text>
        <text x="42" y="205" textAnchor="middle" className="pack-name" fontSize="12" fill="#fff">500 ml</text>
        <Barcode x={14} y={238} w={56} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 134 300" aria-hidden="true">
      <path d="M8 116Q4 210 10 292Q66 303 124 292Q130 210 126 116Q66 106 8 116Z" fill="#2f8f83" />
      <path d="M100 111Q106 210 100 297Q114 295 124 292Q130 210 126 116Q113 113 100 111Z" fill="#236f66" />
      <path d="M8 116L16 96Q66 88 118 96L126 116Q66 106 8 116Z" fill="#41a99b" />
      <path d="M18 104Q66 96 116 104" stroke="#236f66" strokeWidth="2" strokeDasharray="4 4" fill="none" />
      <text x="54" y="152" textAnchor="middle" className="pack-name" fontSize="25" fill="#fff">SUGAR</text>
      <path d="M24 194Q28 168 54 166Q80 168 86 194Z" fill="#fff" />
      <path d="M54 166Q80 168 86 194H62Q66 178 54 166Z" fill="#d5ebe8" />
      <text x="54" y="211" textAnchor="middle" className="pack-name" fontSize="13" fill="#fff">2 kg</text>
      <Barcode x={20} y={238} w={70} />
    </svg>
  );
}
