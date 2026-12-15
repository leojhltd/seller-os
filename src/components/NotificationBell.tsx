import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { dashboardApi, type TodoItem } from '@/lib/api';

const READ_KEY = 'sellersos:notif-read';

// 通知类型 → 目标页面
const TYPE_ROUTE: Record<string, string> = {
  库存: '/inventory',
  广告: '/ads',
  Listing: '/products',
  合规: '/products',
};

const LEVEL_DOT: Record<TodoItem['level'], string> = {
  urgent: 'bg-rose',
  warning: 'bg-amber',
  info: 'bg-sky-400',
};

function itemKey(t: TodoItem): string {
  return `${t.type}|${t.title}`;
}

function loadRead(): string[] {
  try {
    const raw = localStorage.getItem(READ_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

// 顶部通知铃：聚合仪表盘待办，支持未读标记、全部已读与跳转
export default function NotificationBell() {
  const navigate = useNavigate();
  const [items, setItems] = useState<TodoItem[]>([]);
  const [read, setRead] = useState<string[]>(loadRead);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const fetchItems = () => {
    setLoading(true);
    dashboardApi
      .todos('all')
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchItems();
  }, []);

  // 点击外部关闭面板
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

  const readSet = new Set(read);
  const unread = items.filter((t) => !readSet.has(itemKey(t)));

  const persist = (next: string[]) => {
    setRead(next);
    localStorage.setItem(READ_KEY, JSON.stringify(next));
  };

  const markAll = () => {
    const merged = new Set([...read, ...items.map(itemKey)]);
    persist([...merged]);
  };

  const openItem = (item: TodoItem) => {
    const key = itemKey(item);
    if (!readSet.has(key)) persist([...read, key]);
    const route = TYPE_ROUTE[item.type];
    setOpen(false);
    if (route) navigate(route);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={() => {
          setOpen((v) => !v);
          if (!open) fetchItems();
        }}
        className="relative p-2 rounded-md hover:bg-bg-3 transition-colors"
        title={unread.length ? `${unread.length} 条未读通知` : '通知'}
        aria-label="通知"
        aria-expanded={open}
      >
        <Bell size={18} strokeWidth={1.8} className="text-text-secondary" />
        {unread.length > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-0.5 rounded-full bg-rose text-[9px] leading-[15px] text-white text-center">
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 card p-0 overflow-hidden shadow-xl z-50">
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-border">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-text-primary">通知</span>
              <span className="text-[10px] text-text-muted">{unread.length} 条未读</span>
            </div>
            <button
              onClick={markAll}
              disabled={unread.length === 0}
              className="inline-flex items-center gap-1 text-[11px] text-text-muted hover:text-amber disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CheckCheck size={12} /> 全部已读
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {loading && <div className="px-3 py-6 text-center text-[11px] text-text-muted">加载中…</div>}
            {!loading && items.length === 0 && (
              <div className="px-3 py-8 text-center text-[11px] text-text-muted">
                <Inbox size={20} className="mx-auto mb-2 opacity-60" />
                暂无待处理通知
              </div>
            )}
            {!loading &&
              items.map((item) => {
                const isUnread = !readSet.has(itemKey(item));
                return (
                  <button
                    key={itemKey(item)}
                    onClick={() => openItem(item)}
                    className="w-full text-left px-3 py-2.5 border-b border-border/60 last:border-b-0 hover:bg-bg-3 transition-colors"
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                          isUnread ? LEVEL_DOT[item.level] || 'bg-text-muted' : 'bg-border'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="chip text-[9px] px-1.5 py-0 border-border text-text-muted">{item.type}</span>
                          <span
                            className={`text-xs truncate ${
                              isUnread ? 'text-text-primary font-medium' : 'text-text-muted'
                            }`}
                          >
                            {item.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-text-muted mt-0.5 truncate">{item.hint}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
          </div>

          <div className="px-3 py-2 border-t border-border text-[10px] text-text-muted">
            数据来自仪表盘待办，按库存 / 广告 / Listing / 合规聚合
          </div>
        </div>
      )}
    </div>
  );
}
