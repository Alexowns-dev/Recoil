![RECOIL: Jeder Schuss bewegt dich. Schneller 3D-Shooter direkt im Browser](docs/bilder/titelbild.jpg)

# RECOIL

RECOIL ist ein schneller 3D-Shooter für den Desktop-Browser. Die Waffe ist zugleich dein wichtigstes Fortbewegungsmittel: Jeder Schuss stößt dich in die Gegenrichtung.

**Spielen:** [recoil.alexgaitanidis.de](https://recoil.alexgaitanidis.de) (Desktop-Browser mit Maus und Tastatur, ohne Online-Duell)

## Spielprinzip

- Schieß nach unten, um höher zu springen, oder nach hinten, um schneller zu werden.
- Kombiniere Rückstoß, Sprint und Rutschen, um Abgründe und Dächer zu erreichen.
- Besiege Gegner mit Pistole, Sniper, SMG oder Messer. Auf Arenen mit offenen Rändern kannst du sie auch hinunterstoßen.

## Screenshots

| | |
| --- | --- |
| ![Hauptmenü mit Battle Royale](docs/bilder/menue.jpg) | ![Anflug auf die Insel Halcyon Isle](docs/bilder/battle-royale.jpg) |
| Hauptmenü | Battle Royale: Anflug auf die Insel |
| ![Arena Sky Crown](docs/bilder/sky-crown.jpg) | ![Arena Freighter](docs/bilder/freighter.jpg) |
| Sky Crown | Freighter |
| ![Arena Skyline Hotel](docs/bilder/skyline-hotel.jpg) | ![Arena Hollow Farm](docs/bilder/hollow-farm.jpg) |
| Skyline Hotel | Hollow Farm |
| ![Marktplatz auf der Insel](docs/bilder/insel.jpg) | ![Spind mit Waffen-Skins](docs/bilder/spind.jpg) |
| Auf der Insel | Spind mit Waffen-Skins |

Alle Bilder stammen aus dem Spiel. Für die Aufnahmen wurden Spieler und Bots passend aufgestellt.

## Funktionen

**Spielmodi**

- **Duell:** 1 gegen 1 gegen einen Bot
- **Brawl:** jeder gegen jeden, bis 20 Punkte
- **Team Deathmatch:** Team gegen Team, bis 50 Punkte
- **Battle Royale:** du gegen 44 Bots auf einer Insel mit 25 Orten, mit Beute, Truhen, Schilden und schrumpfender Zone
- **Üben:** freies Gelände, drei Zeitrennen und Zieltraining
- **Online-Duell:** 1 gegen 1 über einen eigenen Spielserver, dazu eine Freundesliste mit Freundescode ohne Konto

**Außerdem**

- Sieben Arenen: Plaza, Twin Spires, Sky Crown, Foundry, Freighter, Hollow Farm und Skyline Hotel
- Vier Bot-Stufen: Easy, Medium, Hard und Insane
- Spind mit Waffen- und Roboter-Skins, Aufträgen und einem Shop mit Spielwährung (kein echtes Geld)
- Kill-Cam und speicherbare Clips
- Vier Grafikstufen: Low, Medium, High und Ultra
- Oberfläche auf Deutsch und Englisch

## Steuerung

| Taste | Aktion |
| --- | --- |
| W A S D | Bewegen |
| Maus | Umsehen |
| Linke Maustaste | Schießen |
| Rechte Maustaste | Zielen |
| Leertaste | Springen |
| Umschalt links | Sprinten |
| C | Ducken, im Lauf rutschen |
| 1 bis 4 | Waffe wählen |
| Q | Letzte Waffe |
| R | Nachladen, beim Üben Neustart |
| K | Clip speichern |
| Esc | Pause |

**Nur im Battle Royale**

| Taste | Aktion |
| --- | --- |
| F | Aufheben, tauschen, Truhe öffnen |
| 5 / 6 | Verband / Medkit |
| 7 / 8 | Schildzelle / Schild-Akku |
| X / V | Schnell heilen / schnell Schild aufladen |
| M | Karte |

Die Tasten lassen sich in den Einstellungen ändern.

## Technik

- **Sprache:** TypeScript
- **3D-Darstellung:** Three.js, ohne fertige Spiel-Engine
- **Spiellogik:** eigene Physik mit 60 festen Schritten pro Sekunde. Gleiche Eingaben führen auf derselben JavaScript-Engine zum gleichen Ergebnis.
- **Sound:** entsteht komplett im Browser, es gibt keine Audiodateien
- **Online:** Node.js-Server mit WebSockets, der dieselbe Spiellogik nutzt
- **Werkzeuge:** Vite, Vitest, Playwright, ESLint und Prettier

| Ordner | Inhalt |
| --- | --- |
| `src/sim` | Spiellogik und Physik |
| `src/bot` | Bots |
| `src/render` | 3D-Darstellung |
| `src/levels` | Arenen und Insel |
| `src/server`, `src/net` | Spielserver und Online-Verbindung |
| `src/ui`, `src/audio` | Menüs, Anzeigen und Sound |
| `e2e` | Browser-Tests |
| `tools` | Mess- und Hilfswerkzeuge |
| `docs` | Projektunterlagen |

## Starten

Du brauchst [Node.js](https://nodejs.org) (geprüft mit Version 26) und einen aktuellen Desktop-Browser.

```bash
npm install
npm run dev
```

Öffne danach <http://localhost:5173>. Falls PowerShell unter Windows `npm` blockiert, nimm `npm.cmd`.

Für Online-Duelle und Freundesliste starte zusätzlich in einem zweiten Fenster den Spielserver:

```bash
npm run server
```

**Weitere Befehle**

| Befehl | Zweck |
| --- | --- |
| `npm run check` | Typprüfung, Codeprüfung und Tests |
| `npm run build` | Fertige Version im Ordner `dist` erstellen |
| `npm run test:e2e` | Browser-Tests (vorher einmal `npx playwright install chromium`) |

## Quellen

- **Oberflächen im Spiel:** [Poly Haven](https://polyhaven.com), CC0. Einzelnachweise in [public/surfaces/LICENSES.md](public/surfaces/LICENSES.md).
- **Grafik-Testszene:** Modelle und Texturen von [Poly Haven](https://polyhaven.com), [Kenney](https://kenney.nl) und Quaternius, CC0. Einzelnachweise in [public/lookdev/LICENSES.md](public/lookdev/LICENSES.md).
- **Bibliotheken:** [Three.js](https://threejs.org), [lil-gui](https://lil-gui.georgealways.com) und [ws](https://github.com/websockets/ws), alle unter MIT-Lizenz.
- Karten, Waffen, Roboter und Sounds im Spiel werden per Code erzeugt.

## Status

RECOIL ist in Entwicklung, aktuell Version 0.37.0. Die öffentliche Version läuft ohne Spielserver, deshalb fehlen dort Online-Duell und Freundesliste. Den aktuellen Stand beschreibt [docs/PROGRESS.md](docs/PROGRESS.md), die Entstehung [docs/HISTORY.md](docs/HISTORY.md) (beide auf Englisch).

Der Code entstand mit Unterstützung von KI-Werkzeugen.

Für dieses Projekt ist keine freie Lizenz vergeben. Alle Rechte liegen beim Autor, ausgenommen die oben genannten Inhalte Dritter.
