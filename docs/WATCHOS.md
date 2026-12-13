# Apple Watch für Schlagfertig

Stand: 13. Dezember 2026. Nichts ist bei Apple eingereicht, nichts ist in TestFlight. `ios-testflight.yml` ist in diesem Branch für die Uhr vorbereitet (siehe unten), auf feat/ios-jahresabo unverändert.

## Was die Uhr kann (erste Version)

- Metronom fürs Handgelenk: die Eins klopft kräftig (`WKHapticType.start`), die anderen Schläge kurz (`.click`).
- Hauptbildschirm = nur das Rad (wie das SpinDial der iPhone-App): Teal-Ring, Tempo in der Mitte, Tempo 30–260. Tippen = Start/Stopp (wie in der App), Krone oder Drehen am Ring = Tempo. Läuft es, ist das Rad Teal gefüllt und blitzt auf jedem Schlag kurz auf (die Eins in Gold); kleine Punkte zeigen den Schlag.
- Ein kleiner Pfeil unter dem Rad öffnet „Einstellungen“: Taktart 2/4 · 3/4 · 4/4 · 5/4 und Ton an/aus. Zurück mit dem Pfeil oben links oder Wischen.
- Im Hintergrund ganz leicht (7 %) das Logo als Wasserzeichen: `public/logo-kit.png` einfarbig weiß, als Base64 in `watchos/wasserzeichen.png.b64`; `watchNative.mjs embed` macht daraus die PNG im Bilder-Katalog.
- „Ton an“ mischt einen kurzen Klick dazu (Lautsprecher oder Kopfhörer an der Uhr). Am Set gewinnt das Klopfen.
- Letzte Einstellung (Tempo, Taktart, Ton) bleibt gespeichert.
- Farben: Anthrazit `#161A1D`, Teal `#5CC8B8`, Grau `#8A969C`, Gold `#E8B84B` sparsam.
- Absichtlich nicht drin: NoClick, Tempo steigern, Kauf/Vollversion, Englisch, Einzählen, Kopplung mit dem iPhone.

Name auf der Uhr: „Schlagfertig“ (ohne ‽, sonst unleserlich).

## Bildschirm bleibt dran: WKExtendedRuntimeSession („mindfulness“)

Ohne Hilfe schläft eine Uhr-App ein, sobald das Handgelenk sinkt, und das Klopfen stoppt.

- Gewählt: `WKExtendedRuntimeSession` mit Sitzungsart **mindfulness** (`WKBackgroundModes` = `mindfulness` in `Info.plist`). Die App bleibt beim Senken des Handgelenks die vorderste App und läuft weiter; Klopfen und Ton gehen weiter, der Bildschirm dimmt nur. Hebt man das Handgelenk, ist das Metronom sofort da. Bis 1 Stunde je Start.
- Nicht gewählt: `HKWorkoutSession`. Bräuchte HealthKit (Zusatzrecht an der App-ID, Health-Freigabe-Dialog, Workout landet in der Fitness-App). Für ein Metronom unnötig und schwerer durch die Prüfung.
- Den Bildschirm dauerhaft hell halten kann keine Uhr-App, das entscheidet watchOS.
- Drückt man die Krone (App verlassen) oder ist die Stunde um, hält das Metronom sauber an. Kurz vor Ablauf kommt ein deutliches Klopfen.

## Wie der Takt gerechnet wird

Jeder Schlag hat eine feste Uhrzeit: Start + Schlagnummer × Abstand (`BeatClock`). Ein Tempowechsel lässt den nächsten Schlag liegen, erst die danach rücken. Das Klopfen geht 12 ms vor der Zeit raus (Taptic Engine), der Ton wird einen Schlag vorher an die Ausgabe übergeben. Verpasst die Uhr Schläge, geht es auf der Eins weiter, ohne Nachholen.

## Wie die Uhr ins iPhone-Paket kommt

`ios/` liegt nicht im Repo, die Läufe erzeugen es (`npx cap add ios`, `npx cap sync ios`, dann `scripts/storeNative.mjs`).

Danach, als **letzte** Ergänzung: `node scripts/watchNative.mjs embed <Version> <Build>`.

- kopiert `watchos/SchlagfertigWatch` nach `ios/App/SchlagfertigWatch`,
- legt im `App.xcodeproj` das watchOS-Ziel `SchlagfertigWatch` an (Bundle `de.schlagfertig.app.watchkitapp`, watchOS 10.0+, SwiftUI, eine einzige Uhr-App ohne Extension),
- setzt es als Abhängigkeit der iPhone-App und bettet es ein („Embed Watch Content“ → `App.app/Watch/SchlagfertigWatch.app`),
- schreibt geteilte Schemes `App` und `SchlagfertigWatch`.

Mehrfach aufrufen ist harmlos. `Info.plist`: `WKCompanionAppBundleIdentifier = de.schlagfertig.app`, `WKApplication = true`, kein `WKWatchOnly`.

watchOS 10 heißt: iPhone mit iOS 17+. Wer iOS 15/16 hat, behält die iPhone-App ohne Uhr.

## Prüf-Build ohne Upload

`.github/workflows/watch-check.yml` (Runner `xcode-27`, keine Secrets): Web-Build, `ios/` erzeugen wie im TestFlight-Lauf, Uhr einhängen, watchOS-Plattform bei Bedarf nachladen, Uhr für den Simulator bauen, iPhone-App mit Uhr unsigniert für Geräte bauen (prüft `App.app/Watch/…` und die Architekturen), zwei Simulator-Fotos. Artefakt `watch-check`. Läuft bei Push auf den Watch-Branch oder per Knopf.

## TestFlight mit Uhr (vorbereitet 13.12.2026, noch nicht gelaufen)

`ios-testflight.yml` erkennt die Uhr selbst: Liegt `watchos/SchlagfertigWatch` (und `scripts/watchNative.mjs`) im Branch, kommt die Uhr mit. Auf Branches ohne Uhr läuft alles wie bisher.

1. Nach cap sync und allen `storeNative.mjs`-Schritten: `node scripts/watchNative.mjs embed <Version> <Build>`, setzt `WATCH_BUNDLE_ID`, lädt bei Bedarf die watchOS-Plattform.
2. `iosSigning.mjs create <csr> <ordner> de.schlagfertig.app de.schlagfertig.app.watchkitapp`: ein Zertifikat, App-Profil wie bisher, dann Uhr-Kennung anlegen falls sie fehlt (`POST /v1/bundleIds`, Plattform IOS, Name „Schlagfertig Watch“, keine Capabilities) und zweites App-Store-Profil „Schlagfertig CI <Lauf> Watch“. Beide Profil-IDs stehen in `ids.json` (`extra[]`), `revoke-old` behält sie; der nächste Lauf räumt sie wie gewohnt auf.
3. `iosSigning.mjs project … <bundleId>`: zweiter Aufruf für das Uhr-Ziel (manuell, Uhr-Profil, gleiche Version und Build-Nummer).
4. `ExportOptions.plist` mit beiden Kennungen; nach dem Export Prüfung, dass `App.app/Watch/SchlagfertigWatch.app` im IPA liegt.
5. `watch-check.yml` prüft den Signatur-Patch trocken an einer Kopie des echten Projekts.

In App Store Connect keine neue App. Für TestFlight keine Uhr-Bilder nötig; erst beim Einreichen einer Version mit Uhr braucht der Reiter „Apple Watch“ Bildschirmfotos (Release + Tom).
