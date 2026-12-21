// iOS: Schlagfertig darf prüfen, ob Schlagfertig Live installiert ist (canOpenUrl „schlagfertiglive://“).
// Dafür muss das Schema in Info.plist unter LSApplicationQueriesSchemes stehen, sonst meldet iOS immer „nicht installiert“.
// Der iOS-Ordner entsteht erst im Build (npx cap add ios). Aufruf im Workflow nach „cap add ios“:
//   node scripts/iosLiveScheme.mjs            (Standard: ios/App/App/Info.plist)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LIVE_QUERY_SCHEME = "schlagfertiglive";

// Fügt das Schema ein (idempotent). Gibt den neuen Plist-Text zurück.
export function ensureLiveQueryScheme(xml, scheme = LIVE_QUERY_SCHEME) {
  const key = /<key>LSApplicationQueriesSchemes<\/key>\s*<array>([\s\S]*?)<\/array>/;
  const m = key.exec(xml);
  if (m) {
    if (new RegExp(`<string>\\s*${scheme}\\s*</string>`).test(m[1])) return xml;
    return xml.replace(key, (all) => all.replace(/<\/array>$/, `\t<string>${scheme}</string>\n\t</array>`));
  }
  if (/<key>LSApplicationQueriesSchemes<\/key>\s*<array\s*\/>/.test(xml)) {
    return xml.replace(/<key>LSApplicationQueriesSchemes<\/key>\s*<array\s*\/>/, `<key>LSApplicationQueriesSchemes</key>\n\t<array>\n\t\t<string>${scheme}</string>\n\t</array>`);
  }
  const end = xml.lastIndexOf("</dict>");
  if (end < 0) throw new Error("Info.plist: kein <dict> gefunden");
  return `${xml.slice(0, end)}\t<key>LSApplicationQueriesSchemes</key>\n\t<array>\n\t\t<string>${scheme}</string>\n\t</array>\n${xml.slice(end)}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2] || "ios/App/App/Info.plist";
  const before = readFileSync(file, "utf8");
  const after = ensureLiveQueryScheme(before);
  if (after !== before) writeFileSync(file, after);
  if (!after.includes(`<string>${LIVE_QUERY_SCHEME}</string>`)) { console.error("LSApplicationQueriesSchemes fehlt"); process.exit(1); }
  console.log(after === before ? "Info.plist: schlagfertiglive war schon drin" : "Info.plist: schlagfertiglive ergänzt");
}
