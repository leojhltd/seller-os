import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Globe } from 'lucide-react';

// 系统顶部世界时钟：欧洲 / 美洲主要站点当地时间，自动适配夏令时
interface Zone {
  label: string;
  site: string;
  tz: string;
}

const GROUPS: { name: string; zones: Zone[] }[] = [
  {
    name: '欧洲',
    zones: [
      { label: '伦敦', site: '英国站', tz: 'Europe/London' },
      { label: '柏林', site: '德国站', tz: 'Europe/Berlin' },
      { label: '巴黎', site: '法国站', tz: 'Europe/Paris' },
      { label: '罗马', site: '意大利站', tz: 'Europe/Rome' },
    ],
  },
  {
    name: '美洲',
    zones: [
      { label: '纽约', site: '美国东部', tz: 'America/New_York' },
      { label: '洛杉矶', site: '美国西部', tz: 'America/Los_Angeles' },
      { label: '多伦多', site: '加拿大站', tz: 'America/Toronto' },
      { label: '圣保罗', site: '巴西站', tz: 'America/Sao_Paulo' },
    ],
  },
];

const timeFmt = new Map<string, Intl.DateTimeFormat>();
const dateFmt = new Map<string, Intl.DateTimeFormat>();
const offsetFmt = new Map<string, Intl.DateTimeFormat>();

function get(map: Map<string, Intl.DateTimeFormat>, tz: string, opts: Intl.DateTimeFormatOptions) {
  let f = map.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('zh-CN', { timeZone: tz, ...opts });
    map.set(tz, f);
  }
  return f;
}

const fmtTime = (tz: string, d: Date) =>
  get(timeFmt, tz, { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const fmtDate = (tz: string, d: Date) =>
  get(dateFmt, tz, { month: '2-digit', day: '2-digit' }).format(d);
const fmtOffset = (tz: string, d: Date) =>
  get(offsetFmt, tz, { timeZoneName: 'shortOffset', hour: '2-digit' })
    .formatToParts(d)
    .find((p) => p.type === 'timeZoneName')?.value ?? '';

export default function WorldClock() {
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 点击外部或 Esc 关闭时区面板
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const euTz = GROUPS[0].zones[1].tz; // 柏林
  const usTz = GROUPS[1].zones[0].tz; // 纽约

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="查看欧洲与美洲主要时区时间"
        className="flex items-center gap-2 h-9 px-2.5 rounded-md bg-bg-3/60 border border-border hover:bg-bg-3 transition-colors"
        title="欧洲 / 美洲主要站点时间"
      >
        <Globe size={15} className="text-text-muted" strokeWidth={1.8} />
        <span className="text-[11px] text-text-muted">欧</span>
        <span className="mono text-xs text-text-primary tabular-nums">{fmtTime(euTz, now)}</span>
        <span className="w-px h-3 bg-border" />
        <span className="text-[11px] text-text-muted">美</span>
        <span className="mono text-xs text-text-primary tabular-nums">{fmtTime(usTz, now)}</span>
        <ChevronDown
          size={12}
          className={`text-text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-[320px] max-h-[calc(100vh-5.5rem)] overflow-y-auto card p-3 shadow-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-text-primary">主要时区时间</span>
            <span className="text-[10px] text-text-muted">自动适配夏令时</span>
          </div>

          {GROUPS.map((group) => (
            <div key={group.name} className="mt-2 first:mt-0">
              <div className="text-[10px] text-text-muted uppercase tracking-wider mb-1.5">
                {group.name}
              </div>
              <div className="space-y-0.5">
                {group.zones.map((z) => (
                  <div
                    key={z.tz}
                    className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-bg-3/50"
                  >
                    <span className="text-xs text-text-primary w-12 shrink-0">{z.label}</span>
                    <span className="text-[10px] text-text-muted shrink-0">{z.site}</span>
                    <span className="ml-auto mono text-xs text-text-secondary tabular-nums">
                      {fmtDate(z.tz, now)} {fmtTime(z.tz, now)}
                    </span>
                    <span className="w-12 text-right text-[10px] text-text-muted">
                      {fmtOffset(z.tz, now)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="mt-2.5 pt-2 border-t border-border flex items-center justify-between text-[10px] text-text-muted">
            <span>北京时间</span>
            <span className="mono tabular-nums">{fmtTime('Asia/Shanghai', now)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
