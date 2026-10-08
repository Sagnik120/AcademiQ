"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, tokens } from "@/lib/api";
import type { AuthResponse, Role, User } from "@/lib/types";

type AuthState = {
  user: User | null;
  /** True until the stored session has been checked against the server. */
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: { email: string; password: string; first_name: string; last_name: string; role: Role }) => Promise<User>;
  logout: () => void;
  setUser: (user: User) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export const HOME: Record<Role, string> = { learner: "/learn", educator: "/teach", admin: "/admin" };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!tokens.access && !tokens.refresh) {
        setLoading(false);
        return;
      }
      try {
        const me = await api.get<User>("/auth/me");
        if (!cancelled) setUser(me);
      } catch {
        if (!cancelled) tokens.clear();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The API client fires this when a refresh fails, so every tab drops to signed-out together
  useEffect(() => {
    const onSignedOut = () => {
      setUser(null);
      queryClient.clear();
    };
    window.addEventListener("academiq:signed-out", onSignedOut);
    return () => window.removeEventListener("academiq:signed-out", onSignedOut);
  }, [queryClient]);

  const accept = useCallback(
    (res: AuthResponse) => {
      tokens.set(res.tokens.access_token, res.tokens.refresh_token);
      queryClient.clear();
      setUser(res.user);
      return res.user;
    },
    [queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) => accept(await api.post<AuthResponse>("/auth/login", { email, password }, { auth: false })),
    [accept],
  );

  const register = useCallback(
    async (input: { email: string; password: string; first_name: string; last_name: string; role: Role }) =>
      accept(await api.post<AuthResponse>("/auth/register", input, { auth: false })),
    [accept],
  );

  const logout = useCallback(() => {
    tokens.clear();
    setUser(null);
    queryClient.clear();
    router.push("/");
  }, [queryClient, router]);

  const value = useMemo(() => ({ user, loading, login, register, logout, setUser }), [user, loading, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
