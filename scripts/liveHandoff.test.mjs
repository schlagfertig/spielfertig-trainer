import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIVE_IMPORT_BASE, LIVE_SCHEME, buildLiveLink, isNativeApp, openInLive } from "../src/lib/liveHandoff.js";
import { encodeSong, decodePayload, extractPayload, buildShareLink } from "../src/lib/songShare.js";
import { newSong, addPart, updatePart, setField } from "../src/lib/songs.js";
import { EN2 } from "../src/lib/en2.js";
import { ensureLiveQueryScheme } from "./iosLiveScheme.mjs";

test("buildLiveLink: festes Schema und sf-song-Parameter", () => {
  assert.equal(LIVE_IMPORT_BASE, "schlagfertiglive://import-song");
  assert.equal(buildLiveLink("zAbc_-1"), "schlagfertiglive://import-song?sf-song=zAbc_-1");
});

test("Live-Link trägt dieselbe Nutzlast wie der Teilen-Link, inkl. BPM und Skizze", async () => {
  let s = setField(newSong(1), "title", "Live Test", 2);
  s = setField(s, "bpm", "128", 2);
  s = addPart(s, "verse", "", 3).song;
  s = updatePart(s, s.parts[0].id, { bars: 8, drums: "HH 8tel" }, 4);
  s = { ...s, parts: s.parts.map((p) => ({ ...p, sketch: { r: 1, s: [[10, 20, 30, 40]] } })) };
  const payload = await encodeSong(s, { sketches: true });
  const live = buildLiveLink(payload);
  assert.equal(extractPayload(live), payload);
  assert.equal(extractPayload(buildShareLink(payload, "https://x/")), payload);
  const back = await decodePayload(new URL(live).searchParams.get("sf-song"));
  assert.equal(back.title, "Live Test");
  assert.equal(back.parts[0].drums, "HH 8tel");
  assert.equal(Number(back.bpm), 128);
  assert.ok(back.parts[0].sketch, "Skizze kommt mit");
});

const launcher = (can, open = async () => ({ completed: true })) => async () => ({ AppLauncher: { canOpenUrl: async ({ url }) => { assert.equal(url, LIVE_SCHEME); if (can instanceof Error) throw can; return { value: can }; }, openUrl: open } });

test("openInLive: installiert -> öffnet genau den Link", async () => {
  let opened = null;
  const r = await openInLive("schlagfertiglive://import-song?sf-song=zX", { native: true, load: launcher(true, async ({ url }) => { opened = url; return { completed: true }; }) });
  assert.equal(r, "opened");
  assert.equal(opened, "schlagfertiglive://import-song?sf-song=zX");
});

test("openInLive: Fallbacks ohne Absturz", async () => {
  assert.equal(await openInLive("u", { native: false, load: launcher(true) }), "unavailable", "Browser");
  assert.equal(await openInLive("u", { native: true, load: launcher(false) }), "missing", "nicht installiert");
  assert.equal(await openInLive("u", { native: true, load: async () => { throw new Error("no plugin"); } }), "unavailable", "Plugin fehlt");
  assert.equal(await openInLive("u", { native: true, load: async () => ({ AppLauncher: {} }) }), "unavailable", "Plugin unvollständig");
  assert.equal(await openInLive("u", { native: true, load: launcher(new Error("x")) }), "unavailable", "canOpenUrl wirft");
  assert.equal(await openInLive("u", { native: true, load: launcher(true, async () => { throw new Error("x"); }) }), "failed");
  assert.equal(await openInLive("u", { native: true, load: launcher(true, async () => ({ completed: false })) }), "failed");
});

test("isNativeApp: nur mit Capacitor-Hülle", () => {
  assert.equal(isNativeApp(undefined), false);
  assert.equal(isNativeApp({}), false);
  assert.equal(isNativeApp({ Capacitor: { isNativePlatform: () => true } }), true);
});

test("Texte: englisch (British) vorhanden, Button nur in der App", () => {
  assert.equal(EN2["An Schlagfertig Live senden"], "Send to Schlagfertig Live");
  assert.ok(EN2["Schlagfertig Live ist auf diesem Gerät nicht installiert. Du kannst stattdessen den Link teilen."]);
  const src = readFileSync(new URL("../src/lib/Songablauf.jsx", import.meta.url), "utf8");
  assert.match(src, /native \? \(\s*<button[^>]*sg-live-btn/);
});

test("Info.plist: LSApplicationQueriesSchemes mit schlagfertiglive, idempotent", () => {
  const base = '<?xml version="1.0"?>\n<plist version="1.0">\n<dict>\n\t<key>CFBundleName</key>\n\t<string>App</string>\n</dict>\n</plist>\n';
  const once = ensureLiveQueryScheme(base);
  assert.match(once, /<key>LSApplicationQueriesSchemes<\/key>\s*<array>\s*<string>schlagfertiglive<\/string>\s*<\/array>\s*<\/dict>/);
  assert.equal(ensureLiveQueryScheme(once), once);
  const other = base.replace("</dict>", "\t<key>LSApplicationQueriesSchemes</key>\n\t<array>\n\t\t<string>mailto</string>\n\t</array>\n</dict>");
  const both = ensureLiveQueryScheme(other);
  assert.match(both, /<string>mailto<\/string>\s*<string>schlagfertiglive<\/string>/);
  assert.equal((both.match(/LSApplicationQueriesSchemes/g) || []).length, 1);
  assert.match(ensureLiveQueryScheme(base.replace("</dict>", "\t<key>LSApplicationQueriesSchemes</key>\n\t<array/>\n</dict>")), /<array>\s*<string>schlagfertiglive/);
});
