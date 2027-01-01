"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Save, RotateCcw, ShieldCheck, CheckCircle2, Layers } from "lucide-react";
import { formatLKR } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import type { PricingRule } from "@/server/types";

type CollectionTab = "ALL" | "FULL_COTTON" | "TWILL" | "EXTRAS";

function isFullCottonRule(rule: PricingRule): boolean {
  return (
    rule.fabricTier === "FULL_COTTON" ||
    rule.itemKey.toUpperCase().startsWith("FC_")
  );
}

export default function PricingSettingsPage() {
  const [rules, setRules] = useState<PricingRule[]>([]);
  const [activeTab, setActiveTab] = useState<CollectionTab>("ALL");
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/orders/pricing");
    const data = await res.json();
    setRules(data.rules || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateField = (
    itemKey: string,
    field: "sellingPrice" | "unitProfit",
    value: string
  ) => {
    const num = Math.max(0, Number(value) || 0);
    setRules((prev) =>
      prev.map((r) => (r.itemKey === itemKey ? { ...r, [field]: num } : r))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg("");
    try {
      const payload = rules.map((r) => ({
        itemKey: r.itemKey,
        sellingPrice: r.sellingPrice,
        unitProfit: r.unitProfit,
      }));
      const res = await fetch("/api/orders/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        setRules(data.rules || []);
        setSavedMsg("Profit & selling price rules saved successfully!");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (
      !window.confirm(
        "Reset all Twill Cotton, 100% Full Cotton, and Extra Pillowcase rules to factory defaults?"
      )
    ) {
      return;
    }
    setResetting(true);
    setSavedMsg("");
    try {
      const res = await fetch("/api/orders/pricing/reset", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setRules(data.rules || []);
        setSavedMsg("Pricing rules restored to factory defaults.");
      }
    } finally {
      setResetting(false);
    }
  };

  const grouped = useMemo(() => {
    const fullCotton: PricingRule[] = [];
    const twill: PricingRule[] = [];
    const extras: PricingRule[] = [];
    for (const r of rules) {
      if (r.itemKey.toUpperCase() === "PILLOWCASE") {
        extras.push(r);
      } else if (isFullCottonRule(r)) {
        fullCotton.push(r);
      } else {
        twill.push(r);
      }
    }
    return { fullCotton, twill, extras };
  }, [rules]);

  const sections = useMemo(() => {
    const all = [
      {
        id: "FULL_COTTON" as const,
        title: "100% Fully Cotton Collection (FC-)",
        subtitle:
          'Every set includes 1 Bedsheet & 2 Pillow Cases (100" sheet length across Single 6x3 ft to Super King 6x7 ft)',
        badge: "FC- Collection",
        badgeTone: "emerald" as const,
        items: grouped.fullCotton,
      },
      {
        id: "TWILL" as const,
        title: "Twill Cotton Collection (TC-)",
        subtitle:
          "Standard Twill Cotton Flat & Fitted bedsheet sets across Single to Super King sizes",
        badge: "TC- Collection",
        badgeTone: "blue" as const,
        items: grouped.twill,
      },
      {
        id: "EXTRAS" as const,
        title: "Extra Pillowcases",
        subtitle: "Add-on pillowcases added to any bedsheet order",
        badge: "Add-ons",
        badgeTone: "slate" as const,
        items: grouped.extras,
      },
    ];
    if (activeTab === "ALL") return all.filter((s) => s.items.length > 0);
    return all.filter((s) => s.id === activeTab);
  }, [activeTab, grouped]);

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">Profit Settings</h1>
          <p className="text-xs text-muted mt-0.5">
            Configure selling prices and unit profit margins for 100% Full Cotton (FC-), Twill Cotton (TC-), and Extra Pillowcases
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            className="erp-btn-secondary text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resetting ? "Resetting..." : "Reset Defaults"}
          </button>
          <button type="submit" disabled={saving} className="erp-btn-primary text-xs">
            <Save className="w-3.5 h-3.5" />
            {saving ? "Saving..." : "Save Profit Rules"}
          </button>
        </div>
      </div>

      {/* Historical Safety Notice */}
      <div className="erp-card p-4 flex items-start gap-3 text-xs border-sage/30">
        <ShieldCheck className="w-5 h-5 text-sage shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-ink">Historical Orders Safety Guarantee</div>
          <p className="text-muted mt-0.5">
            Modifying selling prices or unit profit rates here only affects{" "}
            <span className="font-semibold text-ink">new orders created after saving</span>.
            Existing orders and historical profit analytics remain permanently frozen.
          </p>
        </div>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 text-xs p-3.5 rounded-xl bg-sage-light/30 border border-sage/40 text-ink font-medium">
          <CheckCircle2 className="w-4 h-4 text-sage shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "ALL", label: `All Rules (${rules.length})` },
            {
              key: "FULL_COTTON",
              label: `100% Fully Cotton (${grouped.fullCotton.length})`,
            },
            {
              key: "TWILL",
              label: `Twill Cotton (${grouped.twill.length})`,
            },
            {
              key: "EXTRAS",
              label: `Extra Pillowcases (${grouped.extras.length})`,
            },
          ] as { key: CollectionTab; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition border ${
                active
                  ? "bg-sage text-white border-sage shadow-sm"
                  : "bg-cream text-ink border-sand hover:bg-oat"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Grouped Pricing Tables */}
      <div className="space-y-6">
        {sections.map((section) => (
          <div key={section.id} className="erp-card overflow-hidden">
            <div className="px-4 py-3.5 bg-oat/50 border-b border-sand flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <Layers className="w-4 h-4 text-sage shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-bold text-ink">{section.title}</div>
                  <div className="text-[11px] text-muted">{section.subtitle}</div>
                </div>
              </div>
              <Badge tone={section.badgeTone}>{section.badge}</Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-oat/70 border-b border-sand text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Item / Size</th>
                    <th className="px-4 py-3 font-semibold">Key</th>
                    <th className="px-4 py-3 font-semibold">Selling Price (LKR)</th>
                    <th className="px-4 py-3 font-semibold">Unit Profit (LKR)</th>
                    <th className="px-4 py-3 font-semibold">Est. Cost</th>
                    <th className="px-4 py-3 font-semibold text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand/60">
                  {section.items.map((r) => {
                    const cost = Math.max(0, r.sellingPrice - r.unitProfit);
                    const margin =
                      r.sellingPrice > 0
                        ? Math.round((r.unitProfit / r.sellingPrice) * 100)
                        : 0;
                    return (
                      <tr key={r.itemKey} className="hover:bg-oat/40">
                        <td className="px-4 py-3 font-semibold text-ink">
                          {r.itemLabel}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted">
                          {r.itemKey}
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min="0"
                            value={r.sellingPrice}
                            onChange={(e) =>
                              updateField(r.itemKey, "sellingPrice", e.target.value)
                            }
                            className="erp-input py-1.5 w-32 font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min="0"
                            value={r.unitProfit}
                            onChange={(e) =>
                              updateField(r.itemKey, "unitProfit", e.target.value)
                            }
                            className="erp-input py-1.5 w-32 font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-muted">
                          {formatLKR(cost)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Badge tone={margin >= 50 ? "emerald" : "amber"}>
                            {margin}%
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </form>
  );
}
