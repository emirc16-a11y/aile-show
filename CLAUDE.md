# Aile Show – Familien-Gameshow für den Fernseher

Projekt-Briefing für Claude Code. Lies diese Datei vor jeder Arbeit am Projekt und halte den Abschnitt **Status** am Ende aktuell.

## Worum es geht

Eine eigene Gameshow für zuhause, im Stil der Jackbox-Spiele:

- **Der Fernseher zeigt das Spiel** (Fire TV Stick, eigene App).
- **Jeder spielt mit seinem Handy**: QR-Code auf dem Fernseher scannen, Name eingeben, fertig. Keine App, kein Konto.
- Gespielt wird von einer türkischen Familie in Deutschland: Vater (Ende 40), Emirhan (24), Bruder (14). Weitere Spieler (z. B. Cousins an Bayram) können jederzeit per QR-Code dazukommen.
- Alles muss auf **Deutsch und Türkisch** funktionieren. Jeder Spieler wählt beim Beitreten seine Sprache: `Türkçe`, `Deutsch` oder `Gemischt`.

### Leitlinien

1. **Witzig, aber nicht schräg.** Kein absurder Humor, keine peinlichen oder verletzenden Themen (Gewicht, Geld, Beziehungen, Religion, Politik). Der Spaß kommt aus der Familie selbst: vorspielen, raten, sich gegenseitig einschätzen.
2. **Fair zwischen den Generationen.** Keine Reaktions- oder Buzzer-Spiele, bei denen der 14-Jährige immer gewinnt. Alles ist rundenbasiert, und jeder hat Zeit, aufs Handy zu schauen.
3. **Soll nicht schnell vorbei sein.** Spiellänge wählbar, Runden wiederholbar, Inhalte wiederholen sich nicht, Liga über mehrere Abende.
4. **Läuft flüssig auf einem Fire TV Stick.** Schlanke Fernseher-Ansicht, keine schweren Effekte (kein `backdrop-filter`, keine großen Schatten-Animationen, kein Video).
5. **Eigene Marke.** Die Runden sind von bekannten türkischen TV-Formaten inspiriert. Verwende aber keine Original-Logos, Jingles oder Sounds dieser Sendungen. Sounds werden selbst per Web Audio erzeugt.

## Technik

### Architektur

```
Fernseher (Fire-TV-App = WebView)  ──┐
                                     ├── Supabase Realtime (Kanal pro Raum) ──┐
Handys (Browser, play.html)        ──┘                                        │
                                                                              │
GitHub Pages hostet die Web-App  ◄────────────────────────────────────────────┘
```

- **Statische Web-App** in Vanilla JavaScript (ES-Module), ohne Framework und ohne Build-Schritt, damit sie direkt auf GitHub Pages läuft und auf dem Fire TV leicht bleibt.
- **Hosting:** GitHub Pages, öffentliches Repo `aile-show`. Deploy per GitHub Action bei Push auf `main`.
- **Fernseher = Spielleiter.** Die Fernseher-Ansicht (`index.html`) hält den kompletten Spielzustand als Zustandsmaschine. Handys senden nur Aktionen. Nach jeder Änderung sendet der Fernseher den **kompletten Zustand** (kein Diff), damit Nachzügler und neu verbundene Handys sofort richtig dastehen. Was ein Handy nicht sehen darf (z. B. der Pantomime-Begriff für die anderen, die Lösung bei Kelime Oyunu), wird nicht im allgemeinen Zustand gesendet, sondern nur an den einen Spieler adressiert.
- **Handy-Ansicht:** `play.html?r=RAUMCODE`. Die Spieler-ID wird im `localStorage` gespeichert. Lädt das Handy neu oder verliert kurz die Verbindung, bekommt der Spieler seinen Platz samt Punkten zurück.
- **Raumcode:** 4 Großbuchstaben ohne verwechselbare Zeichen (kein I, O, 0, 1). Der QR-Code auf dem Fernseher enthält den vollen Link.
- **QR-Code:** kleine Bibliothek im Repo ablegen (vendored), nicht von einem CDN laden.
- **Schrift:** Rubik (unterstützt alle türkischen Buchstaben), Gewichte 400/500/700/800/900, als Dateien im Repo, nicht von Google Fonts laden.

### Echtzeit-Verbindung: Supabase

- Eigenes, **neues kostenloses Supabase-Projekt** `aile-show`, getrennt von allem Geschäftlichen.
- **Realtime Broadcast + Presence** auf dem Kanal `aile:<RAUMCODE>`. Für die Spiellogik braucht es keine Tabellen.
- Im Frontend nur der öffentliche Anon-/Publishable-Key, keine geheimen Schlüssel im Repo.
- Die gesamte Netz-Logik steckt in **einem Modul** (`js/net.js`) mit einer kleinen Schnittstelle (`connect`, `send`, `onMessage`, `onPeers`), damit man den Anbieter später tauschen kann.
- **Wichtig – automatisches Pausieren:** Supabase pausiert kostenlose Projekte, die eine Woche lang zu wenig Datenbank-Aktivität haben. Reine Realtime-Verbindungen zählen dafür nicht sicher. Deshalb:
  1. Die Liga-Ergebnisse werden in einer Tabelle gespeichert (siehe Liga), das erzeugt bei jedem Spiel echte Datenbank-Aktivität.
  2. Eine GitHub Action (`keep-alive.yml`) liest alle 3 Tage eine Zeile aus dieser Tabelle.
  3. Kann der Fernseher Supabase nicht erreichen, zeigt er eine klare Meldung: „Verbindung nicht möglich. Ist das Supabase-Projekt pausiert? Im Supabase-Dashboard auf ‚Resume project‘ klicken.“

### Fire-TV-App

Ein kleiner Android-WebView-Wrapper im Ordner `android-tv/`, der nur die GitHub-Pages-Seite im Vollbild öffnet.

- Kotlin, eine Activity mit WebView, Paketname `com.aileshow.tv`.
- Erscheint im Fire-TV-Startmenü: `LEANBACK_LAUNCHER`-Intent, `android:banner` (320×180, Logo „AİLE SHOW“ in Gold auf Dunkelblau) und App-Icon.
- Manifest: `android.software.leanback` mit `required="false"`, `android.hardware.touchscreen` mit `required="false"`, Internet-Berechtigung.
- WebView: JavaScript an, DOM Storage an, `mediaPlaybackRequiresUserGesture = false` (für Sounds), Vollbild ohne Systemleisten, Bildschirm bleibt an (`FLAG_KEEP_SCREEN_ON`).
- Zurück-Taste der Fernbedienung: im Spiel erst nachfragen, dann App schließen.
- Die Fernseher-Ansicht muss mit dem Steuerkreuz der Fernbedienung bedienbar sein (sichtbarer Fokus auf „Neues Spiel“, „Liga“, „Einstellungen“). Während des Spiels wird alles über die Handys gesteuert.
- Signieren mit Debug-Key reicht (nur für den eigenen Fernseher).
- **Installation per ADB** (ADB-Debugging ist auf dem Fire TV schon aktiv, PC und Fire TV im selben WLAN):

```bash
adb connect <FIRE-TV-IP>:5555
adb install -r android-tv/app/build/outputs/apk/debug/app-debug.apk
```

Weil die App nur die Webseite lädt, müssen spätere Änderungen am Spiel **nicht** neu installiert werden. Nur ein Push auf GitHub Pages.

### Projektstruktur (Vorschlag)

```
aile-show/
  CLAUDE.md
  design/                 # Entwürfe aus Claude Design (Vorlage, nicht Teil der App)
  web/
    index.html            # Fernseher
    play.html             # Handy
    css/
    fonts/
    vendor/               # QR-Code-Bibliothek, Supabase-Client
    js/
      net.js              # Supabase-Kanal
      state.js            # Zustandsmaschine, Ablauf, Punkte
      tv/                 # Bildschirme des Fernsehers
      phone/              # Bildschirme der Handys
      rounds/
        kelime.js
        pantomime.js
        werkenntwen.js
      sound.js            # Web-Audio-Sounds
      i18n.js             # Texte Deutsch/Türkisch
    content/
      kelime_tr.json
      kelime_de.json
      pantomime.json
      fragen.json
  scripts/
    check-content.mjs     # prüft alle Inhaltsdateien
  android-tv/
  .github/workflows/
    pages.yml
    keep-alive.yml
```

**Jede Runde ist ein eigener Baustein** mit derselben Schnittstelle, z. B.:

```js
export default {
  id: 'kelime',
  title: { de: 'Kelime Oyunu', tr: 'Kelime Oyunu' },
  setup(game, settings) {},           // Runde vorbereiten (Wörter ziehen, Reihenfolge)
  onAction(game, playerId, action) {}, // Knopfdruck von einem Handy verarbeiten
  onTick(game, now) {},               // Uhr, Zeitablauf
  tv(game) {},                        // was der Fernseher zeigt
  phone(game, playerId) {},           // was dieses Handy zeigt
};
```

Neue Runden sollen sich später ergänzen lassen, ohne den Rest anzufassen.

## Spielablauf

1. **Start (Lobby):** Fernseher zeigt Logo, QR-Code, Rundenübersicht und die Spielerliste. Auf dem Handy: Name, Sprache (Türkçe / Deutsch / Gemischt), optional Schwierigkeit für Kelime Oyunu (leicht / normal / schwer). Jeder Spieler bekommt eine Farbe und einen Kreis mit seinem Anfangsbuchstaben.
2. **Der erste Spieler ist Host** (Krone neben dem Namen). Auf seinem Handy hat er zusätzlich: Spiellänge wählen, Show starten, Pause, Runde überspringen, Punkte korrigieren (+/−), Spieler entfernen, Spiel beenden. Host kann weitergegeben werden.
3. **Runden** laut gewählter Spiellänge (siehe unten). Nach jeder Runde ein **Zwischenstand** mit Rangliste.
4. **Finale „Wer kennt wen?“** mit doppelten Punkten.
5. **Siegerehrung:** Podest, Gewinner groß. Unten: „<Letzter Platz> macht den Çay.“
6. **Liga** wird aktualisiert.

Spieler können zwischen zwei Runden dazukommen. Verliert ein Spieler, der gerade dran ist, die Verbindung, pausiert der Fernseher, und der Host kann für ihn weiterdrücken.

### Spiellänge

Zeiten gelten für 3 Spieler. Die Lobby zeigt die geschätzte Dauer passend zur Spielerzahl an.

| Länge | Ablauf | Kelime Oyunu pro Zug | Pantomime pro Spieler | Finalfragen pro Spieler |
|---|---|---|---|---|
| Kurz (ca. 20 Min.) | Kelime → Pantomime → Finale | 4 Wörter (4, 6, 8, 10 Buchstaben), 2:00 Min. | 1× | 1 |
| Normal (ca. 40 Min.) | Kelime → Pantomime → Finale | 7 Wörter (4–10 Buchstaben), 3:00 Min. | 2× | 2 |
| Lang (ca. 60+ Min.) | Kelime → Pantomime → Kelime 2 → Pantomime 2 → Finale | 7 Wörter, 3:00 Min. | 2× pro Runde | 3 |

Ab 6 Spielern: Kelime Oyunu automatisch mit weniger Wörtern pro Zug, damit niemand zu lange wartet.

## Die Runden

### Runde: Kelime Oyunu

Begriffe anhand einer Umschreibung erraten. Es spielt immer **einer allein**, die anderen schauen zu.

1. Der Fernseher zeigt die Umschreibung, Sprache und Buchstabenzahl sowie leere Buchstabenfelder. Oben: wer dran ist, die Uhr, die Leiste „Wort 3 von 7“ (4–10).
2. Jedes Wort ist am Anfang **100 Punkte pro Buchstabe** wert.
3. Handy des aktiven Spielers hat zwei große Knöpfe:
   - **„Harf alayım“ / „Buchstabe nehmen“:** deckt einen zufälligen Buchstaben auf, das Wort ist 100 Punkte weniger wert. Ist nur noch ein Buchstabe verdeckt, geht es nicht weiter.
   - **„Cevap veriyorum!“ / „Ich antworte!“:** Uhr stoppt, 10 Sekunden Countdown, der Spieler **sagt die Antwort laut**.
4. Danach zeigt der Fernseher die Lösung. Die **anderen Spieler stimmen auf ihren Handys ab:** „Richtig“ oder „Falsch“. Mehrheit entscheidet, bei Gleichstand zählt es als richtig.
5. Richtig: + Wert des Wortes. Falsch: − Wert des Wortes (wie im Original). In den Einstellungen gibt es einen **Anfänger-Modus**, in dem falsch einfach 0 Punkte bringt.
6. Läuft die Zeit ab, bringen die restlichen Wörter 0 Punkte. Dann ist der Nächste dran.
7. Sprache der Wörter je nach Wahl des Spielers: `Türkçe` → nur TR, `Deutsch` → nur DE, `Gemischt` → abwechselnd.
8. Hinweis auf dem Fernseher: „Nicht vorsagen!“ Der Host kann fürs Vorsagen 100 Punkte abziehen.

**Inhalt** (`kelime_tr.json`, `kelime_de.json`):

```json
{ "id": "tr-0042", "antwort": "künefe", "umschreibung": "Tel kadayıf ve peynirle yapılan, şerbetli ve sıcak servis edilen tatlı", "schwierigkeit": 1 }
```

- Für den Start mindestens **150 Wörter pro Sprache**, gleichmäßig über 4–10 Buchstaben verteilt (mindestens 20 pro Länge). Später ausbauen.
- Umschreibung in derselben Sprache wie die Antwort, eindeutig, ohne das Wort selbst oder seinen Wortstamm zu verwenden.
- Antworten: nur Buchstaben, keine Leerzeichen, Bindestriche oder Eigennamen. Deutsch: kein ß (würde beim Großschreiben zu SS und die Länge ändern). Umlaute zählen als ein Buchstabe.
- Großschreiben immer mit `toLocaleUpperCase('tr-TR')` bzw. `'de-DE'` (wegen i/İ und ı/I).
- Themen familienfreundlich und alltagsnah: Essen, Haushalt, Natur, Tiere, Berufe, Sport, Türkei, Deutschland, Alltag. Nichts Obskures.
- Schwierigkeit 1–3, passend zur Einstellung des Spielers.

### Runde: Pantomime (Sessiz Sinema)

Einer spielt einen **Alltagsbegriff** vor, nur mit Händen, Körper und Gesicht. Keine Filme oder Serien, weil nicht jeder dieselben kennt.

1. **Nur auf dem Handy des Vorspielers** steht der Begriff, auf Deutsch **und** Türkisch, z. B. „Zwiebeln schneiden“ und darunter „Soğan doğramak“. Dazu die Kategorie und der Hinweis „Nur du siehst das – Handy nicht zeigen!“.
2. Der Fernseher zeigt nur die Kategorie (z. B. „Tätigkeit“), eine große Uhr (60 Sekunden), wer vorspielt, wer rät, und den Hinweis „Raten auf Deutsch oder Türkisch – beides zählt“. Regel: kein Wort, kein Geräusch, nicht auf Sachen im Zimmer zeigen.
3. Die anderen rufen laut. Wer es zuerst sagt, wird vom Vorspieler auf seinem Handy angetippt („Baba hat’s erraten“).
4. Erraten: Rater **+300**, Vorspieler **+300**. Zeit abgelaufen: 0 Punkte.
5. Einmal pro Zug überspringen erlaubt (neuer Begriff, gleiche Kategorie).
6. **Team-Modus ab 5 Spielern:** zwei Teams, nur das eigene Team rät, die Punkte gehen an alle im Team. Teams mischt der Fernseher zufällig, der Host kann tauschen.

**Inhalt** (`pantomime.json`):

```json
{ "id": "p-0107", "kategorie": "taetigkeit", "de": "Zwiebeln schneiden", "tr": "Soğan doğramak", "schwierigkeit": 1 }
```

- Kategorien: `taetigkeit` (Tätigkeit / Eylem), `tier` (Tier / Hayvan), `beruf` (Beruf / Meslek), `sport` (Sport / Spor), `gegenstand` (Gegenstand / Eşya).
- Für den Start mindestens **300 Begriffe**, ungefähr gleich über die Kategorien verteilt.
- Jeder Begriff muss gut vorspielbar sein, in beiden Sprachen geläufig, familienfreundlich. Gern auch typische Familien-Situationen (Çay einschenken, Teig kneten, Einparken).

### Finale: Wer kennt wen?

Wie gut kennt ihr euch? **Doppelte Punkte.**

1. Jede Frage dreht sich um einen Spieler, den „Star“ (der Reihe nach).
2. Fernseher: „Frage über Baba“, darunter die Frage groß, z. B. „Was sagt Baba als Erstes, wenn er nach Hause kommt?“
3. **Alle tippen auf dem Handy:** der Star seine echte Antwort, die anderen ihren Tipp, was der Star antworten wird (max. 60 Zeichen, 60 Sekunden). Unten auf dem Handy: wer schon fertig ist.
4. Auflösung auf dem Fernseher: erst die echte Antwort des Stars (große goldene Karte), dann die Tipps nacheinander, mit kurzem Trommelwirbel.
5. **Der Star entscheidet auf seinem Handy** bei jedem Tipp: „passt“ oder „passt nicht“.
6. Richtiger Tipp: **+400, im Finale verdoppelt = +800**. Der Star selbst bekommt keine Punkte, damit er nicht großzügig wertet.

**Inhalt** (`fragen.json`):

```json
{ "id": "f-0012", "de": "Was sagt {name} als Erstes, wenn er/sie nach Hause kommt?", "tr": "{name} eve gelince ilk ne der?" }
```

- Mindestens **80 Fragen**, jede auf Deutsch und Türkisch.
- Türkisch: `{name}` nur als Subjekt ohne Endung verwenden („{name} eve gelince …“). Endungen an Namen („Baba’nın“, „Emirhan’ın“) wegen der Vokalharmonie vermeiden.
- Deutsch: `{name}` nicht im Genitiv verwenden. „er/sie“ ersetzt der Fernseher anhand einer optionalen Angabe beim Beitreten, sonst steht der Name.
- Lustig, aber harmlos: Gewohnheiten, Lieblingsessen, typische Sprüche, was man nie tun würde. Keine Fragen zu Aussehen, Gewicht, Geld, Beziehungen.

## Keine Wiederholungen

Der Fernseher merkt sich alle schon gespielten Inhalte (IDs pro Inhaltsdatei) im `localStorage`. Gezogen wird nur, was noch nicht dran war. Ist ein Vorrat aufgebraucht, werden die am längsten zurückliegenden wieder freigegeben. In den Einstellungen: „Verlauf zurücksetzen“.

## Aile-Liga

- Nach jedem Spiel wird das Ergebnis gespeichert: Datum, Spieler, Punkte, Sieger, Letzter.
- Speicherort: Supabase-Tabelle `spiele` (sorgt nebenbei dafür, dass das Projekt nicht pausiert). Schreib-Zugriff nur über eine RLS-Regel, die neue Zeilen erlaubt, aber kein Ändern und Löschen.
- Liga-Bildschirm auf dem Fernseher (aus der Lobby erreichbar): Siege pro Monat, aktueller Champion (Krone am Avatar in der nächsten Lobby), Serien, ewige Tabelle.
- Spieler werden über ihren Namen zugeordnet (gleicher Name = gleicher Spieler).

## Design

**Verbindliche Vorlage sind die Entwürfe im Ordner `design/`** (aus Claude Design exportiert, im Browser öffnen, Details in `design/README.md`). Look, Farben, Abstände und Schriftgrößen von dort 1:1 übernehmen. Bildschirme, die es noch nicht als Entwurf gibt, im selben Stil gestalten. Der Original-Entwurf liegt in Claude Design (nur für Emirhan sichtbar): https://claude.ai/artifact/THceNfUnYYvmhBC6j6CxPm. Größere Design-Änderungen macht Emirhan dort und legt die neuen Dateien in `design/`.

**Look:** türkische TV-Gameshow am Abend. Dunkelblau, Gold, Rot. Klar, groß, gut lesbar vom Sofa aus.

**Farben**

| Rolle | Wert |
|---|---|
| Hintergrund | `#0A1433` |
| Fläche | `#13224F` |
| Fläche hell | `#1B2D63` |
| Linie | `#2A3F7E` |
| Gold (Akzent, Buchstabenfelder, Punkte) | `#FFC233`, Kante unten `#D99A00` |
| Rot (Uhr, Finale, „Ich antworte!“) | `#E8323C`, Kante unten `#B5222B` |
| Text | `#FFFFFF` |
| Text gedämpft | `#A9B6DD` |
| Text weich | `#C9D3F2` |
| Spielerfarben (Text darauf dunkel) | `#FF8A3D`, `#4FC3F7`, `#B388FF`, `#5EE6A8`, `#FF6F91`, `#7FDBDA`, `#F4A261`, `#E2E8F0` |

**Schrift:** Rubik. Überschriften 800–900, Text 400–500.

**Fernseher**

- Feste 16:9-Bühne mit 1280×720 als Basis (genau wie die Entwürfe in `design/`), per `transform: scale()` auf jeden Bildschirm eingepasst. Rundherum 5 % Rand wegen Overscan.
- Einheitliche Kopfzeile: links Runden-Abzeichen (gold, „RUNDE 1“; im Finale rot, „FINALE“) plus Rundenname, Mitte ein Chip mit Avatar („Baba ist dran“), rechts die Uhr als rote Pille oder Zusatzinfo.
- Unten immer die Punkteleiste: eine Karte pro Spieler mit Avatar, Name, Punkten. Wer dran ist, hat einen Rahmen in seiner Farbe.
- **Lobby:** links „AİLE SHOW“ (AİLE in Gold) mit roter Pille „Familien-Gameshow“, darunter eine Reihe goldener Glühbirnen-Punkte, der Satz „Drei Runden, ein Sieger. Wer verliert, macht den Çay.“ und die Runden als Karten mit goldener Nummer (Finale mit roter Nummer und Abzeichen „×2 Punkte“). Rechts eine weiße Karte „Mitspielen“ mit QR-Code und darunter die Liste „Dabei“ mit Avatar, Name, Sprach-Etikett und Haken.
- **Kelime Oyunu:** Leiste mit den Buchstabenzahlen 4–10 (erledigt = gold mit Haken, aktuell = weiß, offen = gedämpft). Darunter eine Karte mit Sprach-Etikett, Buchstabenzahl und der Umschreibung in großer Schrift. Darunter die Buchstabenfelder als große Quadrate: aufgedeckt gold mit dunklem Buchstaben, verdeckt dunkel mit goldenem Rand. Darunter „400 Punkte für dieses Wort · jeder Buchstabe kostet 100“.
- **Pantomime:** drei Spalten. Links eine Karte mit Kategorie und dem Hinweis „Raten in beiden Sprachen“ (Etiketten DEUTSCH / TÜRKÇE) und den Regeln. In der Mitte eine große runde Uhr (goldener Ring, der abläuft). Rechts „Es raten“ mit den Ratern und der Punkteregel.
- **Finale:** die Frage groß und zentriert, darunter die echte Antwort des Stars als goldene Karte, darunter die Tipps als Karten mit Avatar, Text und rundem Symbol (gold mit Haken und „+800“ oder rot mit Kreuz und „0“).

**Handy**

- Hochformat, große Knöpfe (mindestens 64 px hoch), oben Avatar, Name, Rundenname und Uhr.
- Oberfläche in der Sprache des Spielers (`Gemischt` → Deutsch).
- Bildschirm bleibt an (Screen Wake Lock API, wo verfügbar). Kurz vibrieren, wenn man dran ist.
- **Kelime Oyunu (aktiver Spieler):** Karte „Sıra sende!“ mit Wortnummer, Mini-Buchstabenfeldern und Punktwert. Unten die zwei großen Knöpfe (gold „Harf alayım −100 puan“, rot „Cevap veriyorum!“). Für die anderen: Zuschauen-Ansicht, nach der Antwort „Richtig / Falsch“.
- **Pantomime (Vorspieler):** goldene Karte mit Begriff in beiden Sprachen. Unten ein Knopf pro Rater in dessen Farbe („Baba hat’s erraten“) und „Überspringen (noch 1×)“.
- **Finale:** Frage-Karte mit „Frage über Baba“, Textfeld für den Tipp, goldener Knopf „Tipp abschicken“, unten „Wer ist fertig?“.

**Sounds** (selbst erzeugt per Web Audio, leise einstellbar): Ding bei richtig, tiefer Buzzer bei falsch, Ticken in den letzten 5 Sekunden, Trommelwirbel vor der Auflösung, kurzer Jingle bei der Siegerehrung.

## Inhalte prüfen

`scripts/check-content.mjs` muss vor jedem Commit fehlerfrei durchlaufen:

- Kelime: Länge 4–10 (nach `toLocaleUpperCase` mit der richtigen Sprache gezählt), nur Buchstaben, kein ß, keine doppelten Antworten, Antwort kommt nicht in der Umschreibung vor, mindestens 20 Wörter pro Länge und Sprache.
- Pantomime: `de` und `tr` vorhanden, gültige Kategorie, keine Duplikate.
- Fragen: `de` und `tr` enthalten `{name}`, im Türkischen folgt auf `{name}` kein Apostroph.
- Alle IDs eindeutig.

Neue Inhalte immer nur in `content/*.json`, nie im Code.

## Meilensteine

1. **V1 – Grundgerüst:** Lobby mit QR-Code, Beitreten per Handy, Host-Steuerung, Kelime Oyunu komplett spielbar. Lokal getestet mit einem Fernseher-Fenster und drei Handy-Fenstern (private Fenster, damit jedes eigene Speicherdaten hat). Auf GitHub Pages online.
2. **V2 – Fire TV:** WebView-App gebaut und per ADB auf den Fire TV installiert. Auf dem Stick testen: Schrift, Geschwindigkeit, Verbindung, Sounds.
3. **V3 – alle Runden:** Pantomime, Finale, Zwischenstand, Siegerehrung.
4. **V4 – länger spielen:** Spiellänge, Wiederhol-Runden, keine Wiederholungen, Liga mit Supabase-Tabelle, Keep-alive-Action.
5. **V5 – Feinschliff:** Sounds, Team-Modus, mehr Inhalte.

Ideen für spätere Runden (als eigene Bausteine): Schätz-Duell (Zahlenfragen, wer am nächsten dran ist), „Wer bin ich?“.

## Was Emirhan liefern bzw. freigeben muss

- Neues Supabase-Projekt anlegen (oder freigeben, dass Claude Code es über die Supabase-Anbindung anlegt) und die Projekt-URL plus Anon-Key nennen.
- Freigabe, das öffentliche GitHub-Repo `aile-show` anzulegen und GitHub Pages einzuschalten.
- Die IP-Adresse des Fire TV (Einstellungen → Mein Fire TV → Info → Netzwerk).

## Status

- [x] Konzept und Entwurf fertig (siehe oben)
- [x] V1 Grundgerüst – online: https://emirc16-a11y.github.io/aile-show/ (Handys: `play.html?r=RAUM`)
- [x] V2 Fire TV – APK (`android-tv/`, Kotlin, AGP 8.7.3, Gradle-Wrapper 8.10.2, JDK 17 unter `~/.local/jdk17`) auf dem Stick installiert, WebView Chromium 118, Familie spielt darauf
- [x] V3 alle Runden – lokal mit TV + 3 Handys durchgespielt (Kelime richtig/falsch, Harf, Pantomime mit Pas/Zeitablauf, Finale mit Bewertung, Zwischenstand, Siegerehrung, Liga-Speichern, Host-Menü, Pause/Wiederverbinden)
- [x] V4 länger spielen – Spiellänge kurz/normal/lang, Inhalte ohne Wiederholung (localStorage), Liga in Supabase-Tabelle `spiele`, Keep-alive-Action alle 3 Tage
- [x] V5 Feinschliff – Web-Audio-Sounds, Team-Modus ab 5 Spielern, 175+175 Wörter, 320 Pantomime-Begriffe, 110 Fragen
- [x] Zweites Spiel **Mahalle Kralı** (05.12.) – Host wählt in der Lobby Aile Quiz oder Mahalle Kralı (`host:game`, `game.game`). Logik `web/js/rounds/mahalle.js` (eine Runde `mahalle` = ganzes Brettspiel), Daten `web/content/mahalle.json` (von `check-content` geprüft), Liga speichert `laenge='mahalle'` und zählt Siege getrennt. 30 simulierte Partien (2–6 Spieler) fehlerfrei; auf dem Fernseher noch nicht mit echten Handys gespielt.

### Konten und Zugänge
- GitHub: privates Konto `emirc16-a11y`, Repo `emirc16-a11y/aile-show` (öffentlich, Pages per Actions). Im `gh` auf diesem Mac ist `cls-hq` aktiv: für dieses Repo `GH_TOKEN=$(gh auth token -u emirc16-a11y)` benutzen.
- Supabase: Organisation „Aile“ (Free), Projekt-Ref `mpktfzqpfrdpezeedkab`. Tabelle `spiele` mit RLS (nur insert/select für anon).

### Fire TV installieren (wenn der Fernseher an ist)
```bash
adb connect 192.168.178.22:5555
adb install -r android-tv/app/build/outputs/apk/debug/app-debug.apk
```
Neu bauen: `cd android-tv && JAVA_HOME=~/.local/jdk17/Contents/Home ./gradlew assembleDebug`. Danach im dumbtv-Launcher (`/sdcard/Android/data/tv.dumbtv.home/files/home.conf`) `com.aileshow.tv` in `apps.order` eintragen und mit `adb shell input keyevent KEYCODE_HOME` neu laden (dumbtv nie force-stoppen). Auf dem Stick prüfen: WebView-Version (ES-Module brauchen Chromium 61+), Schrift, Sounds, Fernbedienung.
