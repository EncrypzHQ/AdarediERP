export function getCollectionCodePrefix(
  collection?: {
    slug?: string | null;
    name?: string | null;
  } | null
): "TC-" | "FC-" | "" {
  if (!collection) return "";
  const text = `${collection.slug ?? ""} ${collection.name ?? ""}`.toLowerCase();
  if (/\btwill\b/.test(text) || text.includes("twill-cotton")) {
    return "TC-";
  }
  if (/\bfull(?:y)?[\s_-]*cotton\b/.test(text)) {
    return "FC-";
  }
  return "";
}

export function stripKnownCollectionPrefix(
  rawCode: string,
  prefix?: "TC-" | "FC-" | ""
): string {
  let cleaned = rawCode.trim().replace(/^#+/, "").trim();
  if (prefix === "TC-" || prefix === "FC-") {
    cleaned = cleaned.replace(/^(?:tc|fc)\s*-\s*/i, "");
    if (/^(?:tc|fc)\d+/i.test(cleaned)) {
      cleaned = cleaned.replace(/^(?:tc|fc)/i, "");
    }
  }
  return cleaned.trim();
}

export function normalizeDesignCode(
  rawCode: string,
  collection?: { slug?: string | null; name?: string | null } | null
): string {
  const trimmed = rawCode.trim();
  if (!trimmed) return "";
  const prefix = getCollectionCodePrefix(collection);
  if (!prefix) {
    return trimmed;
  }
  const suffix = stripKnownCollectionPrefix(trimmed, prefix);
  return suffix ? `${prefix}${suffix}` : "";
}

export function formatDesignCodeBadge(code: string): string {
  const c = code.trim();
  if (!c) return "";
  if (/^[A-Za-z]/.test(c) || c.startsWith("#")) return c;
  return `#${c}`;
}

export function formatDesignLabel(design: {
  designCode: string;
  name?: string | null;
}): string {
  const badge = formatDesignCodeBadge(design.designCode);
  const cleanName = design.name?.trim();
  return cleanName ? `${cleanName} (${badge})` : badge;
}
