import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { embedWatchTarget, watchFiles, watchId, writeWatermark, writeBinaryAssets, BINARY_ASSETS, WATCH_BUNDLE_ID, WATCH_MARKER, WATERMARK_PATH } from "./watchNative.mjs";
import { mkdtempSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Gekürzte Form des Capacitor-7-Projekts (ios/App/App.xcodeproj/project.pbxproj).
const SAMPLE = `// !$*UTF8*$!
{
	archiveVersion = 1;
	classes = {
	};
	objectVersion = 48;
	objects = {

/* Begin PBXGroup section */
		504EC2FB1FED79650016851F = {
			isa = PBXGroup;
			children = (
				504EC3061FED79650016851F /* App */,
				504EC3051FED79650016851F /* Products */,
			);
			sourceTree = "<group>";
		};
		504EC3051FED79650016851F /* Products */ = {
			isa = PBXGroup;
			children = (
				504EC3041FED79650016851F /* App.app */,
			);
			name = Products;
			sourceTree = "<group>";
		};
/* End PBXGroup section */

/* Begin PBXNativeTarget section */
		504EC3031FED79650016851F /* App */ = {
			isa = PBXNativeTarget;
			buildConfigurationList = 504EC3161FED79650016851F /* Build configuration list for PBXNativeTarget "App" */;
			buildPhases = (
				504EC3001FED79650016851F /* Sources */,
				504EC3021FED79650016851F /* Resources */,
			);
			buildRules = (
			);
			dependencies = (
			);
			name = App;
			productName = App;
			productReference = 504EC3041FED79650016851F /* App.app */;
			productType = "com.apple.product-type.application";
		};
/* End PBXNativeTarget section */

/* Begin PBXProject section */
		504EC2FC1FED79650016851F /* Project object */ = {
			isa = PBXProject;
			mainGroup = 504EC2FB1FED79650016851F;
			productRefGroup = 504EC3051FED79650016851F /* Products */;
			targets = (
				504EC3031FED79650016851F /* App */,
			);
		};
/* End PBXProject section */
	};
	rootObject = 504EC2FC1FED79650016851F /* Project object */;
}
`;

const files = watchFiles(["ContentView.swift", "Assets.xcassets", "Info.plist", "PrivacyInfo.xcprivacy", ".DS_Store"]);

test("watchFiles: Swift in Sources, Assets/Privacy in Resources, Info.plist nirgends", () => {
  const by = Object.fromEntries(files.map((f) => [f.name, f.phase]));
  assert.deepEqual(by, { "Assets.xcassets": "Resources", "ContentView.swift": "Sources", "Info.plist": null, "PrivacyInfo.xcprivacy": "Resources" });
  for (const f of files) assert.match(f.ref, /^[0-9A-F]{24}$/);
});

test("embedWatchTarget: Ziel, Abhängigkeit und Embed Watch Content", () => {
  const out = embedWatchTarget(SAMPLE, { files, version: "1.6.1", build: "45" });
  const target = watchId(3);
  assert.ok(out.includes(WATCH_MARKER));
  assert.match(out, new RegExp(`targets = \\(\\n\\t+504EC3031FED79650016851F /\\* App \\*/,\\n\\t+${target} /\\* SchlagfertigWatch \\*/,\\n\\t+\\);`));
  assert.match(out, /dstPath = "\$\(CONTENTS_FOLDER_PATH\)\/Watch";\n\t+dstSubfolderSpec = 16;/);
  assert.match(out, new RegExp(`dependencies = \\(\\n\\t+${watchId(11)} /\\* PBXTargetDependency \\*/,`));
  assert.match(out, new RegExp(`${watchId(12)} /\\* Embed Watch Content \\*/,\\n\\t+\\);\\n\\t+buildRules`));
  assert.ok(out.includes(`PRODUCT_BUNDLE_IDENTIFIER = ${WATCH_BUNDLE_ID};`));
  assert.ok(out.includes("SDKROOT = watchos;"));
  assert.ok(out.includes("WATCHOS_DEPLOYMENT_TARGET = 10.0;"));
  assert.ok(out.includes("MARKETING_VERSION = 1.6.1;") && out.includes("CURRENT_PROJECT_VERSION = 45;"));
  // iPhone-Ziel bleibt die einzige Stelle mit genau de.schlagfertig.app (iosSigning.patchProject).
  assert.equal((out.match(/PRODUCT_BUNDLE_IDENTIFIER = de\.schlagfertig\.app;/g) || []).length, 0);
  // Klammern bleiben ausgeglichen.
  assert.equal((out.match(/\{/g) || []).length, (out.match(/\}/g) || []).length);
  assert.equal((out.match(/\(/g) || []).length, (out.match(/\)/g) || []).length);
});

test("embedWatchTarget ist idempotent", () => {
  const once = embedWatchTarget(SAMPLE, { files });
  assert.equal(embedWatchTarget(once, { files }), once);
});

test("Uhr-Info.plist: Begleitung zu de.schlagfertig.app, Achtsamkeits-Sitzung, nicht Watch-only", () => {
  const plist = readFileSync("watchos/SchlagfertigWatch/Info.plist", "utf8");
  assert.match(plist, /<key>WKCompanionAppBundleIdentifier<\/key>\s*<string>de\.schlagfertig\.app<\/string>/);
  assert.match(plist, /<key>WKBackgroundModes<\/key>\s*<array>\s*<string>mindfulness<\/string>\s*<\/array>/);
  assert.doesNotMatch(plist, /WKWatchOnly/);
  assert.match(plist, /<key>WKApplication<\/key>\s*<true\/>/);
});

test("Uhr: kein NoClick und kein Kauf im Code", () => {
  for (const f of ["ContentView.swift", "DialView.swift", "MetronomeEngine.swift", "Theme.swift"]) {
    const src = readFileSync(`watchos/SchlagfertigWatch/${f}`, "utf8");
    assert.doesNotMatch(src, /NoClick|noClick|StoreKit/);
  }
});

test("Uhr-Ziel nach dem Einhängen: iosSigning project stellt es auf manuell mit Uhr-Profil", async () => {
  const { patchProject } = await import("./iosSigning.mjs");
  const out = patchProject(embedWatchTarget(SAMPLE, { files, version: "1.7.0", build: "56" }), {
    team: "T1", profile: "Schlagfertig CI 7 Watch", version: "1.7.0", build: "56", bundleId: WATCH_BUNDLE_ID,
  });
  assert.equal((out.match(/PROVISIONING_PROFILE_SPECIFIER = "Schlagfertig CI 7 Watch";/g) || []).length, 2);
  assert.equal((out.match(/CODE_SIGN_STYLE = Manual;/g) || []).length, 2);
  assert.doesNotMatch(out, /Apple Development|CODE_SIGN_STYLE = Automatic/);
  assert.equal((out.match(/CURRENT_PROJECT_VERSION = 56;/g) || []).length, 2);
});

test("Uhr: Logo-Wasserzeichen wird aus Base64 zur PNG im Bilder-Katalog", () => {
  const dir = mkdtempSync(join(tmpdir(), "sf-watch-"));
  mkdirSync(join(dir, "Assets.xcassets/Wasserzeichen.imageset"), { recursive: true });
  assert.equal(writeWatermark(dir, "watchos/wasserzeichen.png.b64"), true);
  const png = readFileSync(join(dir, WATERMARK_PATH));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.ok(existsSync("watchos/SchlagfertigWatch/Assets.xcassets/Wasserzeichen.imageset/Contents.json"));
  assert.equal(writeWatermark(dir, "gibt-es-nicht.b64"), false);
});

test("Uhr: Hauptbildschirm ist nur das Rad, Einstellungen (Taktart, Ton) liegen hinter dem Pfeil", () => {
  const main = readFileSync("watchos/SchlagfertigWatch/ContentView.swift", "utf8");
  const dial = readFileSync("watchos/SchlagfertigWatch/DialView.swift", "utf8");
  assert.match(main, /struct SettingsView/);
  assert.match(main, /chevron\.right/);
  assert.match(main, /engine\.setMeter/);
  assert.match(main, /engine\.setSound/);
  assert.match(dial, /struct DialView/);
  assert.match(dial, /Image\("Wasserzeichen"\)/);
  assert.match(dial, /SpaceMono-Bold/);
  assert.match(dial, /Figtree-ExtraBold/);
  assert.match(dial, /ZUM EINSTELLEN DREHEN/);
});

test("Uhr: Schriften (Space Mono, Figtree) und Logo werden aus Base64 entpackt", () => {
  const dir = mkdtempSync(join(tmpdir(), "sf-watch-"));
  mkdirSync(join(dir, "Assets.xcassets/Wasserzeichen.imageset"), { recursive: true });
  assert.deepEqual(writeBinaryAssets(dir), []);
  for (const a of BINARY_ASSETS) assert.ok(readFileSync(join(dir, a.out)).length > 1000, a.out);
  const ttf = readFileSync(join(dir, "SpaceMono-Bold.ttf"));
  assert.ok([0x00010000, 0x74727565].includes(ttf.readUInt32BE(0)), "TrueType");
  assert.deepEqual(writeBinaryAssets(dir, [{ b64: "gibt-es-nicht.b64", out: "x" }]), ["gibt-es-nicht.b64"]);
});
