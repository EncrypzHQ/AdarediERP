export function formatLKR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? "-" : "";
  return `${sign}LKR ${Math.abs(safe).toLocaleString("en-LK", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(n: number, decimals = 0): string {
  const safe = Number.isFinite(n) ? n : 0;
  return safe.toLocaleString("en-LK", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBedSizeLabel(size: string): string {
  return size.replace(/_/g, " ");
}

export const SRI_LANKA_DISTRICTS = [
  "Colombo",
  "Gampaha",
  "Kalutara",
  "Kandy",
  "Matale",
  "Nuwara Eliya",
  "Galle",
  "Matara",
  "Hambantota",
  "Jaffna",
  "Kilinochchi",
  "Mannar",
  "Vavuniya",
  "Mullaitivu",
  "Batticaloa",
  "Ampara",
  "Trincomalee",
  "Kurunegala",
  "Puttalam",
  "Anuradhapura",
  "Polonnaruwa",
  "Badulla",
  "Monaragala",
  "Ratnapura",
  "Kegalle",
] as const;

export const COMMON_SRI_LANKA_CITIES: Array<{
  id: string;
  name: string;
  stateName: string;
}> = [
  { id: "lk-col-1", name: "Colombo", stateName: "Colombo" },
  { id: "lk-col-2", name: "Dehiwala", stateName: "Colombo" },
  { id: "lk-col-3", name: "Kotte", stateName: "Colombo" },
  { id: "lk-col-4", name: "Maharagama", stateName: "Colombo" },
  { id: "lk-col-5", name: "Nugegoda", stateName: "Colombo" },
  { id: "lk-col-6", name: "Moratuwa", stateName: "Colombo" },
  { id: "lk-col-7", name: "Malabe", stateName: "Colombo" },
  { id: "lk-col-8", name: "Kaduwela", stateName: "Colombo" },
  { id: "lk-col-9", name: "Piliyandala", stateName: "Colombo" },
  { id: "lk-gam-1", name: "Kadawatha", stateName: "Gampaha" },
  { id: "lk-gam-2", name: "Gampaha", stateName: "Gampaha" },
  { id: "lk-gam-3", name: "Negombo", stateName: "Gampaha" },
  { id: "lk-gam-4", name: "Kiribathgoda", stateName: "Gampaha" },
  { id: "lk-gam-5", name: "Kelaniya", stateName: "Gampaha" },
  { id: "lk-gam-6", name: "Ja-Ela", stateName: "Gampaha" },
  { id: "lk-kal-1", name: "Panadura", stateName: "Kalutara" },
  { id: "lk-kal-2", name: "Kalutara", stateName: "Kalutara" },
  { id: "lk-kal-3", name: "Horana", stateName: "Kalutara" },
  { id: "lk-kan-1", name: "Kandy", stateName: "Kandy" },
  { id: "lk-kan-2", name: "Peradeniya", stateName: "Kandy" },
  { id: "lk-gal-1", name: "Galle", stateName: "Galle" },
  { id: "lk-mat-1", name: "Matara", stateName: "Matara" },
  { id: "lk-kur-1", name: "Kurunegala", stateName: "Kurunegala" },
  { id: "lk-anu-1", name: "Anuradhapura", stateName: "Anuradhapura" },
  { id: "lk-rat-1", name: "Ratnapura", stateName: "Ratnapura" },
  { id: "lk-bad-1", name: "Badulla", stateName: "Badulla" },
  { id: "lk-jaf-1", name: "Jaffna", stateName: "Jaffna" },
];
