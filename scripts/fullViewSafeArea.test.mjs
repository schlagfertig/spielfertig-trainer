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
  assert.match(chrome[0], /padding-top:\s*env\(safe-area-inset-top/);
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
