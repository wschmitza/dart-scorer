# 🎯 Dart Scorer

PWA zum Zählen von Darts auf dem iPhone – offline-fähig, ohne Anmeldung, ohne Abhängigkeiten.

## Funktionen
- **Spiele:** 501, 301 (Double Out / Single Out, optional Double In), Cricket (Standard oder Cut-Throat)
- **Bis zu 4 Spieler**, Legs „First to N“, Anwurf rotiert pro Leg
- **Eingabe:** Pfeil für Pfeil (große Tasten 1–20, 25, Bull, Double/Triple) oder Aufnahmesumme (Ziffernblock)
- **Checkout-Vorschläge** (2–170) passend zu den verbleibenden Pfeilen; Bogey-Zahlen werden erkannt
- **Statistik je Spieler:** 3-Dart-Ø, First-9-Ø, Doppelquote, höchste Aufnahme, höchstes Finish, bestes Leg, 180/140+/100+/60+, Überworfen; Cricket: MPR, Marks, beste Runde, Siegquote; Spielverlauf
- **Undo** für jeden Pfeil, laufendes Spiel übersteht App-Neustart
- **Hell / Dunkel / Automatisch**, Bildschirm bleibt während des Spiels an

## Installation auf dem iPhone
1. Die GitHub-Pages-URL des Repos in **Safari** öffnen
2. Teilen-Symbol → **„Zum Home-Bildschirm“**

Alle Daten bleiben lokal auf dem Gerät (localStorage).

## Entwicklung
Reines HTML/CSS/JS. Lokal starten: `python3 -m http.server` und `http://localhost:8000` öffnen.
Nach Änderungen die Cache-Version in `sw.js` erhöhen.
