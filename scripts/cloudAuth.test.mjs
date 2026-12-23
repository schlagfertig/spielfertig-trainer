// Optionales Cloud-Konto (Schritt 2): Unit-Tests ohne echtes Supabase-Netzwerk.
import test from "node:test";
import assert from "node:assert/strict";
import {
  NATIVE_AUTH_CALLBACK,
  deleteCloudAccount,
  getAuthRedirectUrl,
  getCloudClient,
  getCloudConfig,
  getCloudSession,
  handleAuthCallback,
  isAuthCallbackUrl,
  isCloudConfigured,
  isValidEmail,
  parseAuthCallback,
  resetCloudClientForTests,
  signInWithApple,
  signInWithMagicLink,
  signOutCloud,
  stripAuthParamsFromUrl,
} from "../src/lib/cloudAuth.js";
import { freeView } from "../src/lib/demo.js";

function makeFakeClient({ session = null, rpcError = null, otpError = null } = {}) {
  const calls = [];
  const client = {
    calls,
    auth: {
      async getSession() {
        calls.push(["getSession"]);
        return { data: { session }, error: null };
      },
      async signInWithOtp(arg) {
        calls.push(["signInWithOtp", arg]);
        return { data: {}, error: otpError };
      },
      async signInWithOAuth(arg) {
        calls.push(["signInWithOAuth", arg]);
        return { data: { url: "https://apple.example/auth" }, error: null };
      },
      async signInWithIdToken(arg) {
        calls.push(["signInWithIdToken", arg]);
        return { data: { session: { user: { id: "u1", email: "tom@example.com" } } }, error: null };
      },
      async exchangeCodeForSession(code) {
        calls.push(["exchangeCodeForSession", code]);
        return { data: { session: { user: { id: "u1", email: "tom@example.com" } } }, error: null };
      },
      async setSession(tokens) {
        calls.push(["setSession", tokens]);
        return { data: { session: { user: { id: "u1", email: "tom@example.com" } } }, error: null };
      },
      async signOut(arg) {
        calls.push(["signOut", arg || null]);
        return { error: null };
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    async rpc(name) {
      calls.push(["rpc", name]);
      return { data: null, error: rpcError };
    },
  };
  return client;
}

test("ohne Env-Vars komplett inaktiv und fehlerfrei", async () => {
  resetCloudClientForTests();
  const env = {};
  assert.equal(isCloudConfigured(env), false);
  assert.deepEqual(getCloudConfig(env), { configured: false, url: "", anonKey: "" });
  assert.equal(await getCloudClient({ env }), null);
  assert.deepEqual(await getCloudSession({ env }), { configured: false, session: null, user: null });
  assert.deepEqual(await signInWithMagicLink("tom@example.com", { env }), { ok: false, reason: "unconfigured" });
  assert.deepEqual(await signInWithApple({ env }), { ok: false, reason: "unconfigured" });
  assert.deepEqual(await deleteCloudAccount({ env }), { ok: false, reason: "unconfigured" });
  assert.deepEqual(await signOutCloud({ env }), { ok: true });
});

test("Konfiguration und Session-Status mit Client", async () => {
  const env = { VITE_SUPABASE_URL: "https://demo.supabase.co/", VITE_SUPABASE_ANON_KEY: "pk_test" };
  assert.equal(isCloudConfigured(env), true);
  assert.equal(getCloudConfig(env).url, "https://demo.supabase.co");

  const session = { user: { id: "u1", email: "tom@schlagfertig.de" } };
  const client = makeFakeClient({ session });
  const res = await getCloudSession({ client });
  assert.equal(res.configured, true);
  assert.equal(res.user.email, "tom@schlagfertig.de");
});

test("Magic Link prüft E-Mail und sendet Redirect-Ziel", async () => {
  assert.equal(isValidEmail("nicht-gueltig"), false);
  assert.equal(isValidEmail("tom@example.com"), true);

  const client = makeFakeClient();
  assert.deepEqual(await signInWithMagicLink("falsch", { client }), { ok: false, reason: "invalid_email" });
  assert.equal(client.calls.length, 0);

  const okWeb = await signInWithMagicLink("  tom@example.com ", {
    client,
    native: false,
    loc: { origin: "https://spielfertig-trainer.vercel.app" },
  });
  assert.deepEqual(okWeb, { ok: true, email: "tom@example.com" });
  assert.deepEqual(client.calls[0], [
    "signInWithOtp",
    { email: "tom@example.com", options: { emailRedirectTo: "https://spielfertig-trainer.vercel.app/" } },
  ]);

  assert.equal(getAuthRedirectUrl({ native: true }), NATIVE_AUTH_CALLBACK);
});

test("Sign in with Apple nutzt Web-OAuth oder natives iOS-Plugin mit Nonce", async () => {
  const client = makeFakeClient();
  const webRes = await signInWithApple({
    client,
    native: false,
    loc: { origin: "https://spielfertig-trainer.vercel.app" },
  });
  assert.equal(webRes.ok, true);
  assert.equal(client.calls[0][0], "signInWithOAuth");
  assert.equal(client.calls[0][1].provider, "apple");

  const client2 = makeFakeClient();
  let gotNonce = "";
  const applePlugin = {
    async authorize(opts) {
      gotNonce = opts.nonce;
      return { response: { identityToken: "apple-jwt-token" } };
    },
  };
  const iosRes = await signInWithApple({ client: client2, native: true, applePlugin });
  assert.equal(iosRes.ok, true);
  assert.equal(client2.calls[0][0], "signInWithIdToken");
  assert.equal(client2.calls[0][1].token, "apple-jwt-token");
  assert.equal(client2.calls[0][1].nonce, gotNonce);
  assert.ok(gotNonce.length >= 8);
});

test("Auth-Callback erkennt PKCE, Tokens und iOS-Deep-Link, lässt #sf-song unberührt", async () => {
  const songLink = "https://spielfertig-trainer.vercel.app/#sf-song=abc123";
  assert.equal(isAuthCallbackUrl(songLink), false);
  assert.deepEqual(parseAuthCallback(songLink), { kind: "none" });
  assert.equal(stripAuthParamsFromUrl(songLink), songLink);

  const pkceUrl = "https://spielfertig-trainer.vercel.app/?code=pkce-42#sf-song=keepme";
  assert.equal(isAuthCallbackUrl(pkceUrl), true);
  assert.equal(stripAuthParamsFromUrl(pkceUrl), "https://spielfertig-trainer.vercel.app/#sf-song=keepme");

  const client = makeFakeClient();
  const r1 = await handleAuthCallback(pkceUrl, { client });
  assert.equal(r1.handled, true);
  assert.equal(r1.ok, true);
  assert.deepEqual(client.calls[0], ["exchangeCodeForSession", "pkce-42"]);

  const nativeUrl = "de.schlagfertig.app://auth-callback?code=ios-99";
  assert.equal(isAuthCallbackUrl(nativeUrl), true);
  const r2 = await handleAuthCallback(nativeUrl, { client });
  assert.equal(r2.ok, true);
  assert.deepEqual(client.calls[1], ["exchangeCodeForSession", "ios-99"]);

  const hashUrl = "https://spielfertig-trainer.vercel.app/#access_token=at1&refresh_token=rt1&type=magiclink";
  const r3 = await handleAuthCallback(hashUrl, { client });
  assert.equal(r3.ok, true);
  assert.deepEqual(client.calls[2], ["setSession", { access_token: "at1", refresh_token: "rt1" }]);
  assert.equal(stripAuthParamsFromUrl(hashUrl), "https://spielfertig-trainer.vercel.app/");
});

test("Abmelden löscht keine lokalen Daten (sf.v1.*)", async () => {
  const store = new Map([
    ["sf.v1.songs", '{"songs":[{"id":"s1","title":"Song 1"}]}'],
    ["sf.v1.diary", '{"v":1,"entries":[{"id":"2026-12-23|rudiments|1"}]}'],
    ["sf.v1.homework", '{"v":1,"items":[]}'],
    ["sf.v1.karteikasten", '{"v":1,"cards":[]}'],
  ]);
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  try {
    const client = makeFakeClient();
    const res = await signOutCloud({ client });
    assert.deepEqual(res, { ok: true });
    assert.deepEqual(client.calls[0], ["signOut", null]);
    assert.equal(store.size, 4);
    assert.ok(store.get("sf.v1.songs").includes("Song 1"));
    assert.ok(store.get("sf.v1.diary").includes("rudiments"));
  } finally {
    globalThis.localStorage = prev;
  }
});

test("Konto löschen ruft delete_own_account auf, meldet lokal ab und lässt lokale Daten unberührt", async () => {
  const store = new Map([["sf.v1.songs", '{"songs":[{"id":"s1"}]}']]);
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  try {
    const client = makeFakeClient();
    const res = await deleteCloudAccount({ client });
    assert.deepEqual(res, { ok: true });
    assert.deepEqual(client.calls, [
      ["rpc", "delete_own_account"],
      ["signOut", { scope: "local" }],
    ]);
    assert.equal(store.get("sf.v1.songs"), '{"songs":[{"id":"s1"}]}');

    const failClient = makeFakeClient({ rpcError: { message: "db error" } });
    const failRes = await deleteCloudAccount({ client: failClient });
    assert.equal(failRes.ok, false);
    assert.deepEqual(failClient.calls, [["rpc", "delete_own_account"]]);
  } finally {
    globalThis.localStorage = prev;
  }
});

test("Konto-Ansicht ist auch im Demo-Modus erreichbar (App Review)", () => {
  assert.equal(freeView("account"), true);
});
