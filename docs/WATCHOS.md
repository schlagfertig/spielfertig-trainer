# Apple Watch für Schlagfertig

Stand: 30. November 2026. Das hier ist der Plan und der erste Entwurf. Es ist nichts bei Apple eingereicht, und der iPhone-Bau nach TestFlight bleibt, wie er ist.

Die Uhr-App liegt extra unter `watchos/`. Sie hängt noch nicht am iPhone-Projekt. Auf diesem Rechner gibt es kein Xcode und kein macOS, der Swift-Code ist deshalb nicht übersetzt worden.

## Was auf die Uhr gehört

Am Schlagzeug schaut man nicht aufs Display. Man will den Puls im Handgelenk spüren.

Sinnvoll für eine erste Uhr:

- Ein Metronom, das auf der Eins anders klopft als auf 2, 3 und 4. Takt 4/4, wie im Click-Trainer.
- Die drei Arten, die es auf dem iPhone schon gibt: **Tempo halten**, **Tempo steigern**, **NoClick**.
- Das Tempo mit der Krone drehen, dem Rädchen an der Seite. Das ist auf der Uhr das SpinDial.
- Wahlweise ein Ton dazu. Am Set gewinnt das Klopfen. Der Ton aus dem Lautsprecher der Uhr geht im Schlagzeug unter. In Kopfhörern, die an der Uhr hängen, kann er trotzdem nützlich sein.
- Später ein einfacher Übungs-Timer: zehn Minuten, ein langes Klopfen, Schluss. Erst, wenn der Click sich richtig anfühlt.

Tempo steigern zählt auf der Uhr in Takten (zum Beispiel +4 alle 4 Takte, bis zu einem Ziel). Auf dem iPhone zählt derselbe Modus in Sekunden. Die Idee ist dieselbe: es wird von allein schneller, die Hände bleiben am Pad. Takte liest man beim Spielen leichter ab als ein Sekundenfeld.

NoClick: erst Takte mit Click und Klopfen, dann Takte ganz still, dann wieder von vorn. In der stillen Strecke gibt es keinen Ton und kein Klopfen. Die Punkte auf dem Zifferblatt laufen weiter, damit man beim Draufschauen weiß, wo man ist. Die Eins nach der Stille klopft wieder fest.

## Was auf dem iPhone bleibt

Noten, Rudiments, Würfel, Pyramide, Hand Control, Journal, Hausaufgaben, der Mixer und die Kaufseite. Dafür ist die Uhr zu klein, und sie kann die Web-App nicht anzeigen.

Die Uhr spricht in diesem Entwurf nur Deutsch. Englisch kann später wie in der iPhone-App dazukommen.

## Warum eine eigene kleine App

Die iPhone-App ist die Web-Seite in einer Hülle (Capacitor). Diese Hülle kann keine Apple Watch bauen. Apple Watch erwartet eine eigene Oberfläche in SwiftUI, Apples Werkzeug für Uhr-Bildschirme.

Die Kennung der Uhr, der Name, unter dem Apple sie führt, ist `de.schlagfertig.app.watchkitapp`. Die iPhone-App bleibt `de.schlagfertig.app`. Die Uhr ist die Begleitung dazu, keine zweite App im Laden. Es gibt weiterhin eine App „Schlagfertig“ bei Apple, mit einem zusätzlichen Uhr-Teil.

Auf der Uhr steht der Name „Schlagfertig“, ohne das Fragezeichen-Ausrufezeichen. Auf dem kleinen Bildschirm bleibt der Name sonst unleserlich.

Die Uhr setzt watchOS 10 voraus. Das sind Uhren ab Series 4 und der ersten SE, sofern sie mindestens watchOS 10 haben, und alle neueren. Das iPhone bleibt bei iOS 15. Wer ein iPhone mit iOS 15 oder 16 hat, behält die iPhone-App und bekommt die Uhr-App nicht dazu. watchOS 10 verlangt ein iPhone mit iOS 17.

## Warum sie noch nicht im iPhone-Projekt steckt

Das iPhone-Projekt `ios/App` liegt nicht in diesem Ordner. Der TestFlight-Lauf erzeugt es bei jedem Bau neu (`npx cap add ios`, danach ein paar Ergänzungen für iOS 15, die Scene und das Abo). Der Lauf signiert genau eine Kennung, `de.schlagfertig.app`, und lädt genau diese App hoch.

Eine Uhr direkt dort einzuhängen würde diesen Lauf treffen:

- Liegt ein halbes `ios/` im Ordner, überspringt der Lauf das Erzeugen und der iPhone-Bau bricht.
- Ein Uhr-Baustein im selben Xcode-Projekt braucht ein eigenes Freigabe-Profil. Ohne das Profil scheitert der Upload, auch der fürs iPhone.
- `cap sync` läuft nach dem Erzeugen. Ein von Hand eingehängter Uhr-Baustein müsste danach jedes Mal wieder gesetzt werden, an derselben Stelle, an der heute Scene und Abo ergänzt werden (`scripts/storeNative.mjs`). Diese Datei und der Workflow sind in diesem Entwurf nicht angefasst.

Deshalb liegt der Entwurf als eigenes Xcode-Projekt unter `watchos/SchlagfertigWatch.xcodeproj`. Der bestehende Workflow startet nur beim Branch `cursor/ios-testflight-build` oder per Knopf in GitHub. Dieser Entwurf sitzt auf einem anderen Branch und stößt den Lauf nicht an.

### Später einhängen, in dieser Reihenfolge

1. Den Workflow fürs iPhone unverändert lassen. Für die Uhr einen eigenen Lauf daneben bauen, der scheitern darf, ohne den iPhone-Upload zu blockieren.
2. Im eigenen Lauf weiter zuerst die Web-App bauen und `ios/` erzeugen lassen, wie heute.
3. Danach, nach `cap sync` und den bestehenden Ergänzungen, den Ordner `watchos/SchlagfertigWatch` als Uhr-Baustein in das frisch erzeugte `ios/App` einhängen und in die iPhone-App einbetten („Embed Watch Content“).
4. In `watchos/SchlagfertigWatch/Info.plist` die Zeile `WKCompanionAppBundleIdentifier` = `de.schlagfertig.app` einschalten. `WKWatchOnly` nicht setzen. Das wäre eine eigene Uhr-App ohne iPhone und passt nicht zu der App, die es schon gibt.
5. Dieselbe Verteilungs-Signatur für beide Teile verwenden, plus ein zweites Freigabe-Profil für `de.schlagfertig.app.watchkitapp`. In der Export-Liste müssen beide Kennungen stehen. Heute steht dort nur die iPhone-Kennung.
6. Die Versionsnummer der Uhr beim gemeinsamen Upload an die iPhone-App anpassen. Im Entwurf steht nur für sich allein Version 1.0, Build 1. Die iPhone-App bleibt 1.6.1. Diese Nummern hier nicht auf den Store übertragen.
7. Ältere Uhren und neuere Uhren haben unterschiedliche Prozessoren (arm64 und arm64_32). Solange die Uhr watchOS 10 verlangt und nicht erst watchOS 27, muss das Programm beide enthalten. Xcode macht das, solange niemand die Architekturen auf eine einzige kürzt.

## Was der Entwurf kann

Projekt: `watchos/SchlagfertigWatch.xcodeproj`, Scheme `SchlagfertigWatch`.

- Tempo 30 bis 300, ein Schlag pro Dreh an der Krone. Die große Zahl ist teal. Auf dem iPhone endet das Rad bei 260.
- Start und Stopp. Takt 4/4. Die Eins klopft kräftiger (Apples Klopf-Art „start“), 2, 3 und 4 kürzer („click“).
- Ton aus ist der Anfang. „Ton an“ mischt einen kurzen Klick dazu und lässt andere Kopfhörer-Musik weiterlaufen.
- Tempo halten: das Tempo bleibt.
- Tempo steigern: ab 80, +4 alle 4 Takte, Ziel 160. Alles drei ist unter „Einstellen“ veränderbar (1 bis 20 BPM, alle 1 bis 16 Takte, Ziel 40 bis 300). Dreht man mit der Krone über das Ziel hinaus, hebt sich das Ziel mit.
- NoClick: 2 Takte an, 2 Takte aus, ebenfalls einstellbar (je 1 bis 8). In der stillen Strecke kein Ton und kein Klopfen.
- Die letzte Einstellung bleibt auf der Uhr gespeichert.
- Farben wie in der App: Hintergrund `#161A1D`, Akzent `#5CC8B8`, Grau `#8A969C`, Gold `#E8B84B` nur für die laufende Eins und für das Wort „Ziel“.

Im Entwurf sind alle drei Modi offen, damit man das Gefühl prüfen kann. In einer Version für andere Leute gilt dieselbe Regel wie auf dem iPhone: Tempo halten und Tempo steigern frei, NoClick nur mit Vollversion oder laufendem Jahresabo. Diese Kopplung ist noch nicht gebaut. Siehe unten.

Nicht drin, absichtlich: Einzählen, Mixer, Tagebuch, Timer, Tempo vom iPhone übernehmen, Komplikation auf dem Zifferblatt, Englisch.

## Wie der Takt gerechnet wird

Ein Wecker, der immer nur „warte 0,75 Sekunden und dann nochmal“ sagt, läuft nach ein paar Minuten hörbar weg. Jeder kleine Fehler wird mitgenommen.

Der Entwurf merkt sich den Startpunkt. Schlag 0, Schlag 1, Schlag 2 haben feste Zeiten: Start plus Nummer mal Abstand. Bei 80 BPM sind das 0,75 Sekunden. Wechselt das Tempo, bleibt der Schlag, der schon unterwegs ist, liegen. Erst die Schläge danach rücken enger oder weiter. So gibt es keinen Doppel-Schlag und keine Lücke.

Nach Start kommt der erste Schlag einen kurzen Moment später (etwa eine Zehntelsekunde), damit der Ton Vorlauf hat. Danach arbeiten zwei Uhren zusammen:

- Das Klopfen wird 12 Millisekunden vor dem Schlag angestoßen. Die Uhr braucht diesen Moment, bis man es spürt. 12 Millisekunden sind ein Startwert (`hapticLead` in `MetronomeEngine.swift`). Am Handgelenk merkt man, ob es einen Hauch zu früh oder zu spät ist, und stellt diese eine Zahl nach.
- Der Ton wird schon beim Schlag davor an die Ton-Ausgabe übergeben, mit der echten Uhrzeit des nächsten Schlags. Die Ausgabe ist dafür gebaut, einen Klick auf einen Zeitpunkt zu legen. Ein normaler Timer ist das nicht.

War die App eine Weile weg (Handgelenk unten, länger als ein ganzer Schlag), holt sie die verpassten Schläge nicht nach. Kein Maschinengewehr. Sie setzt auf der Eins im aktuellen Tempo neu auf.

Mit „Ton an“ darf die Uhr im Hintergrund Ton spielen (`WKBackgroundModes`: `audio`). Dann kann der Click weiterlaufen, wenn der Arm sinkt. Ohne Ton läuft das Klopfen, solange die App vorn ist. Apple hat keinen Schalter „Metronom im Hintergrund“. Die angebotenen Dauersitzungen heißen Achtsamkeit, Pflege oder Krankengymnastik, mit Zeitlimit, und man soll sie nach dem Zweck wählen, nicht nach der Laufzeit. Für einen Drum-Click wäre das der falsche Name. Deshalb nutzt der Entwurf sie nicht. Eine lange stille NoClick-Strecke kann die Uhr auch mit Ton einschlafen lassen, weil in der Stille nichts abgespielt wird.

## Kauf und Jahresabo

Die Uhr verkauft nichts Eigenes. Kein zweites Abo, kein zweiter Preis.

Dieselbe Regel wie auf dem iPhone: Tempo halten und Tempo steigern sind frei. NoClick gehört zur vollen App, egal ob einmalig gekauft oder über das Jahresabo. Wer auf dem iPhone frei ist, ist auf der Uhr frei.

Der saubere Weg: Das iPhone sagt der Uhr „bezahlt“ oder „nicht bezahlt“, sobald sich der Kaufstand ändert, und die Uhr merkt sich das. Dafür reicht eine kleine Nachricht zwischen den beiden (Watch Connectivity). Ein zweites Produkt in App Store Connect braucht es nicht. Später kann die Uhr denselben Kaufstand auch selbst bei Apple abfragen. Für den Anfang reicht: die iPhone-App einmal öffnen, danach kennt die Uhr den Stand.

Solange diese Nachricht fehlt, bleibt NoClick im Entwurf offen. So kann man die stille Strecke am Arm ausprobieren. Raus zu anderen Leuten geht das erst mit der Kopplung, sonst ist NoClick auf der Uhr gratis und auf dem iPhone nicht.

## Was für einen echten Test noch fehlt

Hier ist nichts übersetzt worden. Es gibt auf dieser Maschine kein Xcode. Ob der Entwurf sich bauen lässt, zeigt erst ein Mac mit aktuellem Xcode.

Der Mac von 2012 kann das nicht. Das ist derselbe Grund, warum das iPhone heute in der Cloud gebaut wird. Ein Cloud-Rechner hat Toms Uhr nicht am Kabel. Das Klopfen kann man nur an einer echten Uhr beurteilen. Der Simulator klopft nicht.

Zwei Wege, später, nicht jetzt:

- Ein aktueller Mac, Xcode, die Uhr am gekoppelten iPhone, Projekt `watchos/SchlagfertigWatch.xcodeproj` öffnen, das eigene Team wählen, auf die Uhr spielen. Nichts archivieren, nichts hochladen.
- Oder ein eigener TestFlight-Lauf, der die Uhr ins iPhone-Paket legt und auf die gekoppelte Uhr installiert. Der jetzige Lauf `.github/workflows/ios-testflight.yml` bleibt dafür unangetastet. Ein Fehler bei der Uhr darf den iPhone-Upload nicht umwerfen.

Bevor irgendein Upload die Uhr enthält, einmalig im Apple-Developer-Account (nicht im Code, nichts davon ins Repo):

1. Kennungen → neue Kennung, explizit, `de.schlagfertig.app.watchkitapp`. Name zum Beispiel „Schlagfertig Watch“. Keine extra Fähigkeiten für die erste Stufe. Die iPhone-Kennung gibt es schon und bleibt.
2. Der Cloud-Bau legt das Freigabe-Profil selbst an, wie heute fürs iPhone, sobald die Kennung existiert. Dafür muss der bestehende API-Schlüssel die Profile erzeugen dürfen. Den Schlüssel nicht anfassen und nicht in den Code legen. Heute sucht `scripts/iosSigning.mjs` die Kennung und bricht ab, wenn sie fehlt. Für die Uhr bräuchte derselbe Schritt einen zweiten Aufruf. Das ist eine spätere Änderung.
3. In App Store Connect keine neue App anlegen. Dieselbe App öffnen. Erst bei der Version, die die Uhr wirklich enthält: Reiter Apple Watch, Bildschirmfotos der Uhr, und im Beschreibungstext einen Satz, was die Uhr macht. Apple prüft diese Bilder mit der Version. Vorher ist dort nichts einzutragen.
4. Dieselbe Altersfreigabe, kein neues Abo, keine neue Produkt-ID. Export-Frage bleibt „keine besondere Verschlüsselung“, wie beim iPhone.
5. Die Uhr speichert nur Tempo und Modus auf dem Gerät. Es kommt keine neue Datenart in die Datenschutz-Angaben.

## Risiken

- Ob sich das Klopfen im Takt gut anfühlt, weiß man erst am Handgelenk. Der Simulator und diese Zeichnung sagen das nicht.
- Dauerndes Klopfen zieht Akku. Gedacht für eine Übeeinheit, nicht für den ganzen Tag.
- Ohne Ton pausiert der Click, wenn das Display ausgeht. Mit Ton eher nicht. Eine lange NoClick-Pause kann trotzdem einschlafen.
- Die Krone bedient man, bevor die Sticks in der Hand sind. Danach will man nicht mehr auf die Uhr schauen.
- Die Uhr in den bestehenden TestFlight-Lauf zu mischen, kann den iPhone-Upload blockieren, bis Profil und Einbettung stimmen. Deshalb liegt sie daneben.
- Apple lehnt Uhr-Apps ab, die eine Trainings-Sitzung nur vortäuschen, um im Hintergrund weiterzulaufen. Der Entwurf tut das nicht.

## Empfehlung für die erste Stufe

Zuerst nur das Gefühl: Klopfen im 4/4, Krone, Start und Stopp, Tempo halten und Tempo steigern, Ton als Schalter. NoClick im Entwurf mitbauen, damit Tom die stille Strecke spüren kann, und erst mit der Kauf-Kopplung nach draußen geben.

Nichts davon in den laufenden iPhone-Upload mischen. Wenn der Click am Arm sitzt, als Nächstes einen eigenen Cloud-Lauf, der die Uhr ins bestehende App-Paket legt. Timer, Tempo vom iPhone, Zifferblatt-Komplikation und Englisch kommen danach.

Den Entwurf öffnen, sobald ein aktueller Mac da ist: `watchos/SchlagfertigWatch.xcodeproj`, Scheme SchlagfertigWatch, Ziel eine Uhr oder der Uhr-Simulator. Team wählen, spielen, nicht hochladen.
