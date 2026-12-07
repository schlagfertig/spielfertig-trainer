# Store-Hülle (Capacitor)

Die Web-App bleibt die Quelle. iOS/Android sind eine native Schale um `dist/`.

App-Name: **Schlagfertig‽** (`appName` in `capacitor.config.json`; Manifest `name` „Schlagfertig‽ – Drums lernen“, `short_name` „Schlagfertig‽“), wie das Logo. Untertitel: „Drums lernen – Schlag für Schlag“ / EN „Learn drums – beat by beat“. Das ‽ kommt in der App aus `src/fonts/interrobang*.woff2` (Noto Sans, OFL). Paket-ID bleibt `de.schlagfertig.app`.  
Live im Browser: https://spielfertig-trainer.vercel.app  
Die Vercel-Zugangssperre gilt **nicht** im Store-Build (kein Middleware, gebündeltes `dist`).

## Freemium

`DEMO_ON` in `src/lib/demo.js` geht im Store von allein an: `npm run build:cap` setzt `__SF_STORE__` (`CAPACITOR=1`), die native Hülle zählt mit. Web und Test (`npm run dev`, Vercel) bleiben offen.

Frei: Start, Impressum, Datenschutz, Neuigkeiten, Erste Übung, No-Stick-Challenge, Click-Trainer nur „Tempo halten“ und „Tempo steigern“, Lexikon, Rudiments #1 #6 #16 #20 #22 #31, Rudiment-Würfel nur aus diesen sechs, Hand Control 1–2, Journal-Tagebuch, je die ersten zwei Hausaufgaben und Karteikarten, Eigene Grooves mit genau 1 Takt erstellen und üben (Speichern nicht), Rhythmuspyramide in 4tel, 8tel und 16tel, Drucken nur dieser sechs Rudiments.

Volle App einmalig: NoClick, übrige Rudiments, Hand Control 3–24, unbegrenzte Hausaufgaben und Karteikarten, Grooves mit mehr als einem Takt, Grooves speichern (auch bei 1 Takt), schwerere Pyramiden-Stufen (Triole, Quintole, Sextole, Septole, 32tel), Noten, Drucken anderer Rudiments und Notenblätter. Das Blatt zeigt Produktname Vollversion, den Preis und den Knopf **Kaufen**. In der nativen Hülle öffnet Kaufen den System-Kaufdialog (`purchaseFullVersion` → `@capgo/native-purchases`, Produkt-ID `de.schlagfertig.control.full`, nicht verbrauchbar, dieselbe ID für StoreKit 2 und Play Billing). Der Preis kommt vom Store (`priceString`, z. B. `12,99 €` / `€12.99`); lädt das Produkt nicht, bleibt die Anzeige `12,99 €`. Erfolg schreibt `sf-unlocked`. Beim Start der nativen App wird der Kauf geprüft. Auf dem Blatt im Store-Build steht **Kauf wiederherstellen**. Im Browser (auch `CAPACITOR=1 npm run dev`) gibt es keinen Dialog: der Hinweis „Kauf geht nur in der Store-App.“ kommt erst nach dem Tippen. Die Paket-ID bleibt `de.schlagfertig.app`. Die Produkt-ID in App Store Connect ist `de.schlagfertig.control.full` und lässt sich nicht mehr ändern; im Code steht sie nur in `FULL_PRODUCT_ID`. Im Store-Build gibt es kein Code-Feld (Apple Guideline 3.1.1). Der Code `sf-stunde` gilt nur in einem Tester-Build: `VITE_SF_TESTER_BUILD=1` setzt `__SF_TESTER__`. Tippen auf einen zweiten Takt, auf Speichern oder auf Hand Control ab 3 öffnet das Blatt.

Sperren im Browser ansehen: `CAPACITOR=1 npm run dev`. Tester-Blatt: `CAPACITOR=1 VITE_SF_TESTER_BUILD=1 npm run dev`.

## Einmalig auf Deinem Rechner

```bash
npm install
npx cap add ios
npx cap add android
```

`ios/` und `android/` entstehen lokal (groß, nicht nötig im Alltag zu committen).

## Jeden Build

```bash
npm run cap:ios       # Mac + aktuelles Xcode (sonst Cloud-Build, siehe unten)
npm run cap:android   # Android Studio
```

Oder getrennt: `npm run cap:sync` und danach Xcode / Android Studio öffnen.

## iOS → TestFlight / App Store

- Apple-Developer-Konto (99 €/Jahr); gebaut wird per Cloud-Build (siehe unten), kein eigener Mac nötig
- Bundle-ID: `de.schlagfertig.app` (in Apple Developer anlegen)
- Signing: Dein Team in Xcode wählen
- Icons/Splash: aus `assets/` erzeugt (siehe „Icons und Splash im Cloud-Build“)
- Archive → TestFlight → Review

Apple lehnt oft „nur eine Website“ ab. Dagegen: Offline (gebündeltes `dist`), Home-Icon, Statusleiste, später Haptik/Push.

## Android → Play Store

- Google-Play-Konto (~25 $ einmalig)
- Application ID: `de.schlagfertig.app`
- Cloud-Build: GitHub → Actions → „Android App Bundle (.aab)“ → Run workflow (`.github/workflows/android-aab.yml`). Ergebnis: Artefakt `schlagfertig-control-aab` (`app-release.aab`), versionCode = Run-Nummer (immer > 6), versionName aus `package.json` (z. B. `1.7.0`).
- Target SDK 36 (Play-Pflicht seit 31.08.2026): der Workflow setzt compile/targetSdk 36 und AGP 8.9.1 (Capacitor 7 bringt nur 35 mit).
- Signatur: Upload-Key (Play App Signing), Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Keystore sicher aufbewahren (Verlust → Upload-Key-Reset bei Google nötig).
- Adaptive Icons: `assets/icon-foreground.png` (App-Icon V2, Ring = 60 % der Fläche, in der Safe Zone) + `assets/icon-background.png` (`#161a1d`).
- Play Console, Altersfreigabe 13+

Schnellere Alternative ohne Android Studio: [pwabuilder.com](https://www.pwabuilder.com) mit der Live-URL — erzeugt ein TWA-.aab. Dann gilt wieder die Web-Zugangssperre (Einladungslink).

## Nicht machen: Hülle lädt die Live-Seite

**Kein `server.url` auf die Live-Seite** (z. B. `https://spielfertig-trainer.vercel.app`) in `capacitor.config.json` eintragen – auch nicht „nur zum Testen“:

- Die App zeigt dann ohne Einladungs-Cookie nur die Sperrseite (Vercel-Zugangssperre).
- Apple lehnt reine Website-Hüllen ab (Guideline 4.2), und ohne Netz geht nichts.
- Jede Web-Änderung landet ungeprüft in der Store-App.

Der Store-Build bündelt immer `dist/` (`webDir: "dist"`, `npm run build:cap`). `server.url` nur lokal und nie committen, falls Live-Reload gegen `localhost` gebraucht wird.

## Plan: Cloud-Build statt eigenem Mac

Der eigene Mac (2012) kann kein aktuelles Xcode. iOS wird deshalb in der Cloud gebaut und signiert:

- **GitHub Actions** (macOS-Runner, Xcode vorinstalliert) oder **Codemagic** (Capacitor-Vorlage, Free-Tier)
- Ablauf: `npm install` (kein `npm ci`: `package-lock.json` liegt nicht im Repo) → `npm run build:cap` → `npx cap add ios` / `npx cap sync ios` → Archiv signieren → Upload zu TestFlight
- Info.plist im Cloud-Build: `ITSAppUsesNonExemptEncryption=false` plus `NSCameraUsageDescription` / `NSMicrophoneUsageDescription` (Clip = getUserMedia; sonst Absturz beim Kamera-Öffnen)
- Signing über App-Store-Connect-API-Key und Zertifikat/Profil als Secrets des Build-Dienstes, nicht im Repo
- Android kann im selben Workflow (Linux-Runner) als signiertes `.aab` mitlaufen

Konfiguration liegt in `capacitor.config.json` (JSON statt TS, damit die Capacitor-CLI ohne TypeScript lädt).

## Plugins schon vorbereitet

- `@capacitor/status-bar` — dunkle Leiste, startet in `src/lib/native.js`
- `@capacitor/haptics` — `tapHaptic()` z. B. am Metronom-Tick
- `@capacitor/app` — App-Lifecycle
- `@capgo/native-purchases` `7.19.x` — Einmal-Kauf und Jahresabo (iOS). Die 8.x-Linie des Plugins verlangt Capacitor 8; diese App bleibt bei Capacitor 7. Kein extra Konto (StoreKit 2 und Play Billing direkt).

Nach `npx cap add ios`: `node scripts/storeNative.mjs ios` (Podfile und Xcode-Ziel auf iOS 15, StoreKit 2). Nach `npx cap add android`: `node scripts/storeNative.mjs android` (Recht `com.android.vending.BILLING`, Kamera/Mikrofon für Clip, und im Plugin: beim Abo wird das Gratis-Test-Angebot bevorzugt). Der Android-Workflow macht den Android-Schritt selbst.

## Icons und Splash im Cloud-Build

Quellen liegen in `assets/`: Logo (`public/logo.svg`) mit „CONTROL“ darunter in Teal `#5cc8b8`, Schrift wie auf dem Startbildschirm (Bebas Neue aus `src/fonts/`, Sperrung .22em):

- `assets/icon-only.png` – App-Icon V2 (Ring mit Drumset, ohne Text), 1024×1024, ohne Alphakanal, sRGB, Hintergrund `#161a1d`, 112 px Rand (iOS rundet die Ecken selbst ab)
- `assets/splash.png`, `assets/splash-dark.png` – 2732×2732, Logo + CONTROL mittig (1100×1148 px, innerhalb der 1200-px-Safe-Area), Hintergrund `#161a1d`

Im Workflow nach `npx cap add ios` / `npx cap sync ios`:

```bash
npx @capacitor/assets generate --ios
```

Kein Eintrag in `package.json` nötig (läuft per `npx`). Das schreibt `AppIcon.appiconset` und `Splash.imageset` in `ios/App`.

Wichtig: Die Datei muss `icon-only.png` heißen. Ein `assets/icon.png` oder `assets/logo.png` behandelt das Tool als Logo („Easy Mode“) und baut daraus eigene Splashes auf weißem Grund. Für Android liegen `icon-foreground.png` + `icon-background.png` (adaptive Icons) bereit; der Android-Workflow ruft `--android` auf.

### Jahresabo (iOS und Android)

Zweiter Weg neben der Vollversion, in App Store Connect als automatisch erneuerndes Abo. Produkt-ID `de.schlagfertig.control.yearly` (nur in `SUB_PRODUCT_ID`, `src/lib/demo.js`), Abo-Gruppe „Schlagfertig Vollzugang“, 1 Jahr, 14 Tage Gratis-Test als Einführungsangebot. Vollversion ODER aktives Abo schaltet dasselbe frei (`entitlementFromPurchases`, `src/lib/iap.js`); bisherige Käufer und eingelöste Offer-Codes bleiben frei. Im Browser gibt es das Abo nicht (die Kaufseite zeigt dort nur die Vollversion).

- Kaufseite (iOS-App): „Für immer“ und „Jahresabo“, dazu Verlängerung, Kündigungshinweis (jederzeit in den Apple-ID-Einstellungen, mindestens 24 Stunden vor Ablauf), Nutzungsbedingungen (Apple-Standard-EULA), Datenschutz, Kauf wiederherstellen (App Review 3.1.2).
- Preis, Dauer und Gratis-Testphase kommen aus dem Store-Produkt (`src/lib/subscriptionText.js`), nie aus dem Code. Fehlt eine Angabe, steht ein Ersatztext („Preis zeigt Apple beim Abonnieren“, „Gilt für dich eine Gratis-Testphase, zeigt Apple sie vor der Bestätigung.“).
- `@capgo/native-purchases` 7.19.3 liefert auf iOS für ein Produkt nur Preis, Titel und Beschreibung. Der iOS-Workflow ergänzt deshalb vor dem Xcode-Build `subscriptionPeriod` und `introductoryPrice` im Swift-Code des Plugins (`applyNativePurchasesSubscriptionInfo`, `scripts/storeNative.mjs`; Felder wie im Plugin 8.x). Scheitert das (Plugin-Quelle geändert), bricht der Lauf ab.
- Sofort freischalten: Plugin-Event `transactionUpdated` (StoreKit `Transaction.updates`), Capacitor `resume` und `visibilitychange` lösen eine neue Prüfung aus (`watchEntitlement`). Beim Zurückkehren sperrt nur ein abgelaufenes Abo wieder zu; Vollversion und Codes bleiben offen.

### Google Play: Produkte (Play Console › Monetarisieren)

Die IDs stehen im Code nur in `src/lib/demo.js` und müssen in der Play Console genau so angelegt werden:

- **In-App-Produkt (einmalig):** `de.schlagfertig.control.full` – „Vollversion“, 12,99 € (wie iOS), aktiv.
- **Abo:** Produkt-ID `de.schlagfertig.control.yearly` – „Jahresabo“.
  - **Basis-Abo (Base Plan):** `yearly` (`SUB_BASE_PLAN_ID`), automatische Verlängerung, Abrechnungszeitraum 1 Jahr, 4,99 € (wie iOS), aktiv.
  - **Angebot (Offer):** `trial-14d` (`SUB_TRIAL_OFFER_ID`) am Basis-Abo `yearly`, Berechtigung „Neukunden – hatte dieses Abo noch nie“, eine Phase „Kostenloser Testzeitraum“ 14 Tage, aktiv.
- Die App zeigt den Abo-Preis vom Basis-Abo. „Gratis testen“ erscheint nur, wenn Google dem Nutzer ein Gratis-Angebot liefert (Tageszahl nennt Google dem Plugin nicht, deshalb steht dort „Gratis-Testphase“ ohne Zahl).
- Auf Android liefert Play Billing kein Ablaufdatum: Ein Abo gilt, solange Google es in den Käufen meldet (auch gekündigt bis zum Laufzeitende). „Abo verwalten“ öffnet Google Play › Abos.
- Lizenztester (Play Console › Einstellungen › Lizenztests) kaufen ohne Abbuchung; Test-Abos verlängern sich dort in Minuten statt Jahren.

## iOS-Cloud-Build → TestFlight

GitHub → Actions → „iOS TestFlight“ (`.github/workflows/ios-testflight.yml`, Runner `xcode-27`, Xcode 27.2). Läuft bei Push auf `cursor/ios-testflight-build` oder per Run workflow.

- Secrets: `ASC_KEY_P8` (Inhalt der Datei `AuthKey_<ID>.p8`, Zeilenumbrüche egal), `ASC_KEY_ID`, `ASC_ISSUER_ID`. App-Store-Connect-API-Schlüssel (Team-Schlüssel, Rolle App-Manager).
- Signatur: `scripts/iosSigning.mjs` legt pro Lauf ein Verteilungs-Zertifikat und ein App-Store-Profil an (kein Zertifikat als Secret nötig, kein Gerät nötig). Beides bleibt bis zum nächsten Lauf. Der nächste Lauf löscht ältere Profile mit dem Namen „Schlagfertig CI …“ und widerruft nur deren Zertifikate — das Zertifikat am Ende des laufenden Builds zu löschen lehnt Apple ab (ITMS-90721). Apple setzt den Zertifikatsnamen auf den Team-Namen, der CI-Marker steht deshalb im Profilnamen.
- Version `1.7.0`, Build-Nummer = Run-Nummer. `ITSAppUsesNonExemptEncryption = false` (keine Export-Frage in TestFlight).
- Ergebnis: Build in App Store Connect → TestFlight, dazu Artefakt `schlagfertig-ios-ipa`.
