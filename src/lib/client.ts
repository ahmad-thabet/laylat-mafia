"use client";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  opts: { method?: string; token?: string | null; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiClientError(0, "NETWORK", "Network error");
  }
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new ApiClientError(res.status, j?.error?.code ?? "INTERNAL", j?.error?.message ?? "Request failed");
  }
  return (await res.json()) as T;
}

export const stKey = (code: string) => `mafia:${code}:st`;
export const playerKey = (code: string) => `mafia:${code}:player`;
export const rolePresetKey = "mafia:role-preset";
export const profileKey = "mafia:profile";
export const profileOptOutKey = "mafia:profile-optout";
export const recoveryPendingKey = "mafia:recovery-pending";

export function readToken(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function writeToken(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: session will not survive a refresh */
  }
}
export function clearToken(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

export const STALE_GAME_MS = 10_000;

/** Bound reads so a broken Wi-Fi link doesn't keep a live status indefinitely. */
export async function pollFetch(input: string, init: RequestInit = {}) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 4500);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Poll a versioned endpoint every 2.5 s. The last seen version is sent as ?v=,
 * the server answers 304 when nothing changed and we keep the cached data.
 * Polling pauses in hidden tabs and refetches immediately on focus/visibility.
 */
export function usePolled<T extends { version: number }>(url: string | null, token: string | null) {
  const cache = useRef<T | null>(null);
  const [lastSuccessAt, setLastSuccessAt] = useState<number | null>(null);
  const swr = useSWR<T>(
    url && token ? [url, token] : null,
    async ([u, t]: [string, string]) => {
      const v = cache.current?.version;
      const res = await pollFetch(v !== undefined ? `${u}?v=${v}` : u, {
        headers: { Authorization: `Bearer ${t}` },
        cache: "no-store",
      });
      if (res.status === 304 && cache.current) {
        setLastSuccessAt(Date.now());
        return cache.current;
      }
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new ApiClientError(res.status, j?.error?.code ?? "INTERNAL", j?.error?.message ?? "Request failed");
      }
      const data = (await res.json()) as T;
      cache.current = data;
      setLastSuccessAt(Date.now());
      return data;
    },
    {
      refreshInterval: 2500,
      refreshWhenHidden: false,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      dedupingInterval: 500,
      errorRetryInterval: 2500,
      shouldRetryOnError: (e) => !(e instanceof ApiClientError && e.status === 401),
    },
  );
  const { mutate } = swr;
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void mutate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [mutate]);
  return { ...swr, lastSuccessAt };
}
