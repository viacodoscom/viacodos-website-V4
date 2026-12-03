"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  ExternalLink,
  RefreshCw,
} from "lucide-react";

export interface PortalNotificationItem {
  id: string;
  recipientRole: "ADMIN" | "CLIENT" | "ENGINEER";
  recipientId: string;
  category: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

const CATEGORY_STYLES: Record<string, string> = {
  PIPELINE: "bg-sky-50 text-sky-800 border-sky-200",
  INTERVIEW: "bg-indigo-50 text-indigo-800 border-indigo-200",
  MEETING: "bg-violet-50 text-violet-800 border-violet-200",
  AGREEMENT: "bg-amber-50 text-amber-800 border-amber-200",
  PAYMENT: "bg-emerald-50 text-emerald-800 border-emerald-200",
  TASK: "bg-cyan-50 text-cyan-800 border-cyan-200",
  ENGAGEMENT: "bg-teal-50 text-teal-800 border-teal-200",
  SYSTEM: "bg-slate-100 text-slate-700 border-slate-200",
};

function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function PortalNotificationsPanel({
  scope,
  variant = "light",
}: {
  scope: "admin" | "client" | "engineer";
  variant?: "light" | "dark";
}) {
  const [notifications, setNotifications] = useState<PortalNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch(`/api/notifications?scope=${scope}&limit=40`, {
        cache: "no-store",
        credentials: "include",
      });
      if (res.status === 401) {
        const pathname = window.location.pathname;
        // Never wipe session cookies or force-reload inside active live meeting / interview rooms
        if (
          pathname.startsWith("/meeting/") ||
          pathname.startsWith("/admin/meeting/") ||
          pathname.startsWith("/engineer/meeting/") ||
          pathname.startsWith("/interview/")
        ) {
          setNotifications([]);
          setUnreadCount(0);
          return;
        }
        // Session expired (30-day timeout) — automatically clear cookie and log out
        const logoutUrl =
          scope === "admin"
            ? "/api/admin/auth/logout"
            : scope === "engineer"
              ? "/api/engineer/auth/logout"
              : "/api/portal/auth/logout";
        const loginUrl =
          scope === "admin"
            ? "/admin/login"
            : scope === "engineer"
              ? "/engineer/login"
              : "/portal/login";
        try {
          await fetch(logoutUrl, { method: "POST", credentials: "include" });
        } catch {
          // Ignore cleanup errors
        }
        if (
          (scope === "admin" && pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")) ||
          (scope === "client" && pathname.startsWith("/portal") && !pathname.startsWith("/portal/login")) ||
          (scope === "engineer" && pathname.startsWith("/engineer") && !pathname.startsWith("/engineer/login"))
        ) {
          window.location.href = loginUrl;
        } else {
          window.location.reload();
        }
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications?: PortalNotificationItem[];
        unreadCount?: number;
      };
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnreadCount(Number(data.unreadCount ?? 0));
    } catch {
      // Ignore transient network errors during background poll
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void loadNotifications();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadNotifications();
    }, 60000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  async function markOneRead(notificationId: string) {
    setUpdating(true);
    try {
      const res = await fetch(`/api/notifications?scope=${scope}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, notificationId }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: PortalNotificationItem[];
          unreadCount?: number;
        };
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnreadCount(Number(data.unreadCount ?? 0));
      }
    } finally {
      setUpdating(false);
    }
  }

  async function markAllRead() {
    if (unreadCount === 0) return;
    setUpdating(true);
    try {
      const res = await fetch(`/api/notifications?scope=${scope}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, markAllRead: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: PortalNotificationItem[];
          unreadCount?: number;
        };
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setUnreadCount(Number(data.unreadCount ?? 0));
      }
    } finally {
      setUpdating(false);
    }
  }

  const scopeLabel =
    scope === "admin"
      ? "Management Notifications"
      : scope === "client"
        ? "Client Notifications"
        : "Engineer Notifications";

  const isDark = variant === "dark";

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (!open) void loadNotifications();
        }}
        aria-label={`${scopeLabel}${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        title={scopeLabel}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full transition cursor-pointer ${
          isDark
            ? "text-white hover:bg-white/10"
            : "text-[#0A192F] hover:bg-slate-100"
        }`}
      >
        <Bell className="h-5 w-5" strokeWidth={2.1} />
        {unreadCount > 0 && (
          <span
            className={`absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white shadow-sm ring-2 ${
              isDark ? "ring-[#0A192F]" : "ring-white"
            }`}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={scopeLabel}
          className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl z-[9999] overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#0A192F]">{scopeLabel}</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  disabled={updating}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-sky-50 disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadNotifications()}
                disabled={loading}
                aria-label="Refresh notifications"
                className="rounded-md p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                No notifications yet.
              </div>
            ) : (
              notifications.map((item) => {
                const pillStyle =
                  CATEGORY_STYLES[item.category] ?? CATEGORY_STYLES.SYSTEM;
                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3 transition ${
                      item.isRead ? "bg-white" : "bg-sky-50/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!item.isRead && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-red-600"
                              title="Unread"
                            />
                          )}
                          <span
                            className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase ${pillStyle}`}
                          >
                            {item.category}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatNotificationTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-[#0A192F] leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-600 leading-relaxed whitespace-normal">
                          {item.message}
                        </p>
                      </div>
                    </div>

                    {(item.linkUrl || !item.isRead) && (
                      <div className="mt-2 flex items-center justify-end gap-2">
                        {!item.isRead && (
                          <button
                            type="button"
                            onClick={() => void markOneRead(item.id)}
                            disabled={updating}
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Mark read
                          </button>
                        )}
                        {item.linkUrl && (() => {
                          const resolvedLink =
                            scope === "engineer" && item.linkUrl.startsWith("/meeting/")
                              ? item.linkUrl.replace(/^\/meeting\//, "/engineer/meeting/")
                              : scope === "admin" && item.linkUrl.startsWith("/meeting/")
                                ? item.linkUrl.replace(/^\/meeting\//, "/admin/meeting/")
                                : item.linkUrl;
                          return (
                            <Link
                              href={resolvedLink}
                              onClick={() => {
                                if (!item.isRead) void markOneRead(item.id);
                                setOpen(false);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8] hover:bg-sky-50"
                            >
                              Open <ExternalLink className="h-2.5 w-2.5" />
                            </Link>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
