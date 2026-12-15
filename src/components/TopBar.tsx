import { Menu, Search } from 'lucide-react';
import WorldClock from './WorldClock';
import NotificationBell from './NotificationBell';

export default function TopBar({ title, onMenu }: { title: string; onMenu: () => void }) {
  return (
    <header className="relative z-40 h-16 shrink-0 bg-bg-1/70 backdrop-blur border-b border-border flex items-center justify-between gap-2 px-3 sm:px-6">
      <div className="flex items-center gap-2 sm:gap-4 min-w-0">
        <button
          onClick={onMenu}
          className="md:hidden p-2 -ml-1 rounded-md text-text-secondary hover:text-text-primary hover:bg-bg-3 transition-colors"
          aria-label="打开菜单"
        >
          <Menu size={19} />
        </button>
        <h1 className="text-base sm:text-lg font-semibold text-text-primary truncate">{title}</h1>
        <span className="chip hidden sm:inline-flex">US · Amazon</span>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        <div className="relative hidden lg:block">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
            strokeWidth={1.8}
          />
          <input
            type="text"
            placeholder="搜索 ASIN、关键词、Skill..."
            className="w-72 input pl-9"
          />
        </div>
        <div className="hidden md:block">
          <WorldClock />
        </div>
        <NotificationBell />
      </div>
    </header>
  );
}
