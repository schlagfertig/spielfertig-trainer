// Datenschutzerklärung DE/EN - einzige Quelle für die In-App-Seite (Legal.jsx)
// und die öffentliche Seite /datenschutz.html bzw. /privacy.html (beim Build erzeugt, siehe scripts/privacyHtml.mjs).
// Reines Datenmodul ohne DOM/React, damit es auch mit node geladen werden kann.
// Abschnitt: { h, body: [Teil, …] }; Teil = Text (mit \n für Zeilenumbrüche) oder { href, text } für einen Link.
import { BRAND } from "./brand.js";

const mail = { href: `mailto:${BRAND.email}`, text: BRAND.email };
const tel = { href: `tel:${BRAND.phone.replace(/\s/g, "")}`, text: BRAND.phone };
const lda = { href: "https://www.lda.bayern.de", text: "www.lda.bayern.de" };
const address = [BRAND.person, BRAND.addressLine1, BRAND.addressLine2, "Deutschland"].join("\n");

export const PRIVACY_UPDATED = { de: "Dezember 2026", en: "December 2026" };

const BASE = {
  de: {
    title: "Datenschutz",
    sections: [
      { h: "1. Verantwortlicher", body: [address, "\nE-Mail: ", mail, "\nTelefon: ", tel] },
      { h: "2. Allgemeines", body: [
        "Schlagfertig‽ ist eine App zum Üben. Es gibt sie als Web-Version im Browser und als App für iOS und Android. Du kannst die App komplett ohne Konto und offline nutzen — deine Übungsdaten bleiben auf deinem Gerät. Kein Tracking, keine Werbung. Wer möchte, kann sich freiwillig über das optionale Cloud-Konto anmelden, um Songabläufe und Journal zwischen Geräten abzugleichen.",
      ] },
      { h: "3. Hosting (Web-Version)", body: [
        `Die Web-Version wird bei Vercel Inc. bereitgestellt (${BRAND.web}). Beim Aufruf verarbeitet der Hosting-Anbieter technisch notwendige Daten (z. B. IP-Adresse, Zeitpunkt, Browserkennung) in Server-Logs. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Bereitstellung und Sicherheit der Website).`,
      ] },
      { h: "4. App für iOS und Android", body: [
        "In der App für iOS und Android sind Programm und Inhalte (einschließlich der Schriften) bereits enthalten. Bei der Nutzung lädt die App keine Inhalte von unserem Hosting-Server; für die Nutzung der App entstehen deshalb keine Server-Logs beim Hosting-Anbieter.\n\nFür Download und Updates über den App Store bzw. Google Play gelten die Datenschutzbestimmungen von Apple bzw. Google.",
      ] },
      { h: "5. Lokale Speicherung", body: [
        "localStorage (Schlüsselpräfix „sf.v1.“): z. B. letzte Übungs-Einstellungen und ob Kurzhilfen schon gesehen wurden.\n\nIndexedDB („sf.archive.v1“): von dir hinzugefügte Notenblätter (Fotos/PDFs), nur lokal auf diesem Gerät - kein Upload in unsere Cloud.\n\nIn der Web-Version liegen diese Daten im Browser, in der App im Speicher der App auf dem Gerät.\n\nRechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO bzw. § 25 Abs. 2 TDDDG (technisch erforderlich für die von dir genutzte Funktion). Löschung: Browser-Daten für diese Seite löschen bzw. Blätter in der App entfernen; in der App für iOS/Android werden die Daten mit der App gelöscht.",
      ] },
      { h: "6. Cookies und Analyse", body: [
        "Wir setzen keine eigenen Tracking-Cookies und keine Analyse-Tools (kein Google Analytics, Plausible, Matomo o. Ä.) ein.\n\nNur Web-Version (Testphase): Für den Testzugang setzen wir ein technisch notwendiges Cookie („sf_zugang“) mit einem pseudonymen Tester-Kürzel und Ablaufdatum; es dient nur dem Zugang, nicht der Analyse, und endet mit Ablauf des Einladungslinks (§ 25 Abs. 2 Nr. 2 TDDDG). Enthält der Einladungslink einen Vornamen oder eine Sprache, speichern wir sie in den Cookies „sf_name“ bzw. „sf_lang“ nur für die Begrüßung und die Startsprache der App; sie enden mit Ablauf des Links.",
      ] },
      { h: "7. Schriftarten", body: [
        "Die Schriftarten sind in der App enthalten und werden lokal ausgeliefert (Web-Version: vom selben Server wie die App). Es gibt keine Anfragen an Drittanbieter für Schriften (z. B. Google Fonts).",
      ] },
      { h: "8. Kontakt über WhatsApp, Instagram und E-Mail", body: [
        "Die Kontakt-Knöpfe in der App öffnen WhatsApp, Instagram bzw. dein E-Mail-Programm erst, wenn du sie antippst. Erst dann werden Daten an den jeweiligen Dienst übertragen; dafür gelten dessen Datenschutzbestimmungen.",
      ] },
      { h: "9. Deine Rechte", body: [
        "Du hast Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung, Widerspruch und Datenübertragbarkeit sowie das Recht, dich bei einer Datenschutz-Aufsichtsbehörde zu beschweren. Zuständig ist das Bayerische Landesamt für Datenschutzaufsicht (BayLDA), Promenade 18, 91522 Ansbach, ", lda, ".",
      ] },
      { h: "Stand", body: [PRIVACY_UPDATED.de] },
    ],
  },
  en: {
    title: "Privacy Policy",
    note: "This translation is provided for convenience. The German version is legally binding.",
    sections: [
      { h: "1. Controller", body: [address, "\nEmail: ", mail, "\nPhone: ", tel] },
      { h: "2. General", body: [
        "Schlagfertig‽ is an app for practising. It is available as a web version in the browser and as an app for iOS and Android. You can use the app completely offline and without an account — your practice data stays on your device. No tracking, no advertising. If you wish, you can voluntarily sign in with the optional cloud account to sync song structures and your journal across devices.",
      ] },
      { h: "3. Hosting (web version)", body: [
        `The web version is provided by Vercel Inc. (${BRAND.web}). When it is accessed, the hosting provider processes technically necessary data (e.g. IP address, time of access, browser identifier) in server logs. Legal basis: Art. 6(1)(f) GDPR (provision and security of the website).`,
      ] },
      { h: "4. App for iOS and Android", body: [
        "In the iOS and Android app, the program and its content (including the fonts) are already included. When you use the app, it does not load any content from our hosting server, so using the app creates no server logs at the hosting provider.\n\nDownloads and updates via the App Store or Google Play are subject to the privacy policies of Apple or Google.",
      ] },
      { h: "5. Local storage", body: [
        "localStorage (key prefix “sf.v1.”): e.g. your most recent exercise settings and whether quick-help screens have already been seen.\n\nIndexedDB (“sf.archive.v1”): sheet music you have added (photos/PDFs), stored locally on this device only - no upload to our cloud.\n\nIn the web version this data is stored in the browser, in the app in the app’s storage on the device.\n\nLegal basis: Art. 6(1)(f) GDPR or § 25(2) TDDDG, as applicable (technically necessary for the function you use). Deletion: clear the browser data for this site or remove sheets in the app; in the iOS/Android app the data is deleted together with the app.",
      ] },
      { h: "6. Cookies and analytics", body: [
        "We do not use our own tracking cookies or any analytics tools (no Google Analytics, Plausible, Matomo or similar).\n\nWeb version only (testing phase): for test access we set a technically necessary cookie (“sf_zugang”) containing a pseudonymous tester code and expiry date; it is used only for access, not for analytics, and ends when the invite link expires (§ 25(2) no. 2 TDDDG). If the invite link contains a first name or a language, we store them in the cookies “sf_name” and “sf_lang” only for the in-app greeting and the app’s starting language; they end when the link expires.",
      ] },
      { h: "7. Fonts", body: [
        "The fonts are included in the app and delivered locally (web version: from the same server as the app). No font requests are made to third parties (e.g. Google Fonts).",
      ] },
      { h: "8. Contact via WhatsApp, Instagram and email", body: [
        "The contact buttons in the app open WhatsApp, Instagram or your email app only when you tap them. Only then is data transmitted to the respective service; its privacy policy applies.",
      ] },
      { h: "9. Your rights", body: [
        "You have the right of access, rectification, erasure, restriction of processing, objection and data portability, as well as the right to lodge a complaint with a data protection supervisory authority. The competent authority is the Bavarian Data Protection Authority (BayLDA - Bayerisches Landesamt für Datenschutzaufsicht), Promenade 18, 91522 Ansbach, Germany, ", lda, ".",
      ] },
      { h: "Last updated", body: [PRIVACY_UPDATED.en] },
    ],
  },
};

// Test-Feedback: nur Web-/Testversion (in der Store-App gibt es das Feature nicht). Text: App Store Lotse, Oktober 2026.
export const PRIVACY_FEEDBACK = {
  de: { h: "Test-Feedback", body: [
    "Test-Feedback (nur in der Testversion, nur mit deiner Einwilligung): Wenn du zustimmst, sendet die App nach Übungen deine Bewertung (👍🏻/👎🏻), einen optionalen Kommentar, die Übung, das Datum und eine zufällige Geräte-Kennung ohne Bezug zu deinem Namen an einen Server bei Vercel. Das hilft mir, die App zu verbessern (Art. 6 Abs. 1 lit. a DSGVO). Gespeichert wird das Feedback bei Upstash (Upstash, Inc.) als Auftragsverarbeiter, auf Servern in Frankfurt (EU). Kommentare zitiere ich nur, wenn du das ausdrücklich erlaubst. Deine Einwilligung kannst du jederzeit in den Einstellungen widerrufen. Die Daten lösche ich spätestens 6 Monate nach Ende der Testphase. Für die Special Thanks werden Name und Kontakt nur gespeichert, wenn du sie selbst einträgst.",
  ] },
  en: { h: "Test feedback", body: [
    "Test feedback (test version only, only with your consent): if you agree, after exercises the app sends your rating (👍🏻/👎🏻), an optional comment, the exercise, the date and a random device ID with no link to your name to a server at Vercel. This helps me improve the app (Art. 6(1)(a) GDPR). The feedback is stored with Upstash (Upstash, Inc.) as processor, on servers in Frankfurt (EU). I only quote comments if you explicitly allow it. You can withdraw your consent at any time in the settings. I delete the data no later than 6 months after the end of the testing phase. For the Special Thanks, your name and contact are only stored if you enter them yourself.",
  ] },
};

// Optionales Cloud-Konto (Web und Store-App, strikt freiwillig).
export const PRIVACY_CLOUD = {
  de: { h: "Optionales Cloud-Konto (Konto & Sync)", body: [
    "Schlagfertig‽ funktioniert komplett offline und ohne Nutzerkonto. Alle Übungsdaten bleiben standardmäßig nur auf deinem Gerät.\n\nWenn du dich freiwillig unter „Konto & Sync“ anmeldest, nutzt du ein gemeinsames Konto für Schlagfertig und Schlagfertig Live. Die Anmeldung läuft über Apple (Sign in with Apple) oder per E-Mail-Anmeldelink ohne Passwort. Dabei werden deine E-Mail-Adresse sowie deine Songabläufe (inkl. Skizzen) und Journal-Einträge (Tagebuch, Hausaufgaben, Karteikasten) auf EU-Servern unseres Dienstleisters Supabase (Region Irland, Auftragsverarbeiter) gespeichert, um sie über deine Geräte hinweg abzugleichen (Art. 6 Abs. 1 lit. b DSGVO).\n\nAbmelden beendet den Abgleich, ohne lokale Daten auf deinem Gerät zu entfernen. Dein gemeinsames Konto und alle gespeicherten Cloud-Daten kannst du jederzeit direkt in der App unter „Konto & Sync“ → „Konto löschen“ dauerhaft löschen; deine lokalen Daten auf dem Gerät bleiben dabei erhalten.",
  ] },
  en: { h: "Optional cloud account (Account & Sync)", body: [
    "Schlagfertig‽ works completely offline and without a user account. By default, all practice data stays only on your device.\n\nIf you voluntarily sign in under “Account & Sync”, you use a shared account for Schlagfertig and Schlagfertig Live. Sign-in works via Apple (Sign in with Apple) or a passwordless email sign-in link. Your email address, song structures (including sketches) and journal entries (diary, homework, flashcard box) are stored on EU servers of our service provider Supabase (Ireland region, processor) so they can sync across your devices (Art. 6(1)(b) GDPR).\n\nSigning out stops syncing without removing local data from your device. You can permanently delete your shared account and all stored cloud data at any time directly in the app under “Account & Sync” → “Delete account”; your local data on the device stays untouched.",
  ] },
};

// Abschnitt 2: Hinweise zu optionalem Cloud-Konto und Feedback, mit den Abschnittsnummern {c}/{t}/{g}.
const GENERAL_INTRO = {
  de: {
    withTester: "Schlagfertig‽ ist eine App zum Üben. Es gibt sie als Web-Version im Browser und als App für iOS und Android. Du kannst sie komplett offline und ohne Konto nutzen — deine Übungsdaten bleiben auf deinem Gerät. Kein Tracking, keine Werbung. Ausnahmen: Wenn du in der Testversion freiwillig beim Test-Feedback mitmachst (siehe Abschnitt {t}), oder wenn du über den Feedback-Knopf eine Nachricht schickst (siehe Abschnitt {g}), wird dein Feedback ohne Namen gespeichert. Wer möchte, kann sich zusätzlich freiwillig über das optionale Cloud-Konto anmelden, um Songabläufe und Journal zwischen Geräten abzugleichen (siehe Abschnitt {c}).",
    app: "Schlagfertig‽ ist eine App zum Üben. Es gibt sie als Web-Version im Browser und als App für iOS und Android. Du kannst sie komplett offline und ohne Konto nutzen — deine Übungsdaten bleiben auf deinem Gerät. Kein Tracking, keine Werbung. Ausnahme: Wenn du über den Feedback-Knopf eine Nachricht schickst (siehe Abschnitt {g}), wird dein Feedback ohne Namen gespeichert. Wer möchte, kann sich zusätzlich freiwillig über das optionale Cloud-Konto anmelden, um Songabläufe und Journal zwischen Geräten abzugleichen (siehe Abschnitt {c}).",
  },
  en: {
    withTester: "Schlagfertig‽ is an app for practising. It is available as a web version in the browser and as an app for iOS and Android. You can use it completely offline without an account — your practice data stays on your device. No tracking, no ads. Exceptions: if you voluntarily take part in tester feedback in the test version (see section {t}), or if you send a message via the Feedback button (see section {g}), your feedback is stored without your name. If you wish, you can also sign in voluntarily via the optional cloud account to sync song arrangements and journal entries across devices (see section {c}).",
    app: "Schlagfertig‽ is an app for practising. It is available as a web version in the browser and as an app for iOS and Android. You can use it completely offline without an account — your practice data stays on your device. No tracking, no ads. Exception: if you send a message via the Feedback button (see section {g}), your feedback is stored without your name. If you wish, you can also sign in voluntarily via the optional cloud account to sync song arrangements and journal entries across devices (see section {c}).",
  },
};

// Allgemeines Feedback (Web-Testversion und Store-App), Knopf auf dem Startbildschirm.
export const PRIVACY_GENERAL = {
  de: { h: "Feedback", body: [
    "Wenn du über den Feedback-Knopf auf dem Startbildschirm eine Nachricht absendest, schickt die App die gewählte Kategorie, optional den Bereich und deinen Text sowie eine zufällige Geräte-Kennung ohne Bezug zu deinem Namen an einen Server bei Vercel. Das hilft mir, die App zu verbessern (Art. 6 Abs. 1 lit. a DSGVO). Gespeichert wird das Feedback bei Upstash (Upstash, Inc.) als Auftragsverarbeiter, auf Servern in Frankfurt (EU). Name und E-Mail sind nicht nötig.",
  ] },
  en: { h: "Feedback", body: [
    "If you send a message via the Feedback button on the home screen, the app sends the chosen category, optionally the area and your text, plus a random device ID with no link to your name, to a server at Vercel. This helps me improve the app (Art. 6(1)(a) GDPR). The feedback is stored with Upstash (Upstash, Inc.) as processor, on servers in Frankfurt (EU). No name or email is required.",
  ] },
};

// Abschnitte nach „6. Cookies und Analyse“ einfügen und die folgenden Nummern weiterzählen.
// tester: Test-Feedback (nur Web-/Testversion). general: Feedback-Knopf (Web und Store-App).
function withSections(lang, { tester, general }) {
  const out = [];
  let n = 0;
  let cloudNum = 0;
  let testerNum = 0;
  let generalNum = 0;
  for (const sec of BASE[lang].sections) {
    const m = sec.h.match(/^(\d+)\.\s*(.*)$/);
    if (!m) { out.push(sec); continue; }
    n += 1;
    out.push({ ...sec, h: `${n}. ${m[2]}` });
    if (m[1] === "6") {
      if (tester) {
        n += 1;
        testerNum = n;
        out.push({ ...PRIVACY_FEEDBACK[lang], h: `${n}. ${PRIVACY_FEEDBACK[lang].h}` });
      }
      if (general) {
        n += 1;
        generalNum = n;
        out.push({ ...PRIVACY_GENERAL[lang], h: `${n}. ${PRIVACY_GENERAL[lang].h}` });
      }
      n += 1;
      cloudNum = n;
      out.push({ ...PRIVACY_CLOUD[lang], h: `${n}. ${PRIVACY_CLOUD[lang].h}` });
    }
  }
  const introAt = out.findIndex((sec) => /^2\./.test(sec.h));
  if (introAt >= 0 && (tester || general)) {
    const tmpl = tester ? GENERAL_INTRO[lang].withTester : GENERAL_INTRO[lang].app;
    out[introAt] = {
      ...out[introAt],
      body: [tmpl.replace("{c}", String(cloudNum)).replace("{t}", String(testerNum)).replace("{g}", String(generalNum))],
    };
  }
  const appAt = out.findIndex((sec) => /^4\./.test(sec.h));
  if (appAt >= 0 && general) {
    const add = lang === "de"
      ? ` Ausnahmen: Wenn du das optionale Cloud-Konto nutzt (Abschnitt ${cloudNum}) oder über den Feedback-Knopf eine Nachricht absendest (Abschnitt ${generalNum}).`
      : ` Exceptions: if you use the optional cloud account (section ${cloudNum}) or send a message via the Feedback button (section ${generalNum}).`;
    const body = out[appAt].body.slice();
    body[0] = String(body[0]).replace(
      lang === "de" ? "beim Hosting-Anbieter." : "at the hosting provider.",
      (lang === "de" ? "beim Hosting-Anbieter." : "at the hosting provider.") + add,
    );
    out[appAt] = { ...out[appAt], body };
  }
  return { ...BASE[lang], sections: out };
}

// Store-App (Capacitor): ohne Test-Feedback, mit allgemeinem Feedback-Knopf.
export const PRIVACY_APP = { de: withSections("de", { tester: false, general: true }), en: withSections("en", { tester: false, general: true }) };
// Web-/Testversion und öffentliche /datenschutz.html: Test-Feedback und allgemeines Feedback.
export const PRIVACY = { de: withSections("de", { tester: true, general: true }), en: withSections("en", { tester: true, general: true }) };
