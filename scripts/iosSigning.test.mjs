import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  keyPem,
  patchProject,
  certsToRevoke,
  cleanupTargets,
  olderCiTargets,
  isAlreadyRevoked,
  subjectCn,
  withTransientRetries,
  isTransientHttpStatus,
  keptIds,
  extraProfileName,
  bundleIdName,
  isCiProfileName,
} from "./iosSigning.mjs";

function derBase64(cn) {
  const dir = mkdtempSync(join(tmpdir(), "sf-cert-"));
  const der = join(dir, "c.der");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048",
    "-keyout", join(dir, "k.pem"), "-out", der, "-outform", "DER",
    "-days", "1", "-nodes", "-subj", `/CN=${cn}/O=Schlagfertig/C=DE`,
  ], { stdio: "ignore" });
  return readFileSync(der).toString("base64");
}

test("keyPem baut PEM mit 64er-Zeilen, auch ohne Umbrüche", () => {
  const body = "A".repeat(150);
  const pem = keyPem(`-----BEGIN PRIVATE KEY----- ${body} -----END PRIVATE KEY-----`);
  const lines = pem.trim().split("\n");
  assert.equal(lines[0], "-----BEGIN PRIVATE KEY-----");
  assert.equal(lines.at(-1), "-----END PRIVATE KEY-----");
  assert.deepEqual(lines.slice(1, -1).map((l) => l.length), [64, 64, 22]);
  assert.throws(() => keyPem(""));
});

test("patchProject ändert nur das App-Ziel", () => {
  const app = "\t\t\tbuildSettings = {\n\t\t\t\tCODE_SIGN_STYLE = Automatic;\n\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n\t\t\t\tMARKETING_VERSION = 1.0;\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = de.schlagfertig.app;\n\t\t\t};";
  const other = "\t\t\tbuildSettings = {\n\t\t\t\tCODE_SIGN_IDENTITY = \"iPhone Developer\";\n\t\t\t};";
  const out = patchProject(`${other}\n${app}`, { team: "T1", profile: "P 1", version: "1.4", build: "9" });
  assert.ok(out.startsWith(other));
  assert.match(out, /CODE_SIGN_STYLE = Manual;/);
  assert.doesNotMatch(out, /Automatic/);
  assert.match(out, /DEVELOPMENT_TEAM = T1;/);
  assert.match(out, /PROVISIONING_PROFILE_SPECIFIER = "P 1";/);
  assert.match(out, /CURRENT_PROJECT_VERSION = 9;/);
  assert.match(out, /MARKETING_VERSION = 1\.4;/);
  assert.throws(() => patchProject(other, { team: "T", profile: "P", version: "1", build: "1" }));
});

test("Aufräumen löscht weder Profil noch Signatur-Zertifikat", () => {
  assert.deepEqual(cleanupTargets({ certId: "CERT", profileId: "PROF" }), []);
});

test("revoke-old: CI-Profile und deren Zertifikate, nie das aktuelle und nie fremde", () => {
  const ciDer = derBase64("Schlagfertig CI");
  const humanDer = derBase64("Apple Distribution: Thomas Schuster (C88F8KZZJU)");
  assert.equal(subjectCn(ciDer), "Schlagfertig CI");
  assert.equal(subjectCn(humanDer), "Apple Distribution: Thomas Schuster (C88F8KZZJU)");
  const certificates = [
    { id: "OLD_NAME", attributes: { certificateType: "DISTRIBUTION", name: "Schlagfertig CI" } },
    { id: "BY_SUBJECT", attributes: { certificateType: "DISTRIBUTION", name: "Apple Distribution", certificateContent: ciDer } },
    { id: "KEEP", attributes: { certificateType: "DISTRIBUTION", name: "Apple Distribution: Thomas Schuster (C88F8KZZJU)", certificateContent: humanDer } },
    { id: "HUMAN", attributes: { certificateType: "DISTRIBUTION", name: "Apple Distribution: Thomas Schuster (C88F8KZZJU)", certificateContent: humanDer, serialNumber: "45461991478646459404326450668137136" } },
    { id: "DEV", attributes: { certificateType: "DEVELOPMENT", name: "Schlagfertig CI" } },
  ];
  const profiles = [
    { id: "P_OLD", attributes: { name: "Schlagfertig CI 41037019675" }, relationships: { certificates: { data: [{ id: "FROM_PROFILE" }] } } },
    { id: "P_KEEP", attributes: { name: "Schlagfertig CI 999" }, relationships: { certificates: { data: [{ id: "KEEP" }] } } },
    { id: "P_HUMAN", attributes: { name: "App Store" }, relationships: { certificates: { data: [{ id: "HUMAN" }] } } },
  ];
  const targets = olderCiTargets({
    profiles,
    certificates,
    keepCertIds: ["KEEP"],
    keepProfileIds: ["P_KEEP"],
  });
  assert.deepEqual(targets.profileIds, ["P_OLD"]);
  assert.deepEqual(targets.certIds.sort(), ["BY_SUBJECT", "FROM_PROFILE", "OLD_NAME", "RMQ8P8T398"].sort());
  assert.equal(targets.certIds.includes("HUMAN"), false);
  assert.equal(targets.certIds.includes("KEEP"), false);
  assert.equal(certsToRevoke(certificates, { keepIds: ["KEEP"] }).some((c) => c.id === "HUMAN"), false);
  assert.equal(isAlreadyRevoked(404, "gone"), true);
  assert.equal(isAlreadyRevoked(409, 'This certificate cannot be revoked because it is not in an &quot;issued&quot; state.'), true);
  assert.equal(isAlreadyRevoked(409, "still in use"), false);
  assert.equal(isAlreadyRevoked(500, "issued"), false);
});

test("Warten: HTTP 5xx ein paar Mal wiederholen, 4xx nicht", async () => {
  assert.equal(isTransientHttpStatus(500), true);
  assert.equal(isTransientHttpStatus(503), true);
  assert.equal(isTransientHttpStatus(401), false);
  assert.equal(isTransientHttpStatus("nope"), false);

  let calls = 0;
  const ok = await withTransientRetries(async () => {
    calls += 1;
    if (calls < 3) {
      const e = new Error("GET /v1/builds -> HTTP 500: {}");
      e.status = 500;
      throw e;
    }
    return "VALID";
  }, { retries: 4, sleepFn: async () => {} });
  assert.equal(ok, "VALID");
  assert.equal(calls, 3);

  let denied = 0;
  const e = new Error("HTTP 401");
  e.status = 401;
  await assert.rejects(() => withTransientRetries(async () => {
    denied += 1;
    throw e;
  }, { retries: 4, sleepFn: async () => {} }));
  assert.equal(denied, 1);

  let exhausted = 0;
  await assert.rejects(() => withTransientRetries(async () => {
    exhausted += 1;
    const err = new Error("HTTP 502");
    err.status = 502;
    throw err;
  }, { retries: 2, sleepFn: async () => {} }));
  assert.equal(exhausted, 3);
});

test("Uhr: Profile weiterer Kennungen bleiben beim Aufräumen älterer Läufe", () => {
  const ids = { certId: "C1", profileId: "P_APP", profileName: "Schlagfertig CI 7", extra: [{ bundleId: "de.schlagfertig.app.watchkitapp", profileId: "P_WATCH", profileName: "Schlagfertig CI 7 Watch" }] };
  assert.deepEqual(keptIds(ids), { certIds: ["C1"], profileIds: ["P_APP", "P_WATCH"] });
  assert.deepEqual(keptIds({ certId: "C1", profileId: "P_APP" }), { certIds: ["C1"], profileIds: ["P_APP"] });
  assert.equal(extraProfileName("Schlagfertig CI 7", "de.schlagfertig.app.watchkitapp"), "Schlagfertig CI 7 Watch");
  assert.equal(isCiProfileName(extraProfileName("Schlagfertig CI 7", "de.schlagfertig.app.watchkitapp")), true);
  assert.equal(bundleIdName("de.schlagfertig.app.watchkitapp"), "Schlagfertig Watch");
  const profiles = [
    { id: "P_APP", attributes: { name: "Schlagfertig CI 7" }, relationships: { certificates: { data: [{ id: "C1" }] } } },
    { id: "P_WATCH", attributes: { name: "Schlagfertig CI 7 Watch" }, relationships: { certificates: { data: [{ id: "C1" }] } } },
    { id: "P_OLD_WATCH", attributes: { name: "Schlagfertig CI 6 Watch" }, relationships: { certificates: { data: [{ id: "C0" }] } } },
  ];
  const t = olderCiTargets({ profiles, certificates: [], keepCertIds: keptIds(ids).certIds, keepProfileIds: keptIds(ids).profileIds });
  assert.deepEqual(t.profileIds, ["P_OLD_WATCH"]);
  assert.equal(t.certIds.includes("C1"), false);
});

test("patchProject mit Uhr-Kennung: jedes Ziel bekommt sein eigenes Profil", () => {
  const app = "\t\t\tbuildSettings = {\n\t\t\t\tCODE_SIGN_STYLE = Automatic;\n\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n\t\t\t\tMARKETING_VERSION = 1.0;\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = de.schlagfertig.app;\n\t\t\t};";
  const watch = "\t\t\tbuildSettings = {\n\t\t\t\tCODE_SIGN_IDENTITY = \"Apple Development\";\n\t\t\t\tCODE_SIGN_STYLE = Automatic;\n\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n\t\t\t\tMARKETING_VERSION = 1.0;\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = de.schlagfertig.app.watchkitapp;\n\t\t\t};";
  let out = patchProject(app + "\n" + watch + "\n" + watch, { team: "T1", profile: "CI 7", version: "1.7.0", build: "56" });
  out = patchProject(out, { team: "T1", profile: "CI 7 Watch", version: "1.7.0", build: "56", bundleId: "de.schlagfertig.app.watchkitapp" });
  assert.equal((out.match(/PROVISIONING_PROFILE_SPECIFIER = "CI 7";/g) || []).length, 1);
  assert.equal((out.match(/PROVISIONING_PROFILE_SPECIFIER = "CI 7 Watch";/g) || []).length, 2);
  assert.equal((out.match(/CODE_SIGN_STYLE = Manual;/g) || []).length, 3);
  assert.equal((out.match(/CURRENT_PROJECT_VERSION = 56;/g) || []).length, 3);
  assert.equal((out.match(/MARKETING_VERSION = 1\.7\.0;/g) || []).length, 3);
  assert.doesNotMatch(out, /Automatic|Apple Development/);
  assert.throws(() => patchProject(app, { team: "T", profile: "P", version: "1", build: "1", bundleId: "de.schlagfertig.app.watchkitapp" }));
});
