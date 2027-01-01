"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, User, ArrowRight } from "lucide-react";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || "Invalid username or password.");
        return;
      }

      let nextPath = "/dashboard";
      if (typeof window !== "undefined") {
        const rawNext = new URLSearchParams(window.location.search).get("next");
        if (rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")) {
          nextPath = rawNext;
        }
      }
      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-oat text-ink px-4 py-12">
      <div className="w-full max-w-md erp-card p-7 sm:p-8 space-y-6">
        <div className="flex items-center gap-3.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/brand/adaredi-logo.svg"
            alt="adaredi.com logo"
            className="w-11 h-11 rounded-xl shrink-0 shadow-sm"
          />
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-ink leading-none">
              adaredi.com
            </h1>
            <p className="text-xs text-muted mt-1">
              Orders &amp; Profit Hub - Admin Sign In
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-terracotta-light border border-rose-500/30 text-terracotta text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold block mb-1.5 text-ink">
              Admin Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="erp-input pl-9"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1.5 text-ink">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="erp-input pl-9"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full erp-btn-primary justify-center py-2.5 text-xs mt-2"
          >
            <span>{loading ? "Signing in..." : "Sign In to ERP"}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}
