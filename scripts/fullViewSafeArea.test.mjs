import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const archive = readFileSync(join(root, "src/embedded/Archive.jsx"), "utf8");
const zoom = readFileSync(join(root, "src/lib/ZoomView.jsx"), "utf8");
const html = readFileSync(join(root, "index.html"), "utf8");

test("index.html nutzt viewport-fit=cover (Safe-Area auf dem iPhone)", () => {
  assert.match(html, /<meta\s+name="viewport"[^>]*viewport-fit=cover/);
});

test("Noten-Vollbild: Titel und Werkzeugleiste liegen unter der Statusleiste", () => {
  assert.match(archive, /className="arch-full-chrome"/);
  const chrome = archive.match(/\.arch-full-chrome\s*\{[^}]+\}/);
  assert.ok(chrome, "CSS für .arch-full-chrome fehlt");
  assert.match(chrome[0], /padding-top:\s*var\(--sf-safe-top\)/);
  // Safe-Area sitzt am Chrome-Block, nicht noch einmal an der Titelzeile (sonst Doppelabstand).
  const bar = archive.match(/\.arch-full-bar\s*\{[^}]+\}/);
  assert.ok(bar, "CSS für .arch-full-bar fehlt");
  assert.doesNotMatch(bar[0], /safe-area-inset-top/);
  assert.match(archive, /body:has\(\.arch-full\)\s+\.page\.tool\s*>\s*\.top/);
});

test("Noten-Vollbild: auf iPhone kein requestFullscreen (native ×-Leiste)", () => {
  assert.match(archive, /iPad\|iPhone\|iPod/);
  assert.match(archive, /if \(ios\) return undefined;/);
  assert.match(archive, /el\?\.requestFullscreen/);
});

test("Zoom-Leiste bleibt über der Home-Anzeige (safe-area-inset-bottom)", () => {
  assert.match(zoom, /\.zv-ctl[^}]*safe-area-inset-bottom/);
});

test("--sf-safe-top: iPhone bleibt bei env(), iPad mindestens 24px, Mac ausgenommen", () => {
  const css = readFileSync(join(root, "src/styles.css"), "utf8");
  assert.match(css, /:root\s*\{[^}]*--sf-safe-top:\s*env\(safe-area-inset-top,\s*0px\)/s);
  assert.match(
    css,
    /@media\s*\(min-width:\s*768px\)\s*and\s*\(min-height:\s*600px\)\s*\{\s*html:not\(\.sf-mac\)\s*\{\s*--sf-safe-top:\s*max\(env\(safe-area-inset-top,\s*0px\),\s*24px\)/,
  );
  // iPhone-Default ist nur env(), ohne 24px-Minimum (sonst doppelter Abstand zur Notch).
  const def = css.match(/:root\s*\{[^}]+\}/s);
  assert.ok(def, ":root fehlt");
  assert.match(def[0], /--sf-safe-top:\s*env\(safe-area-inset-top,\s*0px\)/);
  assert.doesNotMatch(def[0], /--sf-safe-top:\s*max\(/);
});

test("PR #53: Hand-Control-Kopfzeile bleibt top: 0 (Safe-Area sitzt am Seiten-Padding)", () => {
  const jsx = readFileSync(join(root, "src/embedded/StickControl.jsx"), "utf8");
  assert.match(jsx, /\.page:has\(\.stick-wrap\) \.top \{ top: 0; \}/);
  assert.match(jsx, /Seiten-Padding enthält schon safe-area-inset-top/);
});
