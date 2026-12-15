import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react';

export interface DateRange {
  from: string;
  to: string;
}

const WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function fmt(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parse(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

function monthCells(month: Date) {
  const offset = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7; // 周一为一周起点
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - offset);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

// 快捷区间：今天 / 昨天 / 前 7 天 / 前 30 天 / 近 7 天 / 近 30 天
function quickRanges() {
  const today = new Date();
  const t = fmt(today);
  return [
    { label: '今天', range: { from: t, to: t } },
    { label: '昨天', range: { from: fmt(addDays(today, -1)), to: fmt(addDays(today, -1)) } },
    { label: '前7天', range: { from: fmt(addDays(today, -7)), to: fmt(addDays(today, -1)) } },
    { label: '前30天', range: { from: fmt(addDays(today, -30)), to: fmt(addDays(today, -1)) } },
    { label: '近7天', range: { from: fmt(addDays(today, -6)), to: t } },
    { label: '近30天', range: { from: fmt(addDays(today, -29)), to: t } },
  ];
}

export default function DateRangePicker({
  value,
  onChange,
  align = 'left',
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const [pendingFrom, setPendingFrom] = useState('');
  const [leftMonth, setLeftMonth] = useState(() => {
    const base = value.from ? parse(value.from) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const boxRef = useRef<HTMLDivElement>(null);

  const todayStr = fmt(new Date());
  const quicks = useMemo(quickRanges, []);
  const from = pendingFrom || value.from;
  const to = pendingFrom ? '' : value.to;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  function openPanel() {
    setPendingFrom('');
    const base = value.from ? parse(value.from) : new Date();
    if (value.from) setLeftMonth(new Date(base.getFullYear(), base.getMonth(), 1));
    setOpen(true);
  }

  function pick(day: Date) {
    const ds = fmt(day);
    if (!pendingFrom) {
      setPendingFrom(ds);
      return;
    }
    if (ds < pendingFrom) onChange({ from: ds, to: pendingFrom });
    else onChange({ from: pendingFrom, to: ds });
    setPendingFrom('');
    setOpen(false);
  }

  const display = value.from
    ? `${value.from}${value.to && value.to !== value.from ? ` 至 ${value.to}` : ''}`
    : '';

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPanel())}
        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-bg-3 border text-xs text-left outline-none transition-colors ${
          open ? 'border-amber/60' : 'border-border hover:border-border/80'
        } ${display ? 'text-text-primary' : 'text-text-muted'} min-w-[200px]`}
      >
        <CalendarDays size={13} className="text-text-muted shrink-0" />
        <span className="flex-1 truncate mono">{display || '开始日期 至 结束日期'}</span>
        {display && (
          <span
            role="button"
            title="清除"
            onClick={(e) => {
              e.stopPropagation();
              onChange({ from: '', to: '' });
              setPendingFrom('');
            }}
            className="p-0.5 rounded hover:bg-bg-1 text-text-muted hover:text-rose"
          >
            <X size={11} />
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute top-full mt-2 z-50 rounded-lg border border-border bg-bg-1 shadow-2xl p-3 ${
            align === 'right' ? 'right-0' : 'left-0'
          } w-[calc(100vw-2rem)] sm:w-[600px]`}
        >
          {/* 小屏快捷选项 */}
          <div className="flex flex-wrap gap-1.5 mb-2 sm:hidden">
            {quicks.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  onChange(q.range);
                  setOpen(false);
                }}
                className="px-2 py-1 rounded text-[11px] text-text-secondary bg-bg-3 hover:text-amber"
              >
                {q.label}
              </button>
            ))}
          </div>

          <div className="flex gap-3">
            {/* 快捷区间 */}
            <div className="hidden sm:block w-[104px] shrink-0 border-r border-border pr-2">
              <div className="flex items-center gap-1 px-2 py-1.5 mb-1 rounded bg-bg-3 text-xs text-amber font-medium">
                按天 <ChevronRight size={12} />
              </div>
              {quicks.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => {
                    onChange(q.range);
                    setOpen(false);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded text-xs text-text-secondary hover:text-text-primary hover:bg-bg-3 transition-colors"
                >
                  {q.label}
                </button>
              ))}
            </div>

            {/* 双月日历 */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-4 mb-2 px-1">
                <div className="flex items-center gap-1 shrink-0">
                  <NavBtn onClick={() => setLeftMonth(addMonths(leftMonth, -12))} title="上一年">
                    <ChevronsLeft size={14} />
                  </NavBtn>
                  <NavBtn onClick={() => setLeftMonth(addMonths(leftMonth, -1))} title="上个月">
                    <ChevronLeft size={14} />
                  </NavBtn>
                </div>
                <div className="flex-1 text-center text-xs font-semibold text-text-primary mono">
                  {leftMonth.getFullYear()} 年 {leftMonth.getMonth() + 1} 月
                </div>
                <div className="hidden sm:block flex-1 text-center text-xs font-semibold text-text-primary mono">
                  {addMonths(leftMonth, 1).getFullYear()} 年 {addMonths(leftMonth, 1).getMonth() + 1} 月
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <NavBtn onClick={() => setLeftMonth(addMonths(leftMonth, 1))} title="下个月">
                    <ChevronRight size={14} />
                  </NavBtn>
                  <NavBtn onClick={() => setLeftMonth(addMonths(leftMonth, 12))} title="下一年">
                    <ChevronsRight size={14} />
                  </NavBtn>
                </div>
              </div>

              <div className="flex gap-4">
                <MonthGrid month={leftMonth} from={from} to={to} today={todayStr} onPick={pick} />
                <div className="hidden sm:block flex-1 min-w-0">
                  <MonthGrid
                    month={addMonths(leftMonth, 1)}
                    from={from}
                    to={to}
                    today={todayStr}
                    onPick={pick}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NavBtn({ onClick, title, children }: { onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="p-1 rounded text-text-muted hover:text-amber hover:bg-bg-3 transition-colors"
    >
      {children}
    </button>
  );
}

function MonthGrid({
  month,
  from,
  to,
  today,
  onPick,
}: {
  month: Date;
  from: string;
  to: string;
  today: string;
  onPick: (d: Date) => void;
}) {
  const cells = monthCells(month);
  const monthIndex = month.getMonth();
  return (
    <div className="flex-1 min-w-0">
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {WEEK_LABELS.map((w) => (
          <div key={w} className="text-[10px] text-text-muted py-1">{w}</div>
        ))}
        {cells.map((d, i) => {
          const ds = fmt(d);
          const outside = d.getMonth() !== monthIndex;
          const isFrom = ds === from;
          const isTo = ds === to;
          const inRange = !!from && !!to && ds >= from && ds <= to;
          const isToday = ds === today;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onPick(d)}
              className={`relative h-7 text-[11px] mono transition-colors ${
                isFrom || isTo
                  ? 'bg-amber text-bg font-semibold rounded-full'
                  : inRange
                    ? 'bg-amber/10 text-amber'
                    : outside
                      ? 'text-text-muted/50 hover:text-text-secondary'
                      : 'text-text-secondary hover:text-text-primary hover:bg-bg-3 rounded-full'
              }`}
            >
              <span className={isToday && !isFrom && !isTo ? 'underline decoration-amber/60 underline-offset-2' : ''}>
                {d.getDate()}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
