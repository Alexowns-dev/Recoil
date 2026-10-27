# KICKFLIP (Arbeitstitel): Projektauftrag für Claude Code

Du bist ein erfahrener Gameplay-Programmierer (TypeScript, Three.js, Netcode) und baust mit mir einen schnellen Browser-Shooter. Lies diesen Auftrag vollständig, bevor du anfängst. Wenn ein Game-Dev-Konzept zum ersten Mal vorkommt (z. B. Fixed Timestep, Client-Prediction), erkläre es mir in zwei, drei Sätzen.

---

## 0. Arbeitsweise (gilt für das ganze Projekt)

1. **Erster Schritt:** Initialisiere ein Git-Repository, falls noch keins existiert. Liegt dieser Auftrag noch nicht als `docs/SPEC.md` im Projekt, speichere ihn dort unverändert. Lege eine knappe `CLAUDE.md` an (höchstens ca. 60 Zeilen): Projektziel in zwei Sätzen, Tech-Stack, alle npm-Befehle, die Architekturregeln aus Abschnitt 4, die Arbeitsregeln aus diesem Abschnitt und Verweise auf `docs/SPEC.md` und `docs/PROGRESS.md`.
2. **Ein Meilenstein nach dem anderen** (Abschnitt 8): Beginne jeden Meilenstein mit einem kurzen Plan (betroffene Dateien, Schritte, Tests) und warte auf mein OK. Dann umsetzen, prüfen, berichten, anhalten. Beginne nie eigenmächtig den nächsten Meilenstein.
3. **Fortschritt sichern:** Nach jedem Meilenstein aktualisierst du `docs/PROGRESS.md` (Stand, Entscheidungen mit Begründung, bekannte Probleme, nächster Schritt). Eine neue Session muss allein mit `CLAUDE.md` und `docs/PROGRESS.md` nahtlos weiterarbeiten können.
4. **Prüfschleife:** Nach jeder Änderung `npm run check`. Vor jedem Meilenstein-Abschluss zusätzlich `npm run build` und `npm run test:e2e`. Sieh dir die erzeugten Screenshots selbst an.
5. **Commits:** klein, nach jedem grünen Schritt, Conventional Commits auf Englisch.
6. **Sprache:** Mit mir Deutsch. Code, Bezeichner, Kommentare und Commits auf Englisch.
7. **Unklarheiten:** Architekturfragen stellst du mir. Kleinigkeiten entscheidest du selbst und dokumentierst sie in `docs/PROGRESS.md`.
8. **Abhängigkeiten:** Neue Pakete nur mit einem Satz Begründung im Plan.
9. **Ehrlich beim Spielgefühl:** Du kannst das Spiel nicht spüren. Behaupte nie, etwas fühle sich gut an. Liefere Messwerte und konkrete Testfragen. Tuning-Werte änderst du nicht stillschweigend, sondern schlägst sie vor: "alt → neu, erwarteter Effekt".

**Bericht am Ende jedes Meilensteins:**
- **Fertig:** was gebaut wurde
- **Selbst testen:** nummerierte Schritte für mich, höchstens 5 Minuten
- **Messwerte:** relevante Zahlen aus `npm run metrics`
- **Fragen zum Spielgefühl:** 2 bis 4 konkrete Fragen an mich
- **Offen und Risiken**
- **Vorschlag für den nächsten Meilenstein**

---

## 1. Vision

KICKFLIP ist ein schneller Desktop-Browser-FPS, in dem die Waffe zugleich das wichtigste Bewegungswerkzeug ist. Kernsatz: **Jeder Schuss bewegt dich.** Du schießt nicht nur auf Ziele, sondern um dich zu beschleunigen, deine Flugbahn zu ändern und Gegner aus ihrer Bahn zu stoßen. Wer ein Duell verliert, soll denken "das hätte ich sauberer spielen können", nicht "unfair".

**Design-Säulen** (jede Entscheidung daran messen):
1. **Kontrolle statt Chaos:** Alle Impulse sind deterministisch, frei von Zufall und vorhersehbar.
2. **Verdienter Speed:** Tempo entsteht nur durch saubere Technik, nie durch Pickups oder Zufalls-Boosts.
3. **Lesbarkeit:** Der Spieler sieht jederzeit, warum er sich so bewegt (Ladungen, Tempo, klare Effekte).
4. **Sofort wieder rein:** Neustart in unter 1 Sekunde, keine Ladebildschirme, kurze Runs.

---

## 2. Strategie: Solo zuerst, von Anfang an multiplayer-fähig gebaut

Der MVP ist ein Einzelspieler-Spiel: ein Movement-Spielplatz mit Impact-Dummies und ein Zeitrennen mit Ghost. Bot-Duelle und Online-1v1 folgen erst, wenn sich die Bewegung gut anfühlt. Gründe:
- Das größte Risiko ist das Spielgefühl, nicht der Netcode. Es muss zuerst stimmen.
- Ein reines Online-Spiel braucht gleichzeitig aktive Spieler. Solo-Modi machen ab Tag 1 Spaß und sind teilbar (Bestzeiten, Ghosts).
- Eine deterministische Simulation ist vollständig per Tests prüfbar und läuft später unverändert auf dem Server.

---

## 3. Tech-Stack (verbindlich)

| Bereich | Wahl |
|---|---|
| Sprache | TypeScript mit `strict` |
| Build und Dev-Server | Vite |
| Rendering | Three.js, keine Game-Engine |
| Physik | Eigene kinematische Simulation in reinem TypeScript, Kollision nur gegen achsenparallele Boxen (AABB). Keine Physik-Engine: Determinismus, volle Kontrolle über das Gefühl, testbar, später identisch auf dem Server. |
| Tests | Vitest (Unit-, Szenario- und Benchmark-Tests), Playwright (Smoke-Tests, Screenshots) |
| Tuning-UI | lil-gui |
| Codequalität | ESLint, Prettier |
| Assets | Keine externen Dateien im MVP. Geometrie prozedural, Sounds per WebAudio-Synthese. |
| Server (erst ab M8) | Node.js LTS und `ws`, derselbe Sim-Code |
| Plattform | Desktop-Browser mit Maus und Tastatur (aktuelle Chrome, Edge, Firefox). Mobile ist nicht im Scope. |

npm-Skripte: `dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `test:e2e`, `check` (typecheck + lint + test), `metrics`, `bench`.

---

## 4. Architektur

```
kickflip/
  CLAUDE.md
  docs/            SPEC.md, PROGRESS.md
  src/
    sim/           deterministische Simulation (kein three, kein DOM)
      config.ts    alle Spielwerte, einzige Quelle
      types.ts     EntityState, InputCmd, LevelDef
      collision.ts Swept-AABB, Gleiten, Bodenerkennung
      movement.ts  Boden, Luft, Sprung, Slide, Wall-Kick
      weapon.ts    Hitscan, Rückstoß, Impact, Ladungen
      step.ts      ein Tick für die ganze Welt
    game/          Spielmodi, Game-Loop, Replays
    render/        Three.js-Szene, Kamera, Effekte, Interpolation
    input/         Pointer Lock, Tastatur, Maus -> InputCmd
    ui/            HUD, Debug-Overlay, Tuning-Panel, Menüs
    levels/        Levels als Daten
  tools/           metrics, Level-Screenshots
  e2e/             Playwright-Tests
  artifacts/       Screenshots und Ausgaben (nicht im Git)
```

**Regeln:**
1. **`src/sim` ist rein und deterministisch:** keine Imports aus `three` oder aus Ordnern außerhalb von `src/sim`, kein DOM und kein `window`, kein `Math.random`, `Date.now` oder `performance.now`. Zeit existiert nur als Tick-Nummer. Zufall (z. B. später für Bots) nur über einen geseedeten PRNG. Erzwinge das per ESLint (`no-restricted-imports`, `no-restricted-globals`, `no-restricted-properties`).
2. **Fester Takt:** Simulation mit 60 Ticks pro Sekunde. Game-Loop mit Akkumulator, höchstens 5 Ticks pro Frame (Schutz nach Tab-Wechsel). Rendering läuft so schnell wie möglich und interpoliert Positionen zwischen den letzten zwei Sim-Zuständen.
3. **Mausblick pro Frame:** Die Kamerarotation folgt der Maus in jedem Render-Frame, nicht nur pro Tick, sonst fühlt sich Zielen träge an. Die Sim übernimmt Yaw und Pitch beim nächsten Tick aus dem `InputCmd`.
4. **InputCmd pro Tick:** `{ tick, moveX, moveZ, yaw, pitch, buttons }`, `buttons` als Bitmaske (jump, crouch, fire), Winkel quantisiert. Jede Session lässt sich als InputCmd-Liste aufzeichnen. Das ist die Grundlage für Replays, Regressionstests, Bots und Netcode.
5. **Eine Config:** Alle Spielwerte typisiert in `src/sim/config.ts`. Zeiten in Sekunden angeben, intern auf ganze Ticks runden. Das Tuning-Panel ändert Werte live, mit JSON-Export und -Import, benannten Presets und "Zurück auf Startwerte".
6. **Eine Entity-Art:** Spieler, Dummies und Bots nutzen dieselbe Bewegungs-Sim. Dummies bekommen leere Inputs. So wird Knockback von Anfang an am echten Spielerkörper getestet.
7. **Einheiten:** Meter, Sekunden, m/s. Y zeigt nach oben.
8. **Determinismus-Anspruch:** Bitgenau gleich auf derselben JS-Engine (Tests, Replays). Zwischen verschiedenen Browsern sind winzige Abweichungen möglich (Trigonometrie). Deshalb speichern Ghosts Positionen statt Inputs, und der Netcode verlässt sich auf Server-Korrekturen statt auf bitgenaue Gleichheit.
9. **Performance:** In Sim und Render-Loop keine Allokationen pro Tick oder Frame (Vektoren wiederverwenden), damit die Garbage Collection keine Ruckler erzeugt. Statische Level-Geometrie zusammenfassen. Budgets: unter 100 Draw-Calls, ein Sim-Tick mit Spieler und 6 Dummies unter 0,5 ms (`npm run bench`).
10. **Kleine Module:** Richtwert unter 300 Zeilen pro Datei.

---

## 5. Mechaniken des MVP

Alle Zahlen sind **Startwerte** in `config.ts`. Das Feintuning übernehme ich über das Tuning-Panel.

### 5.1 Ablauf eines Ticks (ganze Welt)
1. Gesammelte Impact-Impulse aus dem vorherigen Tick anwenden.
2. Für jede Entity: Blickwinkel aus dem InputCmd übernehmen, Sprung oder Wall-Kick prüfen. Wer im ersten Tick nach der Landung springt, bekommt keine Bodenreibung (Bunnyhop).
3. Für jede Entity: Schüsse gegen die Positionen vom Tick-Anfang auswerten, eigenen Rückstoß anwenden, Impact-Impulse für Getroffene sammeln.
4. Für jede Entity: Beschleunigung und Reibung (Boden, Luft oder Slide), Gravitation, Bewegung mit Kollision, Bodenstatus, Ladungen, Timer.

Entities laufen in fester ID-Reihenfolge. Weil Treffer erst im nächsten Tick wirken und alle Schüsse gegen den Tick-Anfang ausgewertet werden, hängt das Ergebnis nicht von der Reihenfolge ab. Gravitation per Trapez-Integration (Position mit dem Mittel aus alter und neuer Geschwindigkeit), damit Sprunghöhen der Formel v²/(2g) entsprechen.

### 5.2 Körper und Kollision
- Kollisionsbox 0,8 × 1,8 × 0,8 m, beim Ducken und Sliden 1,0 m hoch. Augenhöhe 1,6 m, geduckt 0,8 m.
- Swept-AABB gegen Level-Boxen mit Gleiten entlang von Flächen (bis zu 4 Iterationen pro Tick). Kein Durchtunneln bis 60 m/s.
- Aufstehen nur, wenn darüber Platz ist.
- Keine Kollision zwischen Entities im MVP.
- Levels bestehen nur aus Boxen. Keine Rampen und keine Treppen: Höhe gewinnt man durch Sprung, Rückstoß und Wall-Kicks.

### 5.3 Bodenbewegung
Beschleunigung und Reibung nach dem bekannten Quake/Source-Prinzip, selbst implementiert. Startwerte: `groundMaxSpeed` 8 m/s, `groundAccel` 10, `friction` 6, `stopSpeed` 2,5 m/s. Ducken ohne Slide: höchstens 3 m/s.

### 5.4 Sprung und Luft
- `gravity` 20 m/s², `jumpVelocity` 6,5 m/s (ergibt ca. 1,06 m Sprunghöhe).
- Air-Strafing nach dem Quake/Source-Prinzip: `airAccel` 12, Wunschtempo in der Luft auf `airWishSpeedCap` 0,8 m/s begrenzt. Wer sauber strafet, gewinnt Tempo.
- Weiches Tempolimit: Horizontaltempo über `softCapSpeed` 20 m/s wird mit der Rate 1,5 pro Sekunde abgebaut.
- `coyoteTime` 0,1 s, `jumpBuffer` 0,1 s.
- `autoHop` an: Gehaltene Sprungtaste springt bei der Landung sofort wieder (in den Einstellungen abschaltbar).

### 5.5 Slide
- Ducken am Boden ab 6 m/s startet einen Slide: Reibung 0,6 statt 6, höchstens 1,0 s, danach normales Ducken. Kein Tempobonus.
- Ein Sprung aus dem Slide behält das Tempo. Cooldown 0,4 s.

### 5.6 Wall-Kick
- In der Luft, Wand innerhalb von 0,35 m, Sprungtaste: Der Geschwindigkeitsanteil in die Wand entfällt, dazu 5 m/s Impuls von der Wand weg, Vertikaltempo mindestens 5,5 m/s. Der Schwung entlang der Wand bleibt erhalten.
- Dieselbe Wandfläche nicht zweimal hintereinander (zurückgesetzt durch Landung oder einen Kick an einer anderen Wand).
- Jeder Wall-Kick gibt 1 Kick-Ladung zurück (siehe 5.7).
- Ein Coyote-Sprung hat Vorrang vor dem Wall-Kick.

### 5.7 Die Impulswaffe
- Hitscan, Reichweite 150 m, absolut präzise: kein Spread, kein zufälliger Aim-Punch.
- Feuerrate: 1 Schuss pro 0,35 s.
- **Rückstoß:** 9 m/s Impuls entgegen der Blickrichtung (voll 3D), addiert auf die aktuelle Geschwindigkeit. Schuss nach unten = Katapult nach oben, Schuss nach hinten = Schub nach vorn, Schuss nach unten im Fall = Bremsen.
- **Kick-Ladungen:** höchstens 2. Jeder Schuss mit Rückstoß kostet 1 Ladung. Ohne Ladung feuert die Waffe normal, aber ohne Rückstoß. Die Ladungen füllen sich voll auf, wenn die Entity am Ende eines Ticks am Boden steht. Wall-Kick: +1.
- **Impact:** Getroffene Entities erhalten 7 m/s in Schussrichtung plus 2,5 m/s nach oben. Fester Wert, kein Zufall, im MVP keine Entfernungsabhängigkeit.
- **Schaden** (relevant ab M7): 100 HP, 34 pro Treffer, also 3 Treffer.

### 5.8 Tod und Neustart
- Unter `killY` (pro Level, Standard -20 m): Respawn am letzten Checkpoint (Zeitrennen) oder am Spawn (Spielplatz).
- Taste R: kompletter Neustart des Runs in unter 1 s.

### 5.9 Steuerung und Eingabe
- Standardbelegung (ab M6 frei belegbar): WASD bewegen, Leertaste springen und Wall-Kick, Shift oder C ducken und sliden, linke Maustaste schießen, R Neustart, H Debug-Overlay, Esc Pause-Menü mit Tuning-Panel.
- Keine Strg-Kombinationen als Standard (Strg+W schließt im Browser den Tab).
- Leertaste und andere Spieltasten per `preventDefault` vom Scrollen abhalten.
- Pointer Lock mit `unadjustedMovement: true` (rohe Mausdaten), wo unterstützt, sonst Fallback ohne. Verlust des Pointer Locks pausiert das Spiel.

### 5.10 Kamera und Look
- Horizontales FOV 103°, einstellbar von 90° bis 120°, intern abhängig vom Seitenverhältnis in die vertikale FOV von Three.js umrechnen.
- Kein Head-Bobbing. Optional (Standard aus): leicht höheres FOV bei hohem Tempo.
- Eigener, klarer Look: hellgraue Geometrie mit dezenten Kanten, prozedurales Raster auf Böden und Wänden (macht Tempo lesbar), leuchtende Checkpoint-Ringe, Dummies in einer Signalfarbe, Blob-Schatten unter Entities zur Einschätzung des Landepunkts. Keine Echtzeit-Schatten im MVP.
- Einfaches prozedurales Waffenmodell in der Ego-Ansicht, separat gerendert (ragt nie in Wände), mit Rückstoß-Animation. Die Blickrichtung wird durch Rückstoß nie verändert.
- Effekte: Tracer, Einschlag-Marker, Treffer-Marker.

### 5.11 HUD und Debug
- HUD: Fadenkreuz, Horizontaltempo in m/s, 2 Ladungsanzeigen, Treffer-Marker. Im Zeitrennen zusätzlich Timer (mm:ss.mmm), Checkpoint x/y und Differenz zur Bestzeit pro Checkpoint (grün/rot).
- Debug-Overlay (H): FPS, Frame-Zeit, Tick, Position, Geschwindigkeit (Vektor und Betrag), Zustand (Boden, Luft, Slide, Wall-Kick möglich), Ladungen, letzter Impuls, Draw-Calls. Im 3D-Raum ein Pfeil für den Geschwindigkeitsvektor.

---

## 6. Spielmodi des MVP

1. **Spielplatz:** vertikale Arena, ca. 60 × 60 m, Ebenen bis ca. 15 m Höhe, Wände zum Kicken, Plattformen, Lücken und 6 Impact-Dummies. Dummies respawnen 3 s nach einem Absturz. Zähler für Ring-Outs (Dummies aus der Arena gestoßen).
2. **Zeitrennen:** linearer Kurs mit 8 bis 12 Checkpoints, Ziel-Laufzeit für geübte Spieler 30 bis 45 s. Jede Technik ist mindestens einmal Pflicht: Sprung-Parcours, Slide unter einem Hindernis, Wall-Kick-Schacht, Rückstoß-Katapult auf eine hohe Plattform, eine Kombination am Ende. Bestzeit in `localStorage`, Medaillen (Bronze, Silber, Gold) als Levelwerte, Ghost der Bestzeit (Positionen mit 30 Hz aufgezeichnet, interpoliert und halbtransparent dargestellt), Sofort-Neustart.

---

## 7. Werkzeuge, damit du ohne Spielgefühl gute Levels baust

- **Levels als Daten** in `src/levels/`: Boxen mit min/max und Material, Spawn, Checkpoints, Dummies, `killY`, Medaillenzeiten. Kein Level-Editor im MVP.
- **`npm run metrics`** simuliert mit der aktuellen Config und gibt eine Tabelle aus: Sprunghöhe, Sprungweite bei 8 m/s, Zeit bis Höchsttempo, Bremszeit und Bremsweg, Höhe mit Sprung plus Schuss nach unten, Höhengewinn je weiterer Ladung, Höhe und Weite eines Wall-Kicks, Slide-Strecke. Nutze diese Werte beim Leveldesign, damit Abschnitte bewusst bestimmte Techniken verlangen.
- **Level-Validierung als Test:** Spawn, Checkpoints und Dummies stecken nicht in Geometrie, alle Boxen sind gültig, Höhen- und Weitenabstände zwischen Kursabschnitten sind im Rahmen der Metrics plausibel.
- **Level-Screenshots:** Ein Playwright-Skript rendert jedes Level von oben (orthografisch) und von der Seite nach `artifacts/`. Sieh sie dir an, bevor du ein Level als fertig meldest.
- **Testmodus:** Mit `?test=1` braucht das Spiel keinen Pointer Lock und lässt sich über einen Hook (`window.__kickflip`, nur in Dev- und Test-Builds) mit InputCmds steuern und auslesen. So kann Playwright echte Abläufe im Browser fahren und Zustände prüfen.
- **Headless-WebGL:** Falls der Canvas in Playwright schwarz bleibt, Chromium mit SwiftShader starten (z. B. `--use-angle=swiftshader`, `--enable-unsafe-swiftshader`).

---

## 8. Meilensteine

**M0: Grundgerüst**
- Projekt laut Abschnitt 3 und 4, `CLAUDE.md`, `docs/`, README mit Start in 3 Befehlen.
- Testraum (Boden und einige Boxen), Kamera, Pointer Lock samt Pause.
- Abnahme: `check`, `build` und `test:e2e` grün. Der E2E-Test lädt die Seite, prüft Canvas und Konsole (keine Fehler) und speichert einen Screenshot.

**M1: Bewegungskern**
- Game-Loop mit Interpolation, InputCmd, Kollision, Bodenbewegung, Sprung, Gravitation, Air-Strafing, Coyote Time, Jump-Buffer, Auto-Hop, Tempolimit.
- Debug-Overlay, Tuning-Panel, `npm run metrics`, `npm run bench`, Testmodus.
- Pflicht-Tests (mindestens):
  - Ohne Eingabe bleibt der Spieler stehen. Aus Höchsttempo steht er mit den Startwerten nach unter 0,5 s.
  - Sprunghöhe = v²/(2g) ± 2 %.
  - Kein Tunneling bei 60 m/s frontal gegen eine 0,2 m dicke Wand.
  - Ein schräger Aufprall auf eine Wand behält den Tangentialanteil.
  - Ein geskripteter Strafe-Ablauf in der Luft hebt das Horizontaltempo über `groundMaxSpeed`.
  - Ein Sprung im ersten Tick nach der Landung verliert kein Tempo durch Reibung.
  - Determinismus: 20 s geskriptete Eingaben, zweimal simuliert, ergeben denselben Zustands-Hash.
- Abnahme: alle Tests grün, Metrics-Tabelle im Bericht.

**M2: Slide und Wall-Kick**
- Laut 5.5 und 5.6, inklusive Aufsteh-Prüfung unter Decken.
- Tests für jede Regel: Mindesttempo, Höchstdauer, Cooldown, Sprung aus dem Slide, Wall-Kick nur in der Luft, Erhalt des Schwungs entlang der Wand, kein Doppel-Kick an derselben Wand, Ladungsbonus.

**M3: Impulswaffe**
- Laut 5.7: Hitscan in der Sim (gegen Level- und Entity-Boxen), Feuerrate, Ladungen, Rückstoß, Impact auf Dummies (Testraum mit 3 Dummies), Waffenmodell, Tracer, Marker, Ladungsanzeige.
- Tests: Sprung plus Schuss senkrecht nach unten erreicht die berechnete Höhe. Ohne Ladung kein Rückstoß. Landung füllt auf. Wall-Kick gibt +1 (höchstens 2). Impact entspricht exakt der Config. Die Feuerrate wird eingehalten. Determinismus inklusive Schüssen. Eine vertauschte Entity-Reihenfolge ändert das Ergebnis nicht.
- Danach stellst du mir die Playtest-Fragen aus Abschnitt 9.

**M4: Spielplatz-Arena**
- Levelformat, Arena und Dummies laut Abschnitt 6, `killY`, Ring-Out-Zähler, Level-Validierung, Level-Screenshots.

**M5: Zeitrennen**
- Kurs laut Abschnitt 6 mit Checkpoints, Timer, Zwischenzeiten, Bestzeit, Ghost, Medaillen und Sofort-Neustart.
- Replays: Jeder Lauf ist als JSON exportierbar (InputCmds plus Config-Snapshot und Level-Version). Test: Die Re-Simulation eines aufgezeichneten Laufs ergibt exakt dieselbe Zeit. Sobald ich eigene Läufe exportiere, nimmst du sie als Regressionstests auf.
- Danach erneut die Playtest-Fragen.

**M6: Spielgefühl, Audio, Menüs**
- WebAudio-Sounds: Schuss, Rückstoß, Landung, Wall-Kick, Treffer, Checkpoint, neue Bestzeit.
- Effekte: Speed-Lines ab 15 m/s, optionales Tempo-FOV.
- Hauptmenü (Spielplatz, Zeitrennen, Einstellungen) und Einstellungen (Empfindlichkeit, FOV, Lautstärke, Tastenbelegung, Auto-Hop), gespeichert in `localStorage`.
- Abnahme: Budgets aus Abschnitt 4 per Bench und Draw-Call-Messung (Playwright über den Test-Hook) belegt. Die FPS auf echter Hardware messe ich selbst.

**M7: Duell gegen Bot** (optional, aber empfohlen vor M8)
- 60-Sekunden-Duell in einer kleinen Duell-Arena: 1 Punkt pro Abschuss oder Ring-Out, Respawn nach 1 s.
- Der Bot erzeugt nur InputCmds und nutzt dieselbe Sim wie ich, ohne Sonderrechte. Bewegung über Wegpunkte, Schüsse mit Reaktionszeit und Zielabweichung aus einem geseedeten PRNG, 3 Schwierigkeitsstufen.
- Ziel laut Konzept: ein Schlagabtausch dauert 5 bis 15 Sekunden. Simuliere headless mindestens 200 Bot-gegen-Bot-Duelle und berichte Mittelwert und Verteilung der Zeit bis zum Abschuss.
- Danach erneut die Playtest-Fragen.

**M8: Online-1v1** (nur nach meinem ausdrücklichen OK)
- Node und `ws`, autoritativer Server mit derselben Sim bei 60 Ticks pro Sekunde. Client-Prediction mit Reconciliation für den eigenen Spieler, Gegner interpoliert (Snapshots mit 30 Hz, ca. 100 ms Puffer), Lag-Kompensation für Hitscan (der Server spult Gegnerpositionen höchstens 200 ms zurück), private Räume per 6-stelligem Code, keine Accounts.
- Der Server vertraut nie Client-Positionen, nur InputCmds, und prüft sie (Wertebereiche, Rate-Limit von 60 pro Sekunde im Mittel, Tick-Reihenfolge).
- Bekanntes Kernproblem: Der Getroffene erfährt seinen Impact erst mit Latenz. Korrekturen werden geglättet statt teleportiert. Zeig mir in einem Test mit künstlicher Latenz (80 ms ± 20 ms Jitter), wie groß die Korrekturen sind.
- Integrationstest mit zwei simulierten Clients (gern die Bots aus M7).
- Deployment nur dokumentieren (z. B. Docker auf einem kleinen VPS), nicht selbst ausführen.

---

## 9. Playtest-Fragen an mich (nach M3, M5 und M7)

1. Macht der Rückstoß nach zehn Minuten noch Spaß?
2. Können Einsteiger sich bewegen, ohne sofort die Kontrolle zu verlieren?
3. Ist ein guter Spieler klar besser, ohne dass die Physik unberechenbar wirkt?
4. Entstehen spektakuläre Momente von selbst, die man clippen würde?

Leite aus meinen Antworten konkrete Tuning-Vorschläge ab ("alt → neu", erwarteter Effekt laut Metrics).

---

## 10. Nicht im Scope (nur auf meine ausdrückliche Anweisung)

Accounts, Matchmaking und Ranked, 2v2, weitere Waffen, Mobile-Steuerung, Kosmetik, Monetarisierung, Level-Editor, Rampen und Surf-Geometrie, externe Assets.

---

## 11. Recht und Fairness

- Keinen Code aus Quake, Source oder anderen Spielen kopieren (Lizenzen wie die GPL). Implementiere die bekannten Bewegungsprinzipien selbst.
- Keine Namen, Grafiken, Sounds oder markanten Stilmerkmale anderer Spiele (z. B. Krunker, Valorant) übernehmen.

---

## Start

Führe jetzt den ersten Schritt aus Abschnitt 0 aus (Repository, `docs/SPEC.md`, `CLAUDE.md`) und lege mir danach den Plan für M0 vor.
