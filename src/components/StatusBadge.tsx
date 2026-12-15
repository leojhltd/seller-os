interface Props {
  status: 'active' | 'inactive' | 'suppressed' | 'enabled' | 'paused' | 'archived' | string;
}

const MAP: Record<Props['status'], { text: string; cls: string }> = {
  active: { text: '在售', cls: 'bg-emerald/15 text-emerald border-emerald/30' },
  enabled: { text: '启用', cls: 'bg-emerald/15 text-emerald border-emerald/30' },
  inactive: { text: '停售', cls: 'bg-text-dim/20 text-text-muted border-border' },
  paused: { text: '已暂停', cls: 'bg-amber/15 text-amber border-amber/30' },
  suppressed: { text: '抑制', cls: 'bg-rose/15 text-rose border-rose/30' },
  archived: { text: '已归档', cls: 'bg-text-dim/20 text-text-muted border-border' },
};

export default function StatusBadge({ status }: Props) {
  const s = MAP[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border font-medium ${s.cls}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {s.text}
    </span>
  );
}
