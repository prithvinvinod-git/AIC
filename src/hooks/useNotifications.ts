"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { api } from "@/lib/clientApi";
import { playBeep, soundEnabled } from "@/lib/soundPref";
import type { Notification } from "@/lib/types";

export interface NotificationItem extends Notification {
  id: string;
}

const POLL_INTERVAL_MS = 15_000;

/**
 * Live view of the current user's notifications, refreshed from our own
 * `/api/notifications` route every 15s (while the tab is visible) and on window
 * focus / tab switch, plus after marking items read.
 *
 * Deliberately uses the same-origin REST endpoint rather than a client-side
 * Firestore `onSnapshot` `Listen` stream: browser ad-blockers / privacy shields
 * routinely block `firestore.googleapis.com/.../Listen/channel`, which produced
 * endless `WebChannelConnection RPC 'Listen' stream transport errored` console
 * errors. Going through `/api/notifications` also enforces server-side auth and
 * active-account checks and respects the offline cache layer.
 *
 * `onNew` fires with genuinely-new notifications whenever they arrive while the
 * tab is visible — driving the beep and in-app toast/banner alerts.
 */
export function useNotifications(onNew?: (items: NotificationItem[]) => void) {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [unread, setUnread] = useState(0);
  const seenIds = useRef<Set<string> | null>(null);
  const onNewRef = useRef(onNew);

  useEffect(() => {
    onNewRef.current = onNew;
  });

  const refresh = useCallback(async (allowNotify: boolean) => {
    const res = await api<{ notifications: Notification[]; unread: number }>(
      "/api/notifications",
      {},
      { force: true }
    );
    const list: NotificationItem[] = (res.notifications || []).map((n, i) => ({
      ...n,
      id: n.id || String(i),
    }));
    const ids = new Set(list.map((n) => n.id));
    const initialized = seenIds.current !== null;
    if (allowNotify && initialized) {
      const known = seenIds.current!;
      const fresh = list.filter((n) => !known.has(n.id));
      if (fresh.length > 0 && !document.hidden) {
        if (soundEnabled()) playBeep();
        onNewRef.current?.(fresh);
      }
    }
    seenIds.current = ids;
    setItems(list);
    setUnread(res.unread ?? list.filter((n) => !n.isRead).length);
  }, []);

  useEffect(() => {
    if (!user) {
      setItems(null);
      setUnread(0);
      seenIds.current = null;
      return;
    }

    seenIds.current = null;
    let stopped = false;

    const run = (allowNotify: boolean) => {
      if (stopped) return;
      refresh(allowNotify).catch(() => {
        if (stopped) return;
        // Keep existing list on transient errors; only settle to [] if empty.
        setItems((prev) => prev ?? []);
      });
    };

    run(true);
    const timer = setInterval(() => {
      if (!document.hidden) run(true);
    }, POLL_INTERVAL_MS);

    const onWake = () => {
      if (!document.hidden) run(true);
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);

    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [user, refresh]);

  const markRead = async (id: string) => {
    setItems((prev) => prev?.map((n) => (n.id === id ? { ...n, isRead: true } : n)) ?? prev);
    setUnread((u) => Math.max(0, u - 1));
    try {
      await api("/api/notifications", { method: "POST", body: JSON.stringify({ id }) });
    } catch {
      // Optimistic update stands; the server write is idempotent.
    }
  };

  const markAllRead = async () => {
    setItems((prev) => prev?.map((n) => ({ ...n, isRead: true })) ?? prev);
    setUnread(0);
    try {
      await api("/api/notifications", { method: "POST", body: JSON.stringify({}) });
    } catch {
      // Optimistic update stands.
    }
  };

  return { items, unread, markRead, markAllRead };
}
