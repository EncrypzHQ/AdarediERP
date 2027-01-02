"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutGrid,
  PlusCircle,
  FileText,
  DollarSign,
  Landmark,
  Menu,
  X,
  Moon,
  Sun,
  Database,
  RefreshCw,
  Palette,
  AlertTriangle,
  LogOut,
} from "lucide-react";

const OPERATIONS_NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
  { href: "/orders/new", label: "New Order", icon: PlusCircle },
  { href: "/orders", label: "All Orders", icon: FileText },
  { href: "/orders/issues", label: "Rescheduled & Failed", icon: AlertTriangle },
  { href: "/designs", label: "Design Collections", icon: Palette },
  { href: "/finance", label: "Finance", icon: Landmark },
];

const SETTINGS_NAV = [
  { href: "/pricing", label: "Profit Settings", icon: DollarSign },
];

interface HealthStatus {
  ok: boolean;
  authEnabled?: boolean;
  dbMode?: "mysql" | "local-json";
  dbProvider?: string;
  dbName?: string;
  storefrontLinked?: boolean;
  curfoxConfigured?: boolean;
  counts?: {
    orders: number;
    pricingRules: number;
    storefrontOrders?: number;
  };
  error?: string;
}

export function ErpShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginPage = pathname === "/login";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("adaredi_erp_theme");
    const initial: "dark" | "light" = saved === "light" ? "light" : "dark";
    setTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const data = (await res.json()) as HealthStatus;
      setHealth(data);
    } catch {
      setHealth({ ok: false, error: "Connection unreachable" });
    }
  }, []);

  const runAutoSync = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const [sfRes, cfRes] = await Promise.all([
        fetch("/api/orders/sync-storefront", { method: "POST" }).catch(
          () => null
        ),
        fetch("/api/curfox/sync-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: false }),
        }).catch(() => null),
      ]);

      let changed = false;
      if (sfRes && sfRes.ok) {
        const json = await sfRes.json().catch(() => null);
        if (json?.importedCount > 0) changed = true;
      }
      if (cfRes && cfRes.ok) {
        const json = await cfRes.json().catch(() => null);
        if (json?.updatedCount > 0) changed = true;
      }
      if (changed) {
        window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
      }
    } catch {
      // ignore transient network errors during background sync
    }
  }, []);

  useEffect(() => {
    if (isLoginPage) return;
    fetchHealth();
    const initTimer = window.setTimeout(() => {
      runAutoSync();
    }, 3_000);
    const timer = window.setInterval(() => {
      runAutoSync();
      fetchHealth();
    }, 60_000);
    const onFocus = () => {
      runAutoSync();
      fetchHealth();
    };
    const onSynced = () => {
      fetchHealth();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("adaredi:orders-synced", onSynced);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("adaredi:orders-synced", onSynced);
    };
  }, [fetchHealth, runAutoSync, isLoginPage]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/login");
    router.refresh();
  };

  if (isLoginPage) {
    return <>{children}</>;
  }

  const handleSyncStorefront = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await Promise.all([
        fetch("/api/orders/sync-storefront", { method: "POST" }).catch(
          () => null
        ),
        fetch("/api/curfox/sync-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: true }),
        }).catch(() => null),
      ]);
      await fetchHealth();
      window.dispatchEvent(new CustomEvent("adaredi:orders-synced"));
    } finally {
      setSyncing(false);
    }
  };

  const toggleTheme = () => {
    const next: "dark" | "light" = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem("adaredi_erp_theme", next);
  };

  const isActive = (href: string) => {
    if (href === "/dashboard") {
      return pathname === "/" || pathname === "/dashboard";
    }
    if (href === "/orders") {
      return (
        pathname === "/orders" ||
        (pathname.startsWith("/orders/") &&
          pathname !== "/orders/new" &&
          pathname !== "/orders/issues")
      );
    }
    return pathname === href;
  };

  const renderDbBadge = () => {
    const isConnectedMysql = health?.ok && health.dbMode === "mysql";
    const isLocalJson = health?.ok && health.dbMode === "local-json";
    const isError = health !== null && !health.ok;

    const dotClass = isError
      ? "bg-rose-500"
      : isConnectedMysql
        ? "bg-emerald-500 animate-pulse"
        : isLocalJson
          ? "bg-amber-500"
          : "bg-blue-500 animate-pulse";

    const title = !health
      ? "Checking Database..."
      : isError
        ? "Database Disconnected"
        : isConnectedMysql
          ? `${health.dbProvider || "MySQL"} • ${health.dbName || "Connected"}`
          : "Local JSON Store";

    const subtitle = !health
      ? "Connecting..."
      : isError
        ? health.error || "Check DATABASE_URL"
        : isConnectedMysql
          ? `${health.counts?.orders ?? 0} orders${
              health.storefrontLinked ? " • Website Auto-Sync" : " • Live DB"
            }`
          : `${health.counts?.orders ?? 0} orders • Offline Fallback`;

    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-oat border border-sand/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink truncate flex items-center gap-1.5">
              <Database className="w-3 h-3 text-sage shrink-0" />
              <span className="truncate">{title}</span>
            </div>
            <div className="text-[11px] text-muted truncate">{subtitle}</div>
          </div>
        </div>
        {isConnectedMysql && health?.storefrontLinked && (
          <button
            type="button"
            onClick={handleSyncStorefront}
            disabled={syncing}
            title="Sync website orders from TiDB storefront"
            className="p-1.5 rounded-lg border border-sand bg-cream hover:bg-oat text-muted hover:text-ink transition shrink-0 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncing ? "animate-spin text-sage" : ""}`}
            />
          </button>
        )}
      </div>
    );
  };

  const renderNav = (onClick?: () => void) => (
    <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto" aria-label="Main navigation">
      <div>
        <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Operations
        </div>
        <div className="space-y-1">
          {OPERATIONS_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClick}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? "bg-sage text-white shadow-sm"
                    : "text-muted hover:text-ink hover:bg-oat"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      <div>
        <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Settings
        </div>
        <div className="space-y-1">
          {SETTINGS_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClick}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? "bg-sage text-white shadow-sm"
                    : "text-muted hover:text-ink hover:bg-oat"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-oat text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-cream border-r border-sand fixed inset-y-0 left-0 z-30">
        <div className="px-5 py-5 border-b border-sand flex items-center gap-3">
          <Link href="/dashboard" className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/brand/adaredi-logo.svg"
              alt="adaredi.com logo"
              className="w-9 h-9 rounded-xl shrink-0 shadow-sm"
            />
            <div>
              <div className="text-base font-extrabold tracking-tight text-ink leading-none">
                adaredi.com
              </div>
              <div className="text-[11px] text-muted mt-1">
                Orders &amp; Profit Hub
              </div>
            </div>
          </Link>
        </div>

        {renderNav()}

        <div className="p-4 border-t border-sand space-y-3">
          {renderDbBadge()}

          <button
            type="button"
            onClick={toggleTheme}
            className="w-full erp-btn-secondary text-xs py-2 justify-between px-3.5"
            aria-label="Toggle color mode"
          >
            <span className="flex items-center gap-2">
              {theme === "dark" ? (
                <Moon className="w-3.5 h-3.5 text-sage" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>{theme === "dark" ? "Dark Mode" : "Light Mode"}</span>
            </span>
            <span className="text-[10px] uppercase tracking-wider text-muted font-semibold">
              {theme === "dark" ? "ON" : "OFF"}
            </span>
          </button>

          {health?.authEnabled && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full erp-btn-secondary text-xs py-2 justify-center text-terracotta border-rose-500/30 hover:bg-terracotta-light"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden fixed top-0 inset-x-0 h-14 bg-cream border-b border-sand z-30 flex items-center justify-between px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/brand/adaredi-logo.svg"
            alt="adaredi.com logo"
            className="w-8 h-8 rounded-lg shrink-0"
          />
          <span className="font-extrabold text-base tracking-tight text-ink">
            adaredi.com
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-sand text-ink"
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-lg border border-sand text-ink"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50"
          onClick={() => setMobileOpen(false)}
        >
          <div
            className="w-64 bg-cream h-full flex flex-col border-r border-sand"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-sand flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/brand/adaredi-logo.svg"
                alt="adaredi.com logo"
                className="w-7 h-7 rounded-lg shrink-0"
              />
              <span className="font-extrabold text-sm tracking-tight text-ink">
                adaredi.com
              </span>
            </div>
            {renderNav(() => setMobileOpen(false))}
            <div className="p-4 border-t border-sand space-y-2.5">
              {renderDbBadge()}
              {health?.authEnabled && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full erp-btn-secondary text-xs py-2 justify-center text-terracotta border-rose-500/30 hover:bg-terracotta-light"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pt-14 lg:pt-0 min-w-0 flex flex-col min-h-screen">
        <div className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {children}
        </div>
        <footer className="w-full border-t border-sand/80 bg-cream/60 mt-auto">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted">
            <div>
              © {new Date().getFullYear()}{" "}
              <span className="font-semibold text-ink">adaredi.com</span>
            </div>
            <div>
              Developed by{" "}
              <a
                href="https://encrypz.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-sage hover:underline"
              >
                Encrypz HQ
              </a>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
