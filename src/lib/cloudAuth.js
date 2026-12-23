// Optionales Cloud-Konto (Schritt 2): Anmeldung über Supabase Auth (Apple & E-Mail-Link),
// Abmelden und Konto löschen. Strikt optional: ohne gesetzte Env-Vars passiert nichts.
// Reine Logik ohne React-Abhängigkeit, damit node --test sie direkt laden kann.
import { isNativeApp } from "./liveHandoff.js";

export const NATIVE_AUTH_CALLBACK = "de.schlagfertig.app://auth-callback";
export const AUTH_STORAGE_KEY = "sf.v1.cloud.auth";

const AUTH_QUERY_KEYS = new Set(["code", "state", "error", "error_code", "error_description", "type"]);
const AUTH_HASH_KEYS = new Set(["access_token", "refresh_token", "expires_in", "expires_at", "token_type", "type", "error", "error_code", "error_description"]);

function readImportMetaEnv() {
  try {
    return typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};
  } catch {
    return {};
  }
}

export function getCloudConfig(env = readImportMetaEnv()) {
  const url = typeof env?.VITE_SUPABASE_URL === "string" ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, "") : "";
  const anonKey = typeof env?.VITE_SUPABASE_ANON_KEY === "string" ? env.VITE_SUPABASE_ANON_KEY.trim() : "";
  const ok = /^https?:\/\//i.test(url) && anonKey.length > 0;
  return ok ? { configured: true, url, anonKey } : { configured: false, url: "", anonKey: "" };
}

export function isCloudConfigured(env) {
  return getCloudConfig(env).configured;
}

let cachedClient = null;
let cachedKey = "";

export function resetCloudClientForTests() {
  cachedClient = null;
  cachedKey = "";
}

async function defaultLoadSupabase() {
  return import("@supabase/supabase-js");
}

export async function getCloudClient({ env, loadSupabase = defaultLoadSupabase, createClient } = {}) {
  const cfg = getCloudConfig(env);
  if (!cfg.configured) return null;
  const sig = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedKey === sig && !createClient) return cachedClient;
  const make = createClient || (await loadSupabase())?.createClient;
  if (typeof make !== "function") return null;
  const client = make(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: "pkce",
      storageKey: AUTH_STORAGE_KEY,
    },
  });
  if (!createClient) {
    cachedClient = client;
    cachedKey = sig;
  }
  return client;
}

export function getAuthRedirectUrl({ native = isNativeApp(), loc = typeof window === "undefined" ? null : window.location } = {}) {
  if (native) return NATIVE_AUTH_CALLBACK;
  if (loc?.origin && /^https?:\/\//i.test(loc.origin)) return `${loc.origin}/`;
  return "";
}

export function isValidEmail(raw) {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (s.length < 5 || s.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

function parseUrlParts(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
  try {
    const u = new URL(rawUrl);
    const hashRaw = (u.hash || "").replace(/^#/, "");
    return {
      url: u,
      isNativeCallback: rawUrl.toLowerCase().startsWith(NATIVE_AUTH_CALLBACK),
      query: u.searchParams,
      hashRaw,
      hashParams: hashRaw.includes("=") ? new URLSearchParams(hashRaw) : new URLSearchParams(),
    };
  } catch {
    return null;
  }
}

export function parseAuthCallback(rawUrl) {
  const parts = parseUrlParts(rawUrl);
  if (!parts) return { kind: "none" };

  const qErr = parts.query.get("error");
  const qDesc = parts.query.get("error_description");
  if (qErr || qDesc) return { kind: "error", error: qErr || "auth_error", description: qDesc || "" };

  const code = parts.query.get("code");
  if (code) return { kind: "code", code };

  // Bestehende Song-Teilen-Links (#sf-song=...) im Hash niemals anfassen.
  if (parts.hashRaw.startsWith("sf-song=")) return { kind: "none" };

  const hErr = parts.hashParams.get("error");
  const hDesc = parts.hashParams.get("error_description");
  if (hErr || hDesc) return { kind: "error", error: hErr || "auth_error", description: hDesc || "" };

  const accessToken = parts.hashParams.get("access_token");
  const refreshToken = parts.hashParams.get("refresh_token");
  if (accessToken && refreshToken) return { kind: "tokens", accessToken, refreshToken };

  return { kind: "none" };
}

export function isAuthCallbackUrl(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  if (rawUrl.toLowerCase().startsWith(NATIVE_AUTH_CALLBACK)) return true;
  return parseAuthCallback(rawUrl).kind !== "none";
}

// Entfernt nur Auth-Parameter aus einer Browser-URL; andere Parameter (z. B. #sf-song=...) bleiben erhalten.
export function stripAuthParamsFromUrl(rawUrl) {
  const parts = parseUrlParts(rawUrl);
  if (!parts) return rawUrl;
  const { url, query, hashRaw, hashParams } = parts;
  let changed = false;
  for (const k of AUTH_QUERY_KEYS) {
    if (query.has(k)) { query.delete(k); changed = true; }
  }
  let nextHash = url.hash;
  if (hashRaw && !hashRaw.startsWith("sf-song=") && hashRaw.includes("=")) {
    let hashChanged = false;
    for (const k of AUTH_HASH_KEYS) {
      if (hashParams.has(k)) { hashParams.delete(k); hashChanged = true; }
    }
    if (hashChanged) {
      const rest = hashParams.toString();
      nextHash = rest ? `#${rest}` : "";
      changed = true;
    }
  }
  if (!changed) return rawUrl;
  const qs = query.toString();
  return `${url.origin}${url.pathname}${qs ? `?${qs}` : ""}${nextHash}`;
}

export async function handleAuthCallback(rawUrl, opts = {}) {
  const parsed = parseAuthCallback(rawUrl);
  if (parsed.kind === "none") return { handled: false, ok: false };
  if (parsed.kind === "error") {
    return { handled: true, ok: false, error: parsed.description || parsed.error };
  }
  const client = opts.client || (await getCloudClient(opts));
  if (!client) return { handled: false, ok: false };
  try {
    if (parsed.kind === "code") {
      const { data, error } = await client.auth.exchangeCodeForSession(parsed.code);
      if (error) return { handled: true, ok: false, error: error.message || "auth_error" };
      return { handled: true, ok: true, session: data?.session || null, user: data?.session?.user || data?.user || null };
    }
    if (parsed.kind === "tokens") {
      const { data, error } = await client.auth.setSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken,
      });
      if (error) return { handled: true, ok: false, error: error.message || "auth_error" };
      return { handled: true, ok: true, session: data?.session || null, user: data?.session?.user || data?.user || null };
    }
  } catch (e) {
    return { handled: true, ok: false, error: e?.message || "auth_error" };
  }
  return { handled: false, ok: false };
}

export async function getCloudSession(opts = {}) {
  const client = opts.client || (await getCloudClient(opts));
  if (!client) return { configured: false, session: null, user: null };
  try {
    const { data, error } = await client.auth.getSession();
    if (error) return { configured: true, session: null, user: null, error: error.message };
    const session = data?.session || null;
    return { configured: true, session, user: session?.user || null };
  } catch (e) {
    return { configured: true, session: null, user: null, error: e?.message || "session_error" };
  }
}

export async function onCloudAuthChange(callback, opts = {}) {
  const client = opts.client || (await getCloudClient(opts));
  if (!client || typeof callback !== "function") return () => {};
  const { data } = client.auth.onAuthStateChange((event, session) => {
    callback(event, session || null, session?.user || null);
  });
  return () => {
    try { data?.subscription?.unsubscribe?.(); } catch { /* ignore */ }
  };
}

export async function signInWithMagicLink(email, opts = {}) {
  const clean = typeof email === "string" ? email.trim() : "";
  if (!isValidEmail(clean)) return { ok: false, reason: "invalid_email" };
  const client = opts.client || (await getCloudClient(opts));
  if (!client) return { ok: false, reason: "unconfigured" };
  const emailRedirectTo = opts.emailRedirectTo ?? getAuthRedirectUrl(opts);
  try {
    const { error } = await client.auth.signInWithOtp({
      email: clean,
      options: emailRedirectTo ? { emailRedirectTo } : undefined,
    });
    if (error) return { ok: false, reason: "error", message: error.message || "" };
    return { ok: true, email: clean };
  } catch (e) {
    return { ok: false, reason: "error", message: e?.message || "" };
  }
}

function randomNonce() {
  try {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, "");
  } catch { /* fallback */ }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

export async function signInWithApple(opts = {}) {
  const client = opts.client || (await getCloudClient(opts));
  if (!client) return { ok: false, reason: "unconfigured" };
  const native = opts.native ?? isNativeApp();
  const nativePlugin = opts.applePlugin ?? (typeof window !== "undefined" ? window.Capacitor?.Plugins?.SignInWithApple : null);

  // Natives iOS Sign in with Apple, sobald Plugin + Capability im iOS-Build vorhanden sind.
  if (native && typeof nativePlugin?.authorize === "function") {
    try {
      const nonce = randomNonce();
      const res = await nativePlugin.authorize({
        clientId: "de.schlagfertig.app",
        redirectURI: NATIVE_AUTH_CALLBACK,
        scopes: "email name",
        nonce,
      });
      const token = res?.response?.identityToken || res?.identityToken;
      if (!token) return { ok: false, reason: "cancelled" };
      const { data, error } = await client.auth.signInWithIdToken({
        provider: "apple",
        token,
        nonce,
      });
      if (error) return { ok: false, reason: "error", message: error.message || "" };
      return { ok: true, session: data?.session || null, user: data?.user || data?.session?.user || null };
    } catch (e) {
      const msg = String(e?.message || "");
      if (/cancel|1001/i.test(msg)) return { ok: false, reason: "cancelled" };
      return { ok: false, reason: "error", message: msg };
    }
  }

  const redirectTo = opts.redirectTo ?? getAuthRedirectUrl({ native, loc: opts.loc });
  try {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "apple",
      options: redirectTo ? { redirectTo } : undefined,
    });
    if (error) return { ok: false, reason: "error", message: error.message || "" };
    return { ok: true, url: data?.url || "" };
  } catch (e) {
    return { ok: false, reason: "error", message: e?.message || "" };
  }
}

// Abmelden: löscht ausschließlich die Cloud-Session. Lokale Daten (sf.v1.songs, sf.v1.diary, ...) bleiben unangetastet.
export async function signOutCloud(opts = {}) {
  const client = opts.client || (await getCloudClient(opts));
  if (!client) return { ok: true };
  try {
    const { error } = await client.auth.signOut();
    if (error) return { ok: false, reason: "error", message: error.message || "" };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: "error", message: e?.message || "" };
  }
}

// Konto löschen (App-Store-Pflicht): ruft public.delete_own_account() auf (löscht gemeinsames Konto
// inkl. Schlagfertig-Live-Daten und Schlagfertig-Cloud-Daten per ON DELETE CASCADE) und meldet lokal ab.
// Lokale Daten auf diesem Gerät (sf.v1.*) bleiben komplett erhalten.
export async function deleteCloudAccount(opts = {}) {
  const client = opts.client || (await getCloudClient(opts));
  if (!client) return { ok: false, reason: "unconfigured" };
  try {
    const { error } = await client.rpc("delete_own_account");
    if (error) return { ok: false, reason: "error", message: error.message || "" };
    try {
      await client.auth.signOut({ scope: "local" });
    } catch {
      /* Konto existiert bereits nicht mehr; lokaler Logout ist best-effort */
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: "error", message: e?.message || "" };
  }
}

// Vorbereitet für iOS-Deep-Link (de.schlagfertig.app://auth-callback): nur aktiv in der nativen App.
const loadCapApp = () => import("@capacitor/app");

export async function attachNativeAuthListener(onCallback, { native = isNativeApp(), load = loadCapApp } = {}) {
  if (!native || typeof onCallback !== "function") return () => {};
  try {
    const mod = await load();
    const App = mod?.App;
    if (!App?.addListener) return () => {};
    const handle = await App.addListener("appUrlOpen", (event) => {
      const url = event?.url || "";
      if (isAuthCallbackUrl(url)) onCallback(url);
    });
    return () => {
      try { handle?.remove?.(); } catch { /* ignore */ }
    };
  } catch {
    return () => {};
  }
}
