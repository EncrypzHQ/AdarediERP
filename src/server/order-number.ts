/**
 * Generates a unique, sequential order number for non-website (manual/WhatsApp/FB/phone)
 * orders in the format: ORD-YYYYMMDD-1001, ORD-YYYYMMDD-1002, ...
 * Website orders from adaredi.com keep their ADR-YYYYMMDD-XXXX order numbers.
 */
export function generateManualOrderNumber(
  existingOrderNos: Iterable<string | null | undefined>,
  createdAtIso?: string
): string {
  const date = createdAtIso ? new Date(createdAtIso) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const ymd = [
    safeDate.getFullYear(),
    String(safeDate.getMonth() + 1).padStart(2, "0"),
    String(safeDate.getDate()).padStart(2, "0"),
  ].join("");

  const prefix = `ORD-${ymd}-`;
  const existingSet = new Set<string>();
  let maxSeq = 1000;

  for (const raw of existingOrderNos) {
    if (!raw) continue;
    const upper = raw.trim().toUpperCase();
    existingSet.add(upper);
    if (upper.startsWith(prefix)) {
      const suffix = upper.slice(prefix.length);
      const parsed = Number.parseInt(suffix, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  let nextSeq = maxSeq + 1;
  let candidate = `${prefix}${nextSeq}`;
  while (existingSet.has(candidate)) {
    nextSeq++;
    candidate = `${prefix}${nextSeq}`;
  }
  return candidate;
}
