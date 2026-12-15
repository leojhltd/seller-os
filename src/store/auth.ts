import { create } from 'zustand';
import { getPermissions, type Role, type PermissionKey, ROLE_LABEL, ROLE_COLOR } from '@/lib/permissions';

export type { Role, PermissionKey };

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
}

interface AuthState {
  token: string | null;
  refreshToken: string | null;
  user: User | null;
  permissions: Set<PermissionKey>;
  _initialized: boolean;
  login: (token: string, user: User, refreshToken?: string) => void;
  setTokens: (token: string, refreshToken: string) => void;
  syncSession: (user: User, permissions?: string[]) => void;
  logout: () => void;
  hydrate: () => void;
  can: (key: PermissionKey) => boolean;
}

const TOKEN_KEY = 'sellersos_token';
const REFRESH_KEY = 'sellersos_refresh';
const USER_KEY = 'sellersos_user';

export { ROLE_LABEL, ROLE_COLOR };

// 同步恢复本地登录态，避免直接访问受保护 URL 时首帧 token 为空被踢到 /login
function loadInitialAuth(): Pick<AuthState, 'token' | 'refreshToken' | 'user' | 'permissions' | '_initialized'> {
  const token = localStorage.getItem(TOKEN_KEY);
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  const userStr = localStorage.getItem(USER_KEY);
  if (token && userStr) {
    try {
      const user = JSON.parse(userStr) as User;
      return { token, refreshToken, user, permissions: getPermissions(user.role), _initialized: true };
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_KEY);
      localStorage.removeItem(USER_KEY);
    }
  }
  return { token: null, refreshToken: null, user: null, permissions: new Set(), _initialized: false };
}

const initialAuth = loadInitialAuth();

export const useAuthStore = create<AuthState>((set, get) => ({
  token: initialAuth.token,
  refreshToken: initialAuth.refreshToken,
  user: initialAuth.user,
  permissions: initialAuth.permissions,
  _initialized: initialAuth._initialized,

  login: (token, user, refreshToken) => {
    const permissions = getPermissions(user.role);
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
    set({ token, refreshToken: refreshToken ?? get().refreshToken, user, permissions });
  },

  setTokens: (token, refreshToken) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(REFRESH_KEY, refreshToken);
    set({ token, refreshToken });
  },

  // 用服务端返回的权限快照覆盖本地按角色推导的结果
  syncSession: (user, permissions) => {
    const perms = permissions
      ? new Set(permissions as PermissionKey[])
      : getPermissions(user.role);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    set({ user, permissions: perms });
  },

  logout: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
    set({ token: null, refreshToken: null, user: null, permissions: new Set() });
  },

  hydrate: () => {
    if (get()._initialized) return;
    const token = localStorage.getItem(TOKEN_KEY);
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    const userStr = localStorage.getItem(USER_KEY);
    if (token && userStr) {
      try {
        const user = JSON.parse(userStr) as User;
        const permissions = getPermissions(user.role);
        set({ token, refreshToken, user, permissions, _initialized: true });
      } catch {
        set({ token: null, refreshToken: null, user: null, permissions: new Set(), _initialized: true });
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(REFRESH_KEY);
        localStorage.removeItem(USER_KEY);
      }
    } else {
      set({ _initialized: true });
    }
  },

  can: (key: PermissionKey) => get().permissions.has(key),
}));
