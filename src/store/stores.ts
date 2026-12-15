import { create } from 'zustand';
import { storesApi, type StoreItem } from '@/lib/api';

const KEY = 'sellersos_store';

interface StoresState {
  stores: StoreItem[];
  currentStoreId: string | null;
  loading: boolean;
  ready: boolean;
  load: () => Promise<void>;
  switchStore: (id: string) => void;
  reset: () => void;
}

export const useStoresStore = create<StoresState>((set, get) => ({
  stores: [],
  currentStoreId: localStorage.getItem(KEY),
  loading: false,
  ready: false,

  load: async () => {
    set({ loading: true });
    try {
      const list = await storesApi.mine();
      const saved = get().currentStoreId;
      const id = saved && list.some((s) => s.id === saved) ? saved : list[0]?.id ?? null;
      if (id) localStorage.setItem(KEY, id);
      else localStorage.removeItem(KEY);
      set({ stores: list, currentStoreId: id, ready: true });
    } catch {
      set({ stores: [], ready: true });
    } finally {
      set({ loading: false });
    }
  },

  // 切换店铺后整站重新挂载，确保所有页面按新店铺重新拉取数据
  switchStore: (id) => {
    localStorage.setItem(KEY, id);
    set({ currentStoreId: id });
    window.location.reload();
  },

  // 登出时清空店铺上下文，避免下一个账号沿用旧店铺
  reset: () => {
    localStorage.removeItem(KEY);
    set({ stores: [], currentStoreId: null, ready: false, loading: false });
  },
}));
