import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  const refresh = useCallback(async () => {
    const me = await api('/me');
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (!tokenStore.get()) return;
    refresh()
      .catch(logout)
      .finally(() => setLoading(false));
  }, [refresh, logout]);

  useEffect(() => {
    window.addEventListener('covoit:session-expired', logout);
    return () => window.removeEventListener('covoit:session-expired', logout);
  }, [logout]);

  const startSession = useCallback(
    async ({ token }) => {
      tokenStore.set(token);
      return refresh();
    },
    [refresh],
  );

  const value = useMemo(
    () => ({
      user,
      loading,
      login: (credentials) => api('/auth/login', { method: 'POST', body: credentials }).then(startSession),
      register: (input) => api('/auth/register', { method: 'POST', body: input }).then(startSession),
      logout,
      refresh,
      setUser,
      hasRole: (role) => Boolean(user?.roles.includes(role)),
    }),
    [user, loading, startSession, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}
