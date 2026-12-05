# Entwürfe – Aile Show

Diese Dateien sind die Design-Vorlage aus Claude Design. Einfach im Browser öffnen.

| Datei | Bildschirm | Größe |
|---|---|---|
| `tv-1-start.html` | Fernseher: Start mit QR-Code und Spielerliste | 1280×720 |
| `tv-2-kelime-oyunu.html` | Fernseher: Runde 1, Kelime Oyunu | 1280×720 |
| `tv-3-pantomime.html` | Fernseher: Runde 2, Pantomime | 1280×720 |
| `tv-4-finale.html` | Fernseher: Finale, Wer kennt wen? | 1280×720 |
| `handy-1-kelime-oyunu.html` | Handy des aktiven Spielers bei Kelime Oyunu (Türkisch) | 390×844 |
| `handy-2-pantomime.html` | Handy des Vorspielers bei der Pantomime | 390×844 |
| `handy-3-finale.html` | Handy beim Tippen im Finale | 390×844 |

## So verwenden

- **Look 1:1 übernehmen:** Farben, Schrift (Rubik), Abstände, Rundungen, Schriftgrößen und Aufbau stehen direkt in den Inline-Styles.
- **Fernseher:** Die App baut die Bühne genau in 1280×720 wie hier und skaliert sie mit `transform: scale()` auf die Bildschirmgröße. So passen alle Maße aus den Entwürfen ohne Umrechnen.
- **Handy:** Die Entwürfe sind auf 390 px Breite gebaut. In der App flexibel machen (volle Breite, Höhe nach Inhalt), aber Größen und Abstände beibehalten.
- **Inhalte sind Beispiele:** Namen (Baba, Emirhan, Kardeş), Punkte, Wörter und Fragen sind Platzhalter.
- Der QR-Code auf dem Startbildschirm ist nur ein Muster. In der App wird ein echter erzeugt.
- In der App die Schrift aus dem Repo laden (`web/fonts/`), nicht von Google Fonts wie hier.

## Noch nicht entworfen

Diese Bildschirme im selben Stil ergänzen:

- Handy: Beitreten (Name, Sprache, Schwierigkeit), Warten in der Lobby, Host-Einstellungen (Spiellänge, Start, Pause, Punkte korrigieren)
- Handy: Zuschauen, wenn ein anderer dran ist, und Abstimmen „Richtig / Falsch“ bei Kelime Oyunu
- Handy: Star-Ansicht im Finale (echte Antwort eingeben, danach Tipps mit „passt / passt nicht“ bewerten)
- Fernseher: Zwischenstand nach jeder Runde, Siegerehrung („… macht den Çay“), Liga, Verbindungsfehler
