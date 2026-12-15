import type { KPIDelta } from '@/types';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

interface Props {
  label: string;
  kpi: KPIDelta;
  formatter?: (v: number) => string;
  inverted?: boolean; // 某些指标（如 ACOS）下降是好事
}

export default function KpiCard({ label, kpi, formatter, inverted }: Props) {
  const up = inverted ? kpi.delta < 0 : kpi.delta >= 0;
  const color = up ? 'text-emerald' : 'text-rose';
  const Arrow = up ? ArrowUpRight : ArrowDownRight;
  const display = formatter ? formatter(kpi.value) : kpi.value.toFixed(1);

  return (
    <div className="card p-5 card-hover fade-in-up">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-secondary uppercase tracking-wider">
          {label}
        </span>
        <div className={`flex items-center gap-0.5 text-xs font-mono ${color}`}>
          <Arrow size={14} strokeWidth={2.2} />
          <span>{kpi.delta > 0 ? '+' : ''}{kpi.delta.toFixed(1)}%</span>
        </div>
      </div>
      <div className="mt-3 mono text-3xl font-semibold text-text-primary tracking-tight">
        {display}
      </div>
      <div className="mt-1 text-xs text-text-muted font-mono">过去 24 小时 · 对比前一天</div>
    </div>
  );
}
