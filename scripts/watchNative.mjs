// Apple Watch: Uhr-App (watchos/SchlagfertigWatch) in das erzeugte iOS-Projekt einhängen.
//
// ios/ liegt nicht im Repo, der Lauf erzeugt es mit `npx cap add ios` + `npx cap sync ios`.
// Danach (und NACH den anderen Ergänzungen aus storeNative.mjs, die nur das App-Ziel kennen)
// kopiert dieses Skript den Uhr-Ordner nach ios/App/SchlagfertigWatch, legt ein watchOS-Ziel
// „SchlagfertigWatch“ (de.schlagfertig.app.watchkitapp) an und bettet es in die iPhone-App ein
// („Embed Watch Content“ → App.app/Watch/SchlagfertigWatch.app). Mehrfach aufrufen ist harmlos.
//
//   node scripts/watchNative.mjs embed [marketingVersion] [buildNumber]

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const WATCH_TARGET = "SchlagfertigWatch";
export const WATCH_BUNDLE_ID = "de.schlagfertig.app.watchkitapp";
export const WATCH_MIN_OS = "10.0";
export const WATERMARK_B64 = "watchos/wasserzeichen.png.b64";
export const WATERMARK_PATH = "Assets.xcassets/Wasserzeichen.imageset/wasserzeichen.png";
// Binärdateien liegen als Base64-Text im Repo (wie die Neuigkeiten-Filme) und werden beim Einhängen entpackt.
// Schriften: Space Mono Bold (Tempo-Zahl) und Figtree ExtraBold (Beschriftung), beide wie in der App (OFL).
export const BINARY_ASSETS = [
  { b64: WATERMARK_B64, out: WATERMARK_PATH },
  { b64: "watchos/fonts/SpaceMono-Bold.ttf.b64", out: "SpaceMono-Bold.ttf" },
  { b64: "watchos/fonts/Figtree-ExtraBold.ttf.b64", out: "Figtree-ExtraBold.ttf" },
];
export const WATCH_MARKER = "/* sf-watch (Schlagfertig) */";

// Feste IDs (24 Hex-Zeichen), damit der Patch bei jedem Lauf gleich aussieht.
export function watchId(n) {
  return `5CC8B8A0${n.toString(16).toUpperCase().padStart(16, "0")}`;
}

const ID = {
  group: watchId(1),
  product: watchId(2),
  target: watchId(3),
  sources: watchId(4),
  frameworks: watchId(5),
  resources: watchId(6),
  debug: watchId(7),
  release: watchId(8),
  configList: watchId(9),
  proxy: watchId(10),
  dependency: watchId(11),
  embedPhase: watchId(12),
  embedFile: watchId(13),
  fileBase: 0x100,
};

function fileType(name) {
  if (name.endsWith(".swift")) return "sourcecode.swift";
  if (name.endsWith(".xcassets")) return "folder.assetcatalog";
  if (name.endsWith(".plist")) return "text.plist.xml";
  if (name.endsWith(".xcprivacy")) return "text.xml";
  return "file";
}

/** Das Logo-Wasserzeichen liegt als Base64-Text im Repo (wie die Neuigkeiten-Filme) und wird hier zur PNG-Datei im Bilder-Katalog. */
export function writeWatermark(destDir, b64File = WATERMARK_B64) {
  if (!existsSync(b64File)) return false;
  writeFileSync(join(destDir, WATERMARK_PATH), Buffer.from(readFileSync(b64File, "utf8").trim(), "base64"));
  return true;
}

/** Alle Base64-Dateien (Logo, Schriften) in den Uhr-Ordner schreiben. Gibt die fehlenden Quellen zurück. */
export function writeBinaryAssets(destDir, assets = BINARY_ASSETS) {
  const missing = [];
  for (const a of assets) {
    if (!existsSync(a.b64)) missing.push(a.b64);
    else writeFileSync(join(destDir, a.out), Buffer.from(readFileSync(a.b64, "utf8").trim(), "base64"));
  }
  return missing;
}

/** Was im Uhr-Ordner liegt, sortiert. Info.plist wird nicht als Ressource kopiert. */
export function watchFiles(names) {
  return [...names]
    .filter((n) => !n.startsWith("."))
    .sort()
    .map((name, i) => {
      const type = fileType(name);
      const phase = type === "sourcecode.swift" ? "Sources" : name === "Info.plist" ? null : "Resources";
      return { name, type, phase, ref: watchId(ID.fileBase + i * 2), build: watchId(ID.fileBase + i * 2 + 1) };
    });
}

function settings({ version, build, debug }) {
  const lines = [
    "ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;",
    "ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor;",
    'CODE_SIGN_IDENTITY = "Apple Development";',
    "CODE_SIGN_STYLE = Automatic;",
    `CURRENT_PROJECT_VERSION = ${build};`,
    "ENABLE_PREVIEWS = YES;",
    "GENERATE_INFOPLIST_FILE = NO;",
    `INFOPLIST_FILE = ${WATCH_TARGET}/Info.plist;`,
    'LD_RUNPATH_SEARCH_PATHS = (\n\t\t\t\t\t"$(inherited)",\n\t\t\t\t\t"@executable_path/Frameworks",\n\t\t\t\t);',
    `MARKETING_VERSION = ${version};`,
    `PRODUCT_BUNDLE_IDENTIFIER = ${WATCH_BUNDLE_ID};`,
    'PRODUCT_NAME = "$(TARGET_NAME)";',
    "SDKROOT = watchos;",
    "SKIP_INSTALL = YES;",
    'SUPPORTED_PLATFORMS = "watchos watchsimulator";',
    debug ? "SWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG;" : "SWIFT_COMPILATION_MODE = wholemodule;",
    "SWIFT_EMIT_LOC_STRINGS = YES;",
    "SWIFT_VERSION = 5.0;",
    "TARGETED_DEVICE_FAMILY = 4;",
    `WATCHOS_DEPLOYMENT_TARGET = ${WATCH_MIN_OS};`,
  ];
  return lines.map((l) => `\t\t\t\t${l}`).join("\n");
}

function objectsBlock(files, { root, version, build }) {
  const t = "\t\t";
  const out = [`${t}${WATCH_MARKER}`];
  for (const f of files) {
    out.push(`${t}${f.ref} /* ${f.name} */ = {isa = PBXFileReference; lastKnownFileType = ${f.type}; path = "${f.name}"; sourceTree = "<group>"; };`);
    if (f.phase) out.push(`${t}${f.build} /* ${f.name} in ${f.phase} */ = {isa = PBXBuildFile; fileRef = ${f.ref} /* ${f.name} */; };`);
  }
  out.push(`${t}${ID.product} /* ${WATCH_TARGET}.app */ = {isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = ${WATCH_TARGET}.app; sourceTree = BUILT_PRODUCTS_DIR; };`);
  out.push(`${t}${ID.embedFile} /* ${WATCH_TARGET}.app in Embed Watch Content */ = {isa = PBXBuildFile; fileRef = ${ID.product} /* ${WATCH_TARGET}.app */; settings = {ATTRIBUTES = (RemoveHeadersOnCopy, ); }; };`);
  const list = (phase) => files.filter((f) => f.phase === phase).map((f) => `\t\t\t\t${f.build} /* ${f.name} in ${phase} */,`).join("\n");
  out.push(`${t}${ID.group} /* ${WATCH_TARGET} */ = {
			isa = PBXGroup;
			children = (
${files.map((f) => `\t\t\t\t${f.ref} /* ${f.name} */,`).join("\n")}
			);
			path = ${WATCH_TARGET};
			sourceTree = "<group>";
		};`);
  out.push(`${t}${ID.sources} /* Sources */ = {
			isa = PBXSourcesBuildPhase;
			buildActionMask = 2147483647;
			files = (
${list("Sources")}
			);
			runOnlyForDeploymentPostprocessing = 0;
		};`);
  out.push(`${t}${ID.frameworks} /* Frameworks */ = {
			isa = PBXFrameworksBuildPhase;
			buildActionMask = 2147483647;
			files = (
			);
			runOnlyForDeploymentPostprocessing = 0;
		};`);
  out.push(`${t}${ID.resources} /* Resources */ = {
			isa = PBXResourcesBuildPhase;
			buildActionMask = 2147483647;
			files = (
${list("Resources")}
			);
			runOnlyForDeploymentPostprocessing = 0;
		};`);
  out.push(`${t}${ID.target} /* ${WATCH_TARGET} */ = {
			isa = PBXNativeTarget;
			buildConfigurationList = ${ID.configList} /* Build configuration list for PBXNativeTarget "${WATCH_TARGET}" */;
			buildPhases = (
				${ID.sources} /* Sources */,
				${ID.frameworks} /* Frameworks */,
				${ID.resources} /* Resources */,
			);
			buildRules = (
			);
			dependencies = (
			);
			name = ${WATCH_TARGET};
			productName = ${WATCH_TARGET};
			productReference = ${ID.product} /* ${WATCH_TARGET}.app */;
			productType = "com.apple.product-type.application";
		};`);
  out.push(`${t}${ID.debug} /* Debug */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
${settings({ version, build, debug: true })}
			};
			name = Debug;
		};`);
  out.push(`${t}${ID.release} /* Release */ = {
			isa = XCBuildConfiguration;
			buildSettings = {
${settings({ version, build, debug: false })}
			};
			name = Release;
		};`);
  out.push(`${t}${ID.configList} /* Build configuration list for PBXNativeTarget "${WATCH_TARGET}" */ = {
			isa = XCConfigurationList;
			buildConfigurations = (
				${ID.debug} /* Debug */,
				${ID.release} /* Release */,
			);
			defaultConfigurationIsVisible = 0;
			defaultConfigurationName = Release;
		};`);
  out.push(`${t}${ID.proxy} /* PBXContainerItemProxy */ = {
			isa = PBXContainerItemProxy;
			containerPortal = ${root} /* Project object */;
			proxyType = 1;
			remoteGlobalIDString = ${ID.target};
			remoteInfo = ${WATCH_TARGET};
		};`);
  out.push(`${t}${ID.dependency} /* PBXTargetDependency */ = {
			isa = PBXTargetDependency;
			target = ${ID.target} /* ${WATCH_TARGET} */;
			targetProxy = ${ID.proxy} /* PBXContainerItemProxy */;
		};`);
  out.push(`${t}${ID.embedPhase} /* Embed Watch Content */ = {
			isa = PBXCopyFilesBuildPhase;
			buildActionMask = 2147483647;
			dstPath = "$(CONTENTS_FOLDER_PATH)/Watch";
			dstSubfolderSpec = 16;
			files = (
				${ID.embedFile} /* ${WATCH_TARGET}.app in Embed Watch Content */,
			);
			name = "Embed Watch Content";
			runOnlyForDeploymentPostprocessing = 0;
		};`);
  return out.join("\n");
}

/** Hängt `line` als letzten Eintrag an die Liste `key = ( … );` im Objekt-Block an. */
function appendToList(block, key, line) {
  const re = new RegExp(`(\\n(\\t+)${key} = \\(\\n)([\\s\\S]*?)(\\n?\\t*\\);)`);
  const m = block.match(re);
  if (!m) throw new Error(`Liste ${key} nicht gefunden`);
  const indent = `${m[2]}\t`;
  const body = m[3] ? `${m[3].replace(/\n$/, "")}\n` : "";
  return block.replace(re, `${m[1]}${body}${indent}${line}\n${m[2]});`);
}

function objectBlock(text, id) {
  const re = new RegExp(`\\t\\t${id}(?: /\\*[^*]*\\*/)? = \\{\\n[\\s\\S]*?\\n\\t\\t\\};`);
  const m = text.match(re);
  if (!m) throw new Error(`Objekt ${id} nicht gefunden`);
  return m[0];
}

function editObject(text, id, edit) {
  const block = objectBlock(text, id);
  return text.replace(block, edit(block));
}

function appTargetId(text) {
  const re = /\t\t([0-9A-F]{24}) \/\* ([^*]+) \*\/ = \{\n\t\t\tisa = PBXNativeTarget;[\s\S]*?\n\t\t\};/g;
  for (const m of text.matchAll(re)) {
    if (/\n\t\t\tproductType = "com\.apple\.product-type\.application";/.test(m[0]) && /\n\t\t\tname = App;/.test(m[0])) return m[1];
  }
  throw new Error("App-Ziel (PBXNativeTarget App) nicht gefunden");
}

/** Reiner Text-Patch an project.pbxproj. Gibt den Text unverändert zurück, wenn die Uhr schon drin ist. */
export function embedWatchTarget(text, { files, version = "1.0", build = "1" }) {
  const src = String(text || "");
  if (src.includes(WATCH_MARKER)) return src;
  const root = (src.match(/rootObject = ([0-9A-F]{24})/) || [])[1];
  if (!root) throw new Error("rootObject fehlt");
  const app = appTargetId(src);
  const project = objectBlock(src, root);
  const mainGroup = (project.match(/mainGroup = ([0-9A-F]{24})/) || [])[1];
  const products = (project.match(/productRefGroup = ([0-9A-F]{24})/) || [])[1];
  if (!mainGroup || !products) throw new Error("mainGroup/productRefGroup fehlt");

  let out = src.replace(/\n\tobjects = \{\n/, (m) => `${m}${objectsBlock(files, { root, version, build })}\n`);
  if (!out.includes(WATCH_MARKER)) throw new Error("objects-Block nicht gefunden");
  out = editObject(out, root, (b) => appendToList(b, "targets", `${ID.target} /* ${WATCH_TARGET} */,`));
  out = editObject(out, mainGroup, (b) => appendToList(b, "children", `${ID.group} /* ${WATCH_TARGET} */,`));
  out = editObject(out, products, (b) => appendToList(b, "children", `${ID.product} /* ${WATCH_TARGET}.app */,`));
  out = editObject(out, app, (b) => appendToList(b, "buildPhases", `${ID.embedPhase} /* Embed Watch Content */,`));
  out = editObject(out, app, (b) => appendToList(b, "dependencies", `${ID.dependency} /* PBXTargetDependency */,`));
  return out;
}

function schemeXml({ id, name, product, container }) {
  const ref = `
            <BuildableReference
               BuildableIdentifier = "primary"
               BlueprintIdentifier = "${id}"
               BuildableName = "${product}"
               BlueprintName = "${name}"
               ReferencedContainer = "container:${container}">
            </BuildableReference>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Scheme
   LastUpgradeVersion = "1600"
   version = "1.7">
   <BuildAction
      parallelizeBuildables = "YES"
      buildImplicitDependencies = "YES">
      <BuildActionEntries>
         <BuildActionEntry
            buildForTesting = "YES"
            buildForRunning = "YES"
            buildForProfiling = "YES"
            buildForArchiving = "YES"
            buildForAnalyzing = "YES">${ref}
         </BuildActionEntry>
      </BuildActionEntries>
   </BuildAction>
   <TestAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      shouldUseLaunchSchemeArgsEnv = "YES">
   </TestAction>
   <LaunchAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      launchStyle = "0"
      useCustomWorkingDirectory = "NO"
      ignoresPersistentStateOnLaunch = "NO"
      debugDocumentVersioning = "YES"
      debugServiceExtension = "internal"
      allowLocationSimulation = "YES">
      <BuildableProductRunnable
         runnableDebuggingMode = "0">${ref.replace(/\n {12}/g, "\n         ")}
      </BuildableProductRunnable>
   </LaunchAction>
   <ProfileAction
      buildConfiguration = "Release"
      shouldUseLaunchSchemeArgsEnv = "YES"
      savedToolIdentifier = ""
      useCustomWorkingDirectory = "NO"
      debugDocumentVersioning = "YES">
   </ProfileAction>
   <AnalyzeAction
      buildConfiguration = "Debug">
   </AnalyzeAction>
   <ArchiveAction
      buildConfiguration = "Release"
      revealArchiveInOrganizer = "YES">
   </ArchiveAction>
</Scheme>
`;
}

/**
 * Kopiert die Uhr ins iOS-Projekt, patcht project.pbxproj und legt geteilte Schemes an.
 * Ein geteiltes Scheme schaltet bei xcodebuild das automatische „App“-Scheme ab, deshalb
 * werden beide geschrieben (App unverändert wie automatisch erzeugt, plus SchlagfertigWatch).
 */
export function applyWatchApp({
  src = "watchos/SchlagfertigWatch",
  projectDir = "ios/App",
  version = "1.0",
  build = "1",
} = {}) {
  const pbxprojPath = join(projectDir, "App.xcodeproj/project.pbxproj");
  for (const p of [src, pbxprojPath]) {
    if (!existsSync(p)) {
      console.error(`Datei fehlt: ${p}`);
      return 1;
    }
  }
  const dest = join(projectDir, WATCH_TARGET);
  rmSync(dest, { recursive: true, force: true });
  cpSync(src, dest, { recursive: true });
  const missing = writeBinaryAssets(dest);
  if (missing.length) {
    console.error(`Datei fehlt: ${missing.join(", ")}`);
    return 1;
  }
  const files = watchFiles(readdirSync(dest));
  if (!files.some((f) => f.name === "Info.plist") || !files.some((f) => f.phase === "Sources")) {
    console.error("Uhr-Ordner unvollständig (Info.plist/Swift fehlt)");
    return 1;
  }
  const prev = readFileSync(pbxprojPath, "utf8");
  let next;
  try {
    next = embedWatchTarget(prev, { files, version, build });
  } catch (e) {
    console.error(`Uhr einhängen gescheitert: ${e.message}`);
    return 1;
  }
  if (next !== prev) writeFileSync(pbxprojPath, next);
  const schemes = join(projectDir, "App.xcodeproj/xcshareddata/xcschemes");
  mkdirSync(schemes, { recursive: true });
  const container = "App.xcodeproj";
  writeFileSync(join(schemes, "App.xcscheme"), schemeXml({ id: appTargetId(next), name: "App", product: "App.app", container }));
  writeFileSync(join(schemes, `${WATCH_TARGET}.xcscheme`), schemeXml({ id: ID.target, name: WATCH_TARGET, product: `${WATCH_TARGET}.app`, container }));
  console.log(`Apple Watch: ${WATCH_TARGET} (${WATCH_BUNDLE_ID}, watchOS ${WATCH_MIN_OS}+, ${version} (${build})) in App eingebettet, ${files.length} Dateien`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const [cmd, version, build] = process.argv.slice(2);
  if (cmd !== "embed") {
    console.error("Aufruf: node scripts/watchNative.mjs embed [marketingVersion] [buildNumber]");
    process.exit(2);
  }
  process.exit(applyWatchApp({ version: version || "1.0", build: build || "1" }));
}
