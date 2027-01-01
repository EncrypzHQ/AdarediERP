export const ERP_SESSION_COOKIE = "adaredi_erp_session";
export const ERP_SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

function stripQuotes(val?: string): string {
  const s = (val || "").trim();
  if (
    (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) ||
    (s.length >= 2 && s.startsWith("'") && s.endsWith("'"))
  ) {
    return s.slice(1, -1);
  }
  return s;
}

export function getAuthConfig() {
  const username = stripQuotes(process.env.ERP_ADMIN_USERNAME) || "admin";
  const password = stripQuotes(process.env.ERP_ADMIN_PASSWORD);
  const secret =
    stripQuotes(process.env.ERP_AUTH_SECRET) ||
    (password ? `adaredi-erp-secret-${password}` : "");

  return {
    username,
    password,
    secret,
    enabled: password.length > 0,
  };
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return bytesToHex(new Uint8Array(sig));
}

export function verifyAdminCredentials(
  inputUsername: string,
  inputPassword: string
): boolean {
  const cfg = getAuthConfig();
  if (!cfg.enabled) return true;
  const userMatch = timingSafeEqualStr(
    inputUsername.trim().toLowerCase(),
    cfg.username.trim().toLowerCase()
  );
  const passMatch = timingSafeEqualStr(inputPassword, cfg.password);
  return userMatch && passMatch;
}

export async function createSessionToken(username: string): Promise<string> {
  const cfg = getAuthConfig();
  const exp = Math.floor(Date.now() / 1000) + ERP_SESSION_TTL_SECONDS;
  const cleanUser = encodeURIComponent(username.trim().toLowerCase());
  const payload = `${cleanUser}.${exp}`;
  const sig = await hmacSha256Hex(cfg.secret, payload);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  token?: string | null
): Promise<boolean> {
  const cfg = getAuthConfig();
  if (!cfg.enabled) return true;
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [encodedUser, expStr, providedSig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expectedUser = encodeURIComponent(cfg.username.trim().toLowerCase());
  if (!timingSafeEqualStr(encodedUser, expectedUser)) {
    return false;
  }

  const expectedSig = await hmacSha256Hex(
    cfg.secret,
    `${encodedUser}.${expStr}`
  );
  return timingSafeEqualStr(providedSig, expectedSig);
}
