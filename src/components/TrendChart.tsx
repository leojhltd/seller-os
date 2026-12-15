import type { TrendPoint } from '@/types';
import { fmtCurrency } from '@/utils/format';

interface Props {
  data: TrendPoint[];
  height?: number;
}

export default function TrendChart({ data, height = 240 }: Props) {
  const width = 800;
  const pad = { l: 48, r: 24, t: 20, b: 32 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;

  const maxSales = Math.max(...data.map((d) => d.sales)) * 1.1;
  const maxSpend = Math.max(...data.map((d) => d.spend)) * 1.3;

  const x = (i: number) => pad.l + (i / (data.length - 1)) * innerW;
  const ySales = (v: number) => pad.t + innerH - (v / maxSales) * innerH;
  const ySpend = (v: number) => pad.t + innerH - (v / maxSpend) * innerH;

  const salesPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${ySales(d.sales)}`).join(' ');
  const spendPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${ySpend(d.spend)}`).join(' ');
  const salesArea = `${salesPath} L${x(data.length - 1)},${pad.t + innerH} L${x(0)},${pad.t + innerH} Z`;

  // 仅显示部分 x 轴标签
  const labelIdx = data.map((_, i) => i).filter((i) => i % 5 === 0 || i === data.length - 1);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
      {/* 网格线 */}
      {[0, 0.25, 0.5, 0.75, 1].map((p, i) => (
        <line
          key={i}
          x1={pad.l}
          x2={width - pad.r}
          y1={pad.t + innerH * p}
          y2={pad.t + innerH * p}
          stroke="#1E2A3A"
          strokeWidth={1}
        />
      ))}
      {/* Y 轴刻度 */}
      {[0, 0.5, 1].map((p, i) => (
        <text
          key={i}
          x={pad.l - 8}
          y={pad.t + innerH * (1 - p) + 4}
          fill="#64748B"
          fontSize={10}
          textAnchor="end"
          fontFamily="JetBrains Mono"
        >
          {fmtCurrency(maxSales * p)}
        </text>
      ))}
      {/* 面积 */}
      <path d={salesArea} fill="url(#salesGrad)" opacity={0.3} />
      <defs>
        <linearGradient id="salesGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity={0.5} />
          <stop offset="100%" stopColor="#F59E0B" stopOpacity={0} />
        </linearGradient>
      </defs>
      {/* 销售线 */}
      <path
        d={salesPath}
        fill="none"
        stroke="#F59E0B"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="chart-line"
      />
      {/* 广告支出 */}
      <path
        d={spendPath}
        fill="none"
        stroke="#64748B"
        strokeWidth={1.8}
        strokeDasharray="4 3"
        strokeLinecap="round"
      />
      {/* X 轴标签 */}
      {labelIdx.map((i) => (
        <text
          key={i}
          x={x(i)}
          y={height - 10}
          fill="#64748B"
          fontSize={10}
          textAnchor="middle"
          fontFamily="JetBrains Mono"
        >
          {data[i].date}
        </text>
      ))}
      {/* 图例 */}
      <g transform={`translate(${width - pad.r - 140}, ${pad.t - 8})`}>
        <rect x={0} y={0} width={12} height={2} fill="#F59E0B" />
        <text x={16} y={4} fill="#94A3B8" fontSize={10} fontFamily="Noto Sans SC">销售额</text>
        <rect x={72} y={1} width={12} height={0} stroke="#64748B" strokeDasharray="4 3" strokeWidth={2} />
        <text x={88} y={4} fill="#94A3B8" fontSize={10} fontFamily="Noto Sans SC">广告费</text>
      </g>
    </svg>
  );
}
