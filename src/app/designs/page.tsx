"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Palette,
  Plus,
  Upload,
  Search,
  Trash2,
  Pencil,
  X,
  FolderPlus,
  Image as ImageIcon,
  Check,
  Link2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  formatDesignCodeBadge,
  getCollectionCodePrefix,
  normalizeDesignCode,
  stripKnownCollectionPrefix,
} from "@/lib/design-code";
import type { CatalogDesign, DesignCollection } from "@/server/types";

function formatCodeBadge(code: string): string {
  return formatDesignCodeBadge(code);
}

async function compressImageFile(
  file: File,
  maxDimension = 900,
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new window.Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const webp = canvas.toDataURL("image/webp", quality);
        if (webp.startsWith("data:image/webp")) {
          resolve(webp);
        } else {
          resolve(canvas.toDataURL("image/jpeg", quality));
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function DesignCollectionsAdminPage() {
  const [collections, setCollections] = useState<DesignCollection[]>([]);
  const [designs, setDesigns] = useState<CatalogDesign[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [activeCollectionId, setActiveCollectionId] = useState<number | "ALL">(
    "ALL"
  );
  const [search, setSearch] = useState("");

  // Add / Edit Design state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [collectionId, setCollectionId] = useState<string>("");
  const [designCode, setDesignCode] = useState("");
  const [designName, setDesignName] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageMode, setImageMode] = useState<"upload" | "url">("upload");
  const [dragging, setDragging] = useState(false);
  const [savingDesign, setSavingDesign] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);

  // New Collection inline state
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [newColDesc, setNewColDesc] = useState("");
  const [savingCollection, setSavingCollection] = useState(false);

  // Feedback & Lightbox
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewDesign, setPreviewDesign] = useState<CatalogDesign | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formCardRef = useRef<HTMLDivElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [colRes, desRes] = await Promise.all([
        fetch("/api/collections", { cache: "no-store" }),
        fetch("/api/designs", { cache: "no-store" }),
      ]);
      const colData = await colRes.json();
      const desData = await desRes.json();
      const colList = Array.isArray(colData)
        ? (colData as DesignCollection[])
        : [];
      const desList = Array.isArray(desData)
        ? (desData as CatalogDesign[])
        : [];
      setCollections(colList);
      setDesigns(desList);
      setCollectionId((prev) => {
        if (prev && colList.some((c) => String(c.id) === prev)) return prev;
        return colList[0] ? String(colList[0].id) : "";
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file (JPG, PNG, WEBP, etc.).");
      return;
    }
    setError(null);
    setProcessingImage(true);
    try {
      const compressed = await compressImageFile(file);
      setImageUrl(compressed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not process design picture"
      );
    } finally {
      setProcessingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          setError(null);
          setProcessingImage(true);
          try {
            const compressed = await compressImageFile(file);
            setImageUrl(compressed);
          } catch {
            setError("Failed to read pasted image.");
          } finally {
            setProcessingImage(false);
          }
          break;
        }
      }
    }
  };

  const resetForm = (keepCollection = true) => {
    setEditingId(null);
    setDesignCode("");
    setDesignName("");
    setImageUrl("");
    setImageMode("upload");
    if (!keepCollection && collections[0]) {
      setCollectionId(String(collections[0].id));
    }
  };

  const startEdit = (d: CatalogDesign) => {
    const col = collections.find((c) => c.id === d.collectionId) ?? {
      slug: d.collectionSlug,
      name: d.collectionName,
    };
    const prefix = getCollectionCodePrefix(col);
    setEditingId(d.id);
    setCollectionId(String(d.collectionId));
    setDesignCode(
      prefix ? stripKnownCollectionPrefix(d.designCode, prefix) : d.designCode
    );
    setDesignName(d.name ?? "");
    setImageUrl(d.imageUrl);
    setImageMode(d.imageUrl.startsWith("data:") ? "upload" : "url");
    setError(null);
    setNotice(null);
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim() || savingCollection) return;
    setSavingCollection(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newColName.trim(),
          description: newColDesc.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create collection");
        return;
      }
      await loadAll();
      setCollectionId(String(data.id));
      setNewColName("");
      setNewColDesc("");
      setShowNewCollection(false);
      setNotice(`Created collection "${data.name}".`);
    } finally {
      setSavingCollection(false);
    }
  };

  const handleDeleteCollection = async (col: DesignCollection) => {
    if (
      !window.confirm(
        `Delete empty collection "${col.name}"?`
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/collections/${col.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not delete collection");
      return;
    }
    if (activeCollectionId === col.id) {
      setActiveCollectionId("ALL");
    }
    await loadAll();
    setNotice(`Deleted collection "${col.name}".`);
  };

  const handleSubmitDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingDesign) return;

    if (!collectionId) {
      setError("Please select or create a collection first.");
      return;
    }
    if (!designCode.trim()) {
      setError("Design code is required.");
      return;
    }
    if (!imageUrl.trim()) {
      setError("Please upload or provide a picture of the design.");
      return;
    }

    const selectedCol = collections.find(
      (c) => String(c.id) === String(collectionId)
    );
    const finalDesignCode = normalizeDesignCode(designCode, selectedCol);
    if (!finalDesignCode) {
      setError("Design code is required.");
      return;
    }

    setSavingDesign(true);
    setError(null);
    setNotice(null);

    try {
      const payload = {
        collectionId: Number(collectionId),
        designCode: finalDesignCode,
        name: designName.trim() || null,
        imageUrl: imageUrl.trim(),
      };

      const url = editingId ? `/api/designs/${editingId}` : "/api/designs";
      const method = editingId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save design");
        return;
      }

      await loadAll();
      const label = data.name
        ? `${data.name} (${formatCodeBadge(data.designCode)})`
        : formatCodeBadge(data.designCode);
      setNotice(
        editingId
          ? `Updated design ${label} in ${data.collectionName}.`
          : `Added design ${label} to ${data.collectionName}.`
      );
      resetForm(true);
    } finally {
      setSavingDesign(false);
    }
  };

  const handleDeleteDesign = async (d: CatalogDesign) => {
    const label = d.name
      ? `${d.name} (${formatCodeBadge(d.designCode)})`
      : formatCodeBadge(d.designCode);
    if (!window.confirm(`Delete design ${label} from ${d.collectionName}?`)) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/designs/${d.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Failed to delete design");
      return;
    }
    if (editingId === d.id) {
      resetForm(true);
    }
    await loadAll();
    setNotice(`Deleted design ${label}.`);
  };

  const selectedCollection = collections.find(
    (c) => String(c.id) === String(collectionId)
  );
  const activePrefix = getCollectionCodePrefix(selectedCollection);
  const previewFullCode = designCode.trim()
    ? normalizeDesignCode(designCode, selectedCollection)
    : "";

  const q = search.trim().toLowerCase();
  const filteredDesigns = designs.filter((d) => {
    if (activeCollectionId !== "ALL" && d.collectionId !== activeCollectionId) {
      return false;
    }
    if (!q) return true;
    return (
      d.designCode.toLowerCase().includes(q) ||
      (d.name || "").toLowerCase().includes(q) ||
      d.collectionName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6" onPaste={handlePaste}>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sage">
            ERP Admin Catalog
          </p>
          <h1 className="text-2xl font-bold text-ink mt-0.5">
            Design Collections
          </h1>
          <p className="text-xs text-muted mt-0.5">
            {designs.length} designs across {collections.length} collections •
            Available in ERP order entry (not published to public website)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewCollection((v) => !v)}
            className="erp-btn-secondary text-xs"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            {showNewCollection ? "Close Collection Form" : "New Collection"}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-terracotta-light border border-rose-500/30 text-terracotta text-xs font-medium flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-terracotta hover:opacity-80"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-cream border border-sage/40 text-ink text-xs font-medium flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-sage shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* New Custom Collection Form */}
      {showNewCollection && (
        <form
          onSubmit={handleCreateCollection}
          className="erp-card p-5 space-y-4 border-sage/40"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-sage" />
              <h2 className="text-sm font-bold text-ink">
                Create Custom Collection
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowNewCollection(false)}
              className="text-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            <div className="sm:col-span-5">
              <label className="font-semibold block mb-1">
                Collection Name *
              </label>
              <input
                required
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="e.g. Luxury Satin Collection"
                className="erp-input"
              />
            </div>
            <div className="sm:col-span-5">
              <label className="font-semibold block mb-1">
                Description{" "}
                <span className="text-muted font-normal">(Optional)</span>
              </label>
              <input
                value={newColDesc}
                onChange={(e) => setNewColDesc(e.target.value)}
                placeholder="Short note about fabric or style"
                className="erp-input"
              />
            </div>
            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={savingCollection}
                className="erp-btn-primary text-xs w-full justify-center"
              >
                {savingCollection ? "Creating..." : "Create"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Add / Edit Design Card */}
      <div ref={formCardRef} className="erp-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-sage" />
            <h2 className="text-base font-bold text-ink">
              {editingId ? "Edit Design" : "Add Design to Collection"}
            </h2>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={() => resetForm(true)}
              className="erp-btn-secondary text-xs py-1.5 px-3"
            >
              <X className="w-3.5 h-3.5" /> Cancel Editing
            </button>
          )}
        </div>

        <form
          onSubmit={handleSubmitDesign}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs"
        >
          {/* Left Fields */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold">Collection *</label>
                  <button
                    type="button"
                    onClick={() => setShowNewCollection(true)}
                    className="text-[11px] font-semibold text-sage hover:underline"
                  >
                    + New Collection
                  </button>
                </div>
                <select
                  required
                  value={collectionId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const nextCol = collections.find(
                      (c) => String(c.id) === nextId
                    );
                    const nextPrefix = getCollectionCodePrefix(nextCol);
                    setCollectionId(nextId);
                    if (nextPrefix && designCode.trim()) {
                      setDesignCode(
                        stripKnownCollectionPrefix(designCode, nextPrefix)
                      );
                    }
                  }}
                  className="erp-input"
                >
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold">Design Code *</label>
                  {previewFullCode && (
                    <span className="font-mono text-[11px] font-bold text-sage">
                      Saves as: {previewFullCode}
                    </span>
                  )}
                </div>
                {activePrefix ? (
                  <div className="flex items-stretch rounded-xl border border-sand bg-cream overflow-hidden focus-within:ring-2 focus-within:ring-sage/30 focus-within:border-sage">
                    <span className="px-3 flex items-center bg-oat border-r border-sand font-mono font-bold text-xs text-sage select-none">
                      {activePrefix}
                    </span>
                    <input
                      required
                      value={designCode}
                      onChange={(e) =>
                        setDesignCode(
                          stripKnownCollectionPrefix(
                            e.target.value,
                            activePrefix
                          )
                        )
                      }
                      placeholder={
                        activePrefix === "TC-" ? "e.g. 1070" : "e.g. 05 or 101"
                      }
                      className="w-full bg-transparent px-3 py-2 font-mono text-xs text-ink focus:outline-none"
                    />
                  </div>
                ) : (
                  <input
                    required
                    value={designCode}
                    onChange={(e) => setDesignCode(e.target.value)}
                    placeholder="e.g. 1070 or BN-01"
                    className="erp-input font-mono"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1">
                Design Name{" "}
                <span className="text-muted font-normal">(Optional)</span>
              </label>
              <input
                value={designName}
                onChange={(e) => setDesignName(e.target.value)}
                placeholder="Optional - leave blank to use Design Code only (e.g. Ocean Teal Tiger Cubs)"
                className="erp-input"
              />
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingDesign || processingImage}
                className="erp-btn-primary text-xs"
              >
                <Plus className="w-4 h-4" />
                {savingDesign
                  ? "Saving Design..."
                  : editingId
                    ? "Update Design"
                    : "Add Design to Collection"}
              </button>
              <span className="text-[11px] text-muted">
                Tip: You can also paste (`Ctrl+V`) a copied design image anywhere on this page.
              </span>
            </div>
          </div>

          {/* Right Picture Upload / Preview */}
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Picture of Design *</label>
              <div className="inline-flex items-center gap-1 bg-oat p-0.5 rounded-lg border border-sand">
                <button
                  type="button"
                  onClick={() => setImageMode("upload")}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition ${
                    imageMode === "upload"
                      ? "bg-sage text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <Upload className="w-3 h-3 inline mr-1" />
                  Upload
                </button>
                <button
                  type="button"
                  onClick={() => setImageMode("url")}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold transition ${
                    imageMode === "url"
                      ? "bg-sage text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <Link2 className="w-3 h-3 inline mr-1" />
                  Image URL
                </button>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />

            {imageMode === "url" && (
              <input
                value={imageUrl.startsWith("data:") ? "" : imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... or /images/..."
                className="erp-input text-xs mb-2"
              />
            )}

            {imageUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-sand bg-oat group">
                <div className="aspect-[16/10] w-full bg-oat flex items-center justify-center overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageUrl}
                    alt={designName || designCode || "Design preview"}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-2.5 bg-cream/95 border-t border-sand flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-ink truncate">
                    {previewFullCode
                      ? `${formatCodeBadge(previewFullCode)}${designName.trim() ? ` • ${designName.trim()}` : ""}`
                      : "Picture ready"}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg border border-sand bg-oat hover:bg-sand/40 text-[11px] font-semibold text-ink"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageUrl("")}
                      className="px-2 py-1 rounded-lg border border-sand hover:bg-terracotta-light text-[11px] font-semibold text-terracotta"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleFiles(e.dataTransfer.files);
                }}
                className={`aspect-[16/10] rounded-xl border-2 border-dashed flex flex-col items-center justify-center p-4 text-center cursor-pointer transition ${
                  dragging
                    ? "border-sage bg-sage-light/20"
                    : "border-sand bg-oat/60 hover:bg-oat hover:border-sage/60"
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-cream border border-sand flex items-center justify-center mb-2 text-sage">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div className="font-semibold text-ink">
                  {processingImage
                    ? "Optimizing picture..."
                    : "Click to upload or drag & drop picture"}
                </div>
                <div className="text-[11px] text-muted mt-0.5">
                  JPG, PNG, or WEBP • Auto-optimized for fast loading
                </div>
              </div>
            )}
          </div>
        </form>
      </div>

      {/* Collection Tabs & Search */}
      <div className="erp-card p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveCollectionId("ALL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeCollectionId === "ALL"
                  ? "bg-sage text-white"
                  : "bg-oat text-muted hover:text-ink"
              }`}
            >
              All ({designs.length})
            </button>
            {collections.map((c) => {
              const active = activeCollectionId === c.id;
              const count = c.designCount ?? 0;
              return (
                <div key={c.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setActiveCollectionId(c.id)}
                    className={`px-3 py-1.5 text-xs font-semibold transition ${
                      count === 0 ? "rounded-l-lg" : "rounded-lg"
                    } ${
                      active
                        ? "bg-sage text-white"
                        : "bg-oat text-muted hover:text-ink"
                    }`}
                  >
                    {c.name} ({count})
                  </button>
                  {count === 0 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCollection(c)}
                      title={`Delete empty collection "${c.name}"`}
                      className={`px-1.5 py-1.5 rounded-r-lg text-xs border-l border-sand/60 transition ${
                        active
                          ? "bg-sage text-white/80 hover:text-white"
                          : "bg-oat text-muted hover:text-terracotta"
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-stone absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, name, collection..."
              className="erp-input pl-8 py-1.5 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Designs Visual Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 erp-card animate-pulse" />
          ))}
        </div>
      ) : filteredDesigns.length === 0 ? (
        <div className="erp-card p-12 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-oat border border-sand flex items-center justify-center mx-auto text-sage">
            <Palette className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold text-ink">
            {designs.length === 0
              ? "No designs added yet"
              : "No matching designs"}
          </div>
          <p className="text-xs text-muted max-w-md mx-auto">
            {designs.length === 0
              ? "Enter a Design Code, upload a Picture of the design, and optionally add a Name above to start building your ERP collection catalog."
              : "Try clearing your search or switching the collection filter above."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredDesigns.map((d) => (
            <div
              key={d.id}
              className="erp-card overflow-hidden flex flex-col group"
            >
              <div
                onClick={() => setPreviewDesign(d)}
                className="relative aspect-square bg-oat overflow-hidden cursor-zoom-in border-b border-sand"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={d.imageUrl}
                  alt={d.name || d.designCode}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                />
                <div className="absolute top-2.5 left-2.5">
                  <span className="px-2.5 py-1 rounded-lg bg-cream/95 backdrop-blur border border-sand font-mono font-bold text-xs text-ink shadow-sm">
                    {formatCodeBadge(d.designCode)}
                  </span>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <Badge tone="emerald">{d.collectionName}</Badge>
                  <div className="font-bold text-sm text-ink pt-1 line-clamp-2">
                    {d.name ? d.name : `Design ${formatCodeBadge(d.designCode)}`}
                  </div>
                  {!d.name && (
                    <div className="text-[11px] text-muted">
                      Code-only design
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-sand/70">
                  <span className="font-mono text-[11px] text-muted">
                    Code: {d.designCode}
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEdit(d)}
                      className="p-1.5 rounded-lg border border-sand hover:bg-oat text-ink"
                      title="Edit Design"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDesign(d)}
                      className="p-1.5 rounded-lg border border-sand hover:bg-terracotta-light text-terracotta"
                      title="Delete Design"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {previewDesign && (
        <div
          onClick={() => setPreviewDesign(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-cream border border-sand rounded-2xl max-w-xl w-full overflow-hidden shadow-xl"
          >
            <div className="px-4 py-3 border-b border-sand flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-bold text-sm text-sage">
                  {formatCodeBadge(previewDesign.designCode)}
                </span>
                {previewDesign.name && (
                  <span className="font-bold text-sm text-ink truncate">
                    • {previewDesign.name}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewDesign(null)}
                className="p-1 rounded-lg hover:bg-oat text-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-oat max-h-[75vh] flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewDesign.imageUrl}
                alt={previewDesign.name || previewDesign.designCode}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
            <div className="px-4 py-3 border-t border-sand flex items-center justify-between text-xs">
              <Badge tone="emerald">{previewDesign.collectionName}</Badge>
              <button
                type="button"
                onClick={() => {
                  const target = previewDesign;
                  setPreviewDesign(null);
                  startEdit(target);
                }}
                className="erp-btn-secondary text-xs py-1.5 px-3"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit Design
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
