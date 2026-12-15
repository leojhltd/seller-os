import { create } from 'zustand';
import type { SkillScene, DataSource } from '@/types';

interface FilterState {
  scene: SkillScene | 'all';
  platform: string;
  dataSource: DataSource | 'all';
  keyword: string;
  starred: Set<string>;
  recent: string[];
  toggleStar: (id: string) => void;
  setScene: (s: SkillScene | 'all') => void;
  setPlatform: (p: string) => void;
  setDataSource: (d: DataSource | 'all') => void;
  setKeyword: (k: string) => void;
  markUsed: (id: string) => void;
}

export const useStore = create<FilterState>((set) => ({
  scene: 'all',
  platform: 'all',
  dataSource: 'all',
  keyword: '',
  starred: new Set<string>(['sk-001', 'sk-006']),
  recent: ['sk-001', 'sk-003', 'sk-012', 'sk-005', 'sk-007', 'sk-018'],
  toggleStar: (id) =>
    set((s) => {
      const next = new Set(s.starred);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { starred: next };
    }),
  setScene: (scene) => set({ scene }),
  setPlatform: (platform) => set({ platform }),
  setDataSource: (dataSource) => set({ dataSource }),
  setKeyword: (keyword) => set({ keyword }),
  markUsed: (id) =>
    set((s) => ({
      recent: [id, ...s.recent.filter((r) => r !== id)].slice(0, 6),
    })),
}));
