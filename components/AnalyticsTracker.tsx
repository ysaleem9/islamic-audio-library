"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const VISITOR_STORAGE_KEY = "fatima_visitor_id_v1";

function getOrCreateVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `v-${Date.now().toString(36)}`;
  }
}

function detectDeviceType(): "mobile" | "desktop" {
  if (typeof navigator === "undefined") return "desktop";
  return /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent)
    ? "mobile"
    : "desktop";
}

export function AnalyticsTracker() {
  const pathname = usePathname();
  const lastSentRef = useRef<{ path: string; at: number } | null>(null);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;

    const now = Date.now();
    if (
      lastSentRef.current &&
      lastSentRef.current.path === pathname &&
      now - lastSentRef.current.at < 8000
    ) {
      return;
    }
    lastSentRef.current = { path: pathname, at: now };

    const visitorId = getOrCreateVisitorId();
    const device = detectDeviceType();
    const referrer = typeof document !== "undefined" ? document.referrer || "" : "";

    const payload = JSON.stringify({
      visitorId,
      path: pathname,
      referrer,
      device,
    });

    try {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        const blob = new Blob([payload], { type: "application/json" });
        navigator.sendBeacon("/api/analytics/visit", blob);
      } else {
        void fetch("/api/analytics/visit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      // Never disrupt user browsing
    }
  }, [pathname]);

  return null;
}
