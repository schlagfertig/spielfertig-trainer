# Apple Watch für Schlagfertig

Stand: 3. Dezember 2026. Nichts ist bei Apple eingereicht, nichts ist in TestFlight. Der iPhone-Lauf `ios-testflight.yml` ist unverändert.

## Was die Uhr kann (erste Version)

- Metronom fürs Handgelenk: die Eins klopft kräftig (`WKHapticType.start`), die anderen Schläge kurz (`.click`).
- Tempo 30–260 mit der Krone (wie das SpinDial auf dem iPhone), große Zahl in Teal.
- Start/Stopp, Taktart per Tippen: 2/4, 3/4, 4/4, 5/4. Punkte zeigen den Schlag, Gold nur auf der laufenden Eins.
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

## Was für einen echten TestFlight-Build noch fehlt (nur mit Toms Go)

1. Bundle-ID `de.schlagfertig.app.watchkitapp` im Developer-Konto. Kann der Lauf selbst über die App-Store-Connect-API anlegen (`POST /v1/bundleIds`, Plattform IOS), siehe unten. Keine Zusatzrechte (Capabilities) nötig.
2. `scripts/iosSigning.mjs create`: im selben Aufruf ein zweites App-Store-Profil für die Uhr-ID mit demselben Zertifikat („Schlagfertig CI <Lauf> Watch“), beide Profil-IDs in `ids.json` behalten (sonst löscht `revoke-old` das eigene Profil).
3. `iosSigning.mjs project`: auch das Uhr-Ziel auf manuelle Signatur, Uhr-Profil, gleiche Version und Build-Nummer wie die iPhone-App.
4. `ios-testflight.yml`: Uhr-Einhängen nach den Plugin-Schritten und vor „Zertifikat + Profil“, watchOS-Plattform sicherstellen, in `ExportOptions.plist` beide Kennungen unter `provisioningProfiles`.
5. In App Store Connect keine neue App. Für TestFlight keine Uhr-Bilder nötig; erst beim Einreichen einer Version mit Uhr braucht der Reiter „Apple Watch“ Bildschirmfotos (Lotse + Tom).

Ohne diese Schritte scheitert der Upload, deshalb bleibt die Uhr bis dahin aus dem TestFlight-Lauf heraus.
