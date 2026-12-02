import { test } from "node:test";
import assert from "node:assert/strict";
import { isMac } from "../src/lib/platform.js";

function win(partial) {
  return { navigator: {}, Capacitor: undefined, isiOSAppOnMac: undefined, ...partial };
}

test("Mac-Web: Macintosh ohne Touch zählt als Mac", () => {
  assert.equal(isMac(win({ navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", platform: "MacIntel", maxTouchPoints: 0 } })), true);
});

test("iPad mit Tastatur/Trackpad zählt nicht als Mac (MacIntel + Touch)", () => {
  assert.equal(isMac(win({ navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", platform: "MacIntel", maxTouchPoints: 5 } })), false);
});

test("iPhone und iPad in der User-Agent-Zeile zählen nicht als Mac", () => {
  assert.equal(isMac(win({ navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5 } })), false);
  assert.equal(isMac(win({ navigator: { userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", platform: "iPad", maxTouchPoints: 5 } })), false);
});

test("Capacitor iOS auf dem Mac (iPad-Binary): Macintosh ohne Touch, trotz Plattform ios", () => {
  assert.equal(isMac(win({
    Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true },
    navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 },
  })), true);
});

test("Capacitor iOS auf dem iPad bleibt iPad", () => {
  assert.equal(isMac(win({
    Capacitor: { getPlatform: () => "ios", isNativePlatform: () => true },
    navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 },
  })), false);
});

test("isiOSAppOnMac-Flag zählt als Mac, auch wenn die Plattform ios heißt", () => {
  assert.equal(isMac(win({
    isiOSAppOnMac: true,
    Capacitor: { getPlatform: () => "ios" },
    navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 },
  })), true);
});

test("Windows und Android sind kein Mac", () => {
  assert.equal(isMac(win({ navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", platform: "Win32", maxTouchPoints: 0 } })), false);
  assert.equal(isMac(win({ Capacitor: { getPlatform: () => "android" }, navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14)", platform: "Linux armv8l", maxTouchPoints: 5 } })), false);
});
