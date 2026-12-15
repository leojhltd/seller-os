import { useEffect, useState } from 'react';
import ProfitWaterfall from '@/components/ProfitWaterfall';
import { fmtCurrency } from '@/utils/format';
import { profitApi } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

export default function Profit() {
  const canPnl = useAuthStore((s) => s.can)('profit:pnl');
  const [price, setPrice] = useState(89.99);
  const [landed, setLanded] = useState(22.5);
  const [weight, setWeight] = useState(10);
  const [length, setLength] = useState(18);

  const [calc, setCalc] = useState<any>(null);
  const [pnlData, setPnlData] = useState<any[]>([]);

  // 实时调用后端计算器
  useEffect(() => {
    const id = setTimeout(() => {
      profitApi.calculate({ price, landed, weight }).then(setCalc).catch(() => setCalc(null));
    }, 150);
    return () => clearTimeout(id);
  }, [price, landed, weight]);

  useEffect(() => {
    if (!canPnl) return;
    profitApi.pnl().then(setPnlData).catch(() => setPnlData([]));
  }, [canPnl]);

  const grossProfit = calc?.grossProfit ?? 0;
  const margin = calc?.margin ?? 0;
  const waterfallRows = calc?.breakdown ?? [
    { label: '售价', value: price, positive: true },
    { label: '采购+头程', value: -landed, positive: false },
  ];

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div>
        <h2 className="text-xl font-semibold text-text-primary">利润分析</h2>
        <p className="text-xs text-text-muted mt-1">费用计算器 · P&L 报表</p>
      </div>

      <section className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <div className="card p-5 xl:col-span-2">
          <h3 className="section-title mb-4">FBA 利润计算器</h3>
          <div className="space-y-3">
            <Field label="售价 (USD)">
              <input type="number" value={price} onChange={(e) => setPrice(+e.target.value)} className="input" />
            </Field>
            <Field label="采购 + 头程 单件 (USD)">
              <input type="number" value={landed} onChange={(e) => setLanded(+e.target.value)} className="input" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="重量 (lb)">
                <input type="number" value={weight} onChange={(e) => setWeight(+e.target.value)} className="input" />
              </Field>
              <Field label="最长边 (inch)">
                <input type="number" value={length} onChange={(e) => setLength(+e.target.value)} className="input" />
              </Field>
            </div>
            <div className="pt-3 border-t border-border space-y-1.5 text-xs">
              {(calc?.breakdown ?? []).map((r: any, i: number) => (
                <Row key={i} label={r.label} value={r.value} />
              ))}
              {calc && (
                <>
                  <Row label="合计费用" value={calc.totalFees} bold />
                  <div className="pt-2 border-t border-border mt-2 flex items-center justify-between">
                    <span className="text-amber font-semibold text-sm">单件毛利</span>
                    <span className={`mono text-xl font-bold ${grossProfit >= 0 ? 'text-emerald' : 'text-rose'}`}>
                      ${grossProfit.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-secondary">毛利率</span>
                    <span className={`mono font-semibold ${margin >= 20 ? 'text-emerald' : 'text-amber'}`}>
                      {margin.toFixed(1)}%
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="xl:col-span-3">
          <ProfitWaterfall
            rows={waterfallRows.map((r: any) => ({
              label: r.label,
              value: r.value,
              color: r.positive === false ? '#64748B' : undefined,
            }))}
          />
        </div>
      </section>

      {canPnl && (
      <section className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="section-title">月度 P&L 报表 · US 站点</h3>
          <span className="text-[11px] text-text-muted">自动合并 SP-API + 人工录入</span>
        </div>
        <div className="table-scroll">
        <table className="w-full text-sm min-w-[720px]">
          <thead>
            <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
              <th className="px-3 py-2.5 text-left font-medium">月份</th>
              <th className="px-3 py-2.5 text-right font-medium">收入</th>
              <th className="px-3 py-2.5 text-right font-medium">COGS</th>
              <th className="px-3 py-2.5 text-right font-medium">广告费</th>
              <th className="px-3 py-2.5 text-right font-medium">物流费</th>
              <th className="px-3 py-2.5 text-right font-medium">其他</th>
              <th className="px-3 py-2.5 text-right font-medium">净利润</th>
              <th className="px-3 py-2.5 text-right font-medium">净利率</th>
            </tr>
          </thead>
          <tbody>
            {pnlData.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-xs text-text-muted">暂无 P&L 数据</td>
              </tr>
            )}
            {pnlData.map((row: any) => {
              const net = row.profit ?? (row.revenue - row.cogs - row.ads - row.logistics - (row.other ?? 3200));
              const netMargin = (net / row.revenue) * 100;
              return (
                <tr key={row.month} className="border-b border-border/60 hover:bg-bg-3/40">
                  <td className="px-3 py-2.5 mono text-text-secondary">{row.month}</td>
                  <td className="px-3 py-2.5 text-right mono text-text-primary">{fmtCurrency(row.revenue)}</td>
                  <td className="px-3 py-2.5 text-right mono text-text-muted">-{fmtCurrency(row.cogs)}</td>
                  <td className="px-3 py-2.5 text-right mono text-amber">-{fmtCurrency(row.ads)}</td>
                  <td className="px-3 py-2.5 text-right mono text-text-muted">-{fmtCurrency(row.logistics)}</td>
                  <td className="px-3 py-2.5 text-right mono text-text-muted">-{fmtCurrency(row.other ?? 3200)}</td>
                  <td className={`px-3 py-2.5 text-right mono font-semibold ${net >= 0 ? 'text-emerald' : 'text-rose'}`}>
                    {fmtCurrency(net)}
                  </td>
                  <td className={`px-3 py-2.5 text-right mono font-semibold ${netMargin >= 30 ? 'text-emerald' : 'text-amber'}`}>
                    {netMargin.toFixed(1)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </section>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: any }) {
  return (
    <div>
      <label className="text-[11px] text-text-muted font-medium uppercase tracking-wider">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}
function Row({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={bold ? 'text-text-primary font-medium' : 'text-text-secondary'}>{label}</span>
      <span className={`mono ${bold ? 'text-text-primary font-semibold' : 'text-text-secondary'}`}>${value.toFixed(2)}</span>
    </div>
  );
}
