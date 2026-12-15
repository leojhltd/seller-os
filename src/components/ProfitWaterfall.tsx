interface Row {
  label: string;
  value: number; // 正数=盈利, 负数=成本
  color?: string;
}

interface Props {
  rows: Row[];
  totalLabel?: string;
}

export default function ProfitWaterfall({ rows, totalLabel = '单件毛利' }: Props) {
  // 计算累计
  let cumulative = 0;
  const segments = rows.map((r) => {
    const start = cumulative;
    cumulative += r.value;
    return { ...r, start, end: cumulative };
  });

  const minStart = Math.min(...segments.map((s) => s.start), 0);
  const maxEnd = Math.max(...segments.map((s) => s.end), 0);
  const range = maxEnd - minStart || 1;
  const W = 520;
  const H = 200;
  const pad = 30;
  const zeroY = pad + H - pad - ((0 - minStart) / range) * (H - 2 * pad);

  const colW = (W - 2 * pad) / segments.length;

  return (
    <div className="card p-5">
      <div className="text-xs text-text-secondary mb-3">利润瀑布图</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {/* zero line */}
        <line x1={pad} x2={W - pad} y1={zeroY} y2={zeroY} stroke="#2A3749" strokeDasharray="3 3" />
        {segments.map((s, i) => {
          const x = pad + i * colW + colW * 0.15;
          const bw = colW * 0.7;
          const top = Math.min(s.start, s.end);
          const bot = Math.max(s.start, s.end);
          const yTop = pad + H - pad - ((top - minStart) / range) * (H - 2 * pad);
          const yBot = pad + H - pad - ((bot - minStart) / range) * (H - 2 * pad);
          const positive = s.value >= 0;
          const fill = positive ? '#10B981' : '#EF4444';
          return (
            <g key={i}>
              <rect
                x={x}
                y={yTop}
                width={bw}
                height={Math.max(yBot - yTop, 1)}
                fill={s.color || fill}
                opacity={0.85}
                rx={2}
              />
              <text
                x={x + bw / 2}
                y={yTop - 4}
                textAnchor="middle"
                fontSize={10}
                fill="#F1F5F9"
                fontFamily="JetBrains Mono"
              >
                {positive ? '+' : ''}${s.value.toFixed(2)}
              </text>
              <text
                x={x + bw / 2}
                y={H - 10}
                textAnchor="middle"
                fontSize={10}
                fill="#94A3B8"
                fontFamily="Noto Sans SC"
              >
                {s.label}
              </text>
            </g>
          );
        })}
        {/* 总毛利 */}
        <g>
          <line
            x1={pad}
            x2={W - pad}
            y1={zeroY - 30}
            y2={zeroY - 30}
            stroke="#F59E0B"
            strokeWidth={1.5}
            strokeDasharray="2 2"
          />
          <text x={pad} y={zeroY - 36} fontSize={11} fill="#F59E0B" fontFamily="JetBrains Mono">
            {totalLabel}: ${cumulative.toFixed(2)}
          </text>
        </g>
      </svg>
    </div>
  );
}
