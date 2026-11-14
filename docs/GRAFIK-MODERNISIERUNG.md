# Grafik-Modernisierung: Analyse und Plan

Stand 2026-11-13, Branch `graphics-modernization`. `main` ist unverändert.
Status: **Analyse, Plan und Testszene fertig. Erste Umgebungsstufe im Spiel hinter `?gfx=next`
(siehe Abschnitt 6).**

Testszene: `?lookdev=1` (lokal `http://localhost:5173/?lookdev=1`). Optionen:
`&preset=low|medium|high|ultra`, `&shot=overview|weapon|robot|fp`, `&tone=aces|agx|neutral`,
`&hud=0`. Tasten 1-4 wechseln die Kamera, mit der Maus drehen (außer in der Ego-Ansicht).
Messwerkzeug: `npx tsx tools/lookdevperf.ts` (GPU-Zeit pro Frame, Draw Calls, Screenshots nach
`artifacts/lookdev/`).

Grundsatz für alles Folgende: **Die Grafik ist reine Darstellung.** `src/sim`, `src/bot`,
`config.ts`, Hitboxen, Netzcode, Server und Karten-Boxen bleiben unangetastet. Jede Stufe muss
`npm run perf` mit denselben 11 Fingerabdrücken bestehen. Der Server lädt nie Grafik-Assets.

---

## 1. Was der Renderer heute kann (Analyse)

| Bereich           | Heute                                                                                                                                                                                                                                                                                                                                                                 | Dateien                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Renderer          | Ein `WebGLRenderer` (WebGL 2), manuelles Löschen, Welt-Pass plus Overlays (Waffe, Speed-Lines). MSAA vom Browser (`antialias: true`), keine Post-Processing-Kette (in M23 wegen 40-50 FPS auf Ultra entfernt). Optionale dynamische Auflösung 75-100 %.                                                                                                               | `render/scene.ts`, `game/app.ts` (Render-Loop Z. 620-730)                                           |
| Farbe             | Ein Farbpfad: Level-Shader gibt lineares Licht aus, dann `colorspace_fragment`. Neutral Tone Mapping, davor das Color Grading pro Arena-Stimmung, eingebaut in die Tone-Mapping-Funktion (kein extra Pass). Gilt automatisch für jedes Material, auch künftige PBR-Materialien.                                                                                       | `render/grading.ts`, `render/scene.ts`                                                              |
| Level-Oberflächen | Eigener `ShaderMaterial` für alle Level-Boxen in einem Mesh (bzw. ein Mesh pro Chunk): Vertexfarbe pro Box mal prozedurale Detailtextur (Textur-Array mit 10 Schichten: R Albedo-Modulation, G Rauheit, B Kavität, plus Normal-Array), 4 m pro Kachel, Sonnenglanz, Fresnel, Kantenrundung, Distanznebel. Texturen werden in Workern gemalt und in IndexedDB gecacht. | `levelMaterial.ts`, `levelMesh.ts`, `textures.ts`, `surfacePrep.ts`, `surfaceWorker.ts`, `style.ts` |
| Licht             | **Komplett gebacken**: Lightmap pro Fläche (R Sonnensicht mit weichen Schatten, G Ambient Occlusion), auf der CPU mit den Strahlen der Sim berechnet, in Workern, gecacht. Laufzeit: ein Texturzugriff. Keine Echtzeit-Schatten; Figuren haben Blob-Schatten.                                                                                                         | `lightmap.ts`, `prebake.ts`, `bakeWorker.ts`, `bakeStore.ts`, `entities.ts`                         |
| Umgebungslicht    | Prozeduraler Himmel (Verlauf, Sonne, Bodenreflex) pro Arena, einmal mit PMREM vorgefiltert (64 px auf Low, sonst 128). Nur für Standard-Materialien (Roboter, Waffe).                                                                                                                                                                                                 | `environment.ts`                                                                                    |
| Große Karte       | Insel in Chunks: eigenes Mesh, Szenerie und Bake pro Chunk, Culling hinter der Kamera und im Dunst. 42 Draw Calls auf der Insel.                                                                                                                                                                                                                                      | `chunks.ts`, `horizon.ts`, `skyIsles.ts`, `scenery.ts`, `rocks.ts`                                  |
| Waffen            | Aus Code-Geometrie (Boxen, Zylinder, Extrusionen) zusammengesetzt, `MeshStandardMaterial`, Skins als Farbsätze. Eigene Szene und Kamera (60° FOV), nach der Welt gezeichnet. Rückstoß, Ladungskristalle, Messer-Finger, Ärmel.                                                                                                                                        | `gunModels.ts` (559 Zeilen), `weaponView.ts`, `viewArms.ts`, `knife*.ts`, `switchPose.ts`           |
| Roboter           | Aus Code-Blöcken pro Robotertyp (6 Skins), ein Mesh pro Figur; Animation per Shader: Teile drehen sich um ihre Gelenke über ein Pose-Uniform (`onBeforeCompile`). Zerfall in Trümmer beim Tod. Hitbox ist unabhängig (0,8 x 1,8 m Säule).                                                                                                                             | `figures.ts`, `figureAnimator.ts`, `robots.ts`, `entities.ts`, `figureDebris.ts`                    |
| Effekte           | Partikel als instanzierte Billboards (ein Draw Call), Funken, Einschlag-Decals (instanziert), Strahlen, Hülsen, Speed-Lines. Keine weichen Partikel (kein Tiefenpuffer verfügbar).                                                                                                                                                                                    | `particles.ts`, `effects.ts`, `hitBurst.ts`, `decals.ts`, `beams.ts`, `casings.ts`, `speedLines.ts` |
| Presets           | Low/Medium/High/Ultra steuern Pixelverhältnis, Lightmap-Texelgröße, Texturgröße, Anisotropie und `lite` (ohne Normal Maps und Glanz). `auto` rät nach GPU-Namen und stuft einmal ab.                                                                                                                                                                                  | `quality.ts`, `game/graphics.ts`                                                                    |

**Stärken, die bleiben sollen:** sehr wenige Draw Calls (25-53), gebackenes Licht (billig und
weich), ein einziger Farbpfad mit Grading ohne Extra-Pass, kein Download, schnelle Ladezeit.

**Was fehlt für einen "professionellen" Look:**

1. Keine echten Modelle: Waffen und Roboter wirken wie Baukasten, weil sie aus Grundkörpern bestehen.
2. Keine echten PBR-Materialien: Level-Oberflächen sind Farbe mal prozedurales Rauschen, ohne Metall-Anteil und ohne handgemachte Details.
3. Dynamische Objekte werfen keine echten Schatten auf die Welt (nur Blob-Schatten).
4. Keine Bloom- oder Glüh-Wirkung bei Mündungsfeuer, Kernen und Leuchtstreifen.
5. Effekte (Mündungsfeuer, Funken) sind einfach; Tracer sind 1-px-Linien.

**Was three.js 0.186 ohne neue Pakete mitbringt** (in der Testszene geprüft): `GLTFLoader`,
`HDRLoader`, `KTX2Loader` (komprimierte Texturen, braucht die Basis-Transcoder-Dateien aus
`three/examples/jsm/libs/basis`), `MeshoptDecoder`, `AnimationMixer` mit Überblendung,
`SkinnedMesh`, Schattenkarten (PCF), `PMREMGenerator.fromEquirectangular`, `EffectComposer`
mit `RenderPass`, `UnrealBloomPass`, `OutputPass`, MSAA in Render-Targets
(`samples: 4`), WebGL-Timer-Queries zum Messen der GPU-Zeit.

---

## 2. Messungen

Gerät: NVIDIA GeForce RTX 3060 (D3D11 über ANGLE), Chrome headless, 1920 x 1080, Pixelverhältnis 1.
"GPU" ist die echte GPU-Zeit pro Frame (WebGL-Timer-Query), Median/99. Perzentil.

**Spiel heute, vor jeder Änderung (`npm run gpuperf`, Preset High):**

| Szenario            | erster Frame | erneut  | JS-Heap | Frame med/p99    | Draw Calls |
| ------------------- | ------------ | ------- | ------- | ---------------- | ---------- |
| Freighter TDM       | 2326 ms      | 404 ms  | 210 MB  | 5,0/5,3 ms (Cap) | 39         |
| Skyline Hotel Brawl | 1556 ms      | 428 ms  | 107 MB  | 5,0/5,4 ms (Cap) | 53         |
| Insel               | 2673 ms      | 1014 ms | 189 MB  | 5,0/5,3 ms (Cap) | 42         |
| Insel Brawl 30 Bots | 2691 ms      | 868 ms  | 223 MB  | 5,0/5,3 ms (Cap) | 25         |

Headless Chrome begrenzt auf 200 FPS (5,0 ms): "am Cap" heißt "schneller als messbar".
Deshalb misst `tools/lookdevperf.ts` zusätzlich die echte GPU-Zeit, auch fürs Spiel:

| Spiel (High, Full HD) | GPU med/p99               |
| --------------------- | ------------------------- |
| Freighter TDM         | 0,38/0,42 ms              |
| Skyline Hotel Brawl   | 0,39-0,63 ms (zwei Läufe) |
| Insel Brawl 30 Bots   | 0,57-0,64 ms (zwei Läufe) |

**Testszene (`?lookdev=1`), gleiche Messung:**

| Preset                               | Ansicht   | GPU med/p99  | Draw Calls | Dreiecke |
| ------------------------------------ | --------- | ------------ | ---------- | -------- |
| Low (keine Schatten)                 | Übersicht | 0,40/0,44 ms | 50         | 53k      |
| Low                                  | Ego-Waffe | 0,54/0,59 ms | 54         | 60k      |
| Medium (Schatten 1024)               | Übersicht | 0,53/0,56 ms | 97         | 106k     |
| Medium                               | Ego-Waffe | 0,71/0,74 ms | 101        | 113k     |
| High (Schatten 2048)                 | Übersicht | 0,61/0,66 ms | 97         | 106k     |
| High                                 | Ego-Waffe | 0,81/0,85 ms | 101        | 113k     |
| Ultra (4096, Bloom, MSAA-HDR-Target) | Übersicht | 1,35/1,43 ms | 111        | 106k     |
| Ultra                                | Ego-Waffe | 1,73/1,79 ms | 115        | 113k     |

**Was daraus folgt:**

- Die Testszene auf High kostet auf dieser GPU so viel wie eine ganze Arena heute
  (0,6-0,8 ms). Das ist bei 16,7 ms Budget für 60 FPS viel Luft, **aber** auf integrierten
  GPUs (Intel Iris/UHD, AMD Vega) ist mit etwa dem 4- bis 8-fachen zu rechnen. Ein Laptop-Test
  bei dir ist vor jeder Entscheidung über Ultra nötig.
- **Draw Calls sind der eigentliche Engpass**: Die Szene hat ohne Schatten 50 Draw Calls, mit
  Schattenkarte fast doppelt so viele (jedes schattenwerfende Mesh wird zweimal gezeichnet).
  Die Kisten bestehen aus je 5 Meshes, der Roboter aus 14, die Pistole aus 5. Für das Spiel
  heißt das: Modelle beim Import zusammenführen (ein Mesh, ein Material pro Modell) und Props
  instanzieren, sonst sprengen 10-44 Roboter das Budget von < 100 Draw Calls.
- Bloom mit HDR-Render-Target (Ultra) kostet hier +0,75-0,95 ms. Auf schwachen GPUs ist das
  der teuerste Einzelposten, deshalb nur auf Ultra.
- Der Ego-Waffen-Pass kostet +0,15-0,2 ms (eigene Szene, 4 Meshes, Mündungslicht).
- Ladezeit: die Assets der Testszene sind 7,8 MB (1k-Texturen als JPG). Unkomprimierte
  JPG-Texturen belegen in der GPU je ca. 5,6 MB (1024², mit Mipmaps). Für das Spiel deshalb
  KTX2/Basis (Faktor 4-6 weniger Grafikspeicher) und pro Modell ein Texturatlas.

---

## 3. Plan in Stufen

Jede Stufe ist ein eigener Meilenstein mit Plan, deinem OK, Umsetzung, Messung und Bericht.
Bis du eine Stufe freigibst, läuft die neue Grafik nur hinter einem Schalter (`?gfx=next`,
später Einstellung), die heutige bleibt Standard. Dadurch kann jede Stufe ohne Risiko für
Online-Spiele, Modi und Spielgefühl ausprobiert werden.

Kostenangaben: GPU-Zeit auf der RTX 3060 in Full HD (gemessen oder aus der Testszene
abgeleitet), in Klammern geschätzt für eine integrierte GPU. Draw Calls pro Frame.

### Stufe 0: Asset-Pipeline (Grundlage)

- **Was:** Ordner `public/assets/` mit Lizenzliste; Ladeschicht mit `GLTFLoader`,
  `KTX2Loader`, `MeshoptDecoder`, Cache und Fallback auf die heutige Code-Geometrie, falls ein
  Asset fehlt oder nicht lädt. Import-Skript (`tools/assets.ts`), das Modelle zusammenführt
  (ein Mesh/Material pro Modell), Texturen zu KTX2 komprimiert und Größen prüft. Ladebalken
  zeigt den Download. Laden parallel zum vorhandenen Licht-Bake.
- **Dateien:** neu `src/render/assets/*.ts`, `tools/assets.ts`, `public/assets/`; `main.ts`
  (Vorladen), `ui/boot.ts`.
- **Neue Abhängigkeit (Vorschlag):** `@gltf-transform/cli` als devDependency, weil es
  Modelle zuverlässig zusammenführt und zu KTX2/Meshopt komprimiert (sonst Handarbeit in Blender).
- **Risiko:** niedrig. Ladezeit steigt (geschätzt +1-3 MB pro Waffe, +1-2 MB pro Roboter);
  ein Asset-Fehler darf nie das Spiel blockieren (Fallback).
- **Kosten:** 0 ms, 0 Draw Calls zur Laufzeit.

### Stufe 1: Echte glTF-Waffen mit Animationen

- **Was:** Pistole, Sniper, SMG und Messer als glTF mit Animationen (Ziehen, Schuss, Nachladen
  bzw. Ladung, Inspizieren, Messer-Hieb). Die Animationen werden von den vorhandenen
  Ereignissen in `weaponView.ts` ausgelöst; Zeiten kommen weiter aus `config.ts`, nie aus der
  Animation. Mündung, Visier und Griffpunkte als benannte Knoten im Modell (ersetzen `muzzle`,
  `adsOffset`, `frontSightY`). Skins als Material-Varianten. Arme als glTF-Rig oder vorerst die
  heutigen Code-Arme.
- **Dateien:** `gunModels.ts` (wird Lader statt Baukasten), `weaponView.ts`, `viewArms.ts`,
  `knife*.ts`, `switchPose.ts`, `game/skins.ts` (nur Zuordnung).
- **Risiko:** mittel. Spielgefühl hängt an Größe, Position und Rückstoß des Modells im Bild;
  Zielhilfen (Visier beim Zielen) müssen exakt passen. Darum: gleiche Bildposition wie heute als
  Startwert, Messung der Visierlinie per Test, und du spielst vorher A/B mit `?gfx=next`.
  Quelle: es gibt kaum CC0-Waffen mit fertigen Ego-Animationen; realistisch ist ein Paket wie
  Quaternius "Ultimate Guns" (CC0, ohne Animationen, Animation dann per Code wie heute) oder
  ein gekauftes Paket mit klarer Lizenz (zu klären mit dir).
- **Kosten:** +0,1-0,2 ms (+0,5-1 ms), +2-4 Draw Calls (Waffe und Arme, nach Zusammenführen).

### Stufe 2: Animierte Kampfroboter

- **Was:** Roboter als `SkinnedMesh` mit Clips (Stehen, Gehen, Sprinten, Springen, Gleiten,
  Ducken, Schießen, Treffer, Tod), gesteuert vom vorhandenen `figureAnimator` (der weiter aus
  dem Sim-Zustand liest). Überblendung mit `AnimationMixer`. Die 6 Skins als Material- oder
  Teile-Varianten. Tod: Wechsel auf zerlegte Teile (wie heute `figureDebris`). Hitbox bleibt
  die Säule aus der Sim; Fairness-Check wie in M10 (nichts ragt sichtbar über die Hitbox hinaus).
- **Dateien:** `figures.ts`, `figureAnimator.ts`, `robots.ts`, `entities.ts`, `figureDebris.ts`,
  `ghostView.ts`, `deathCamera.ts`, Menü-Vorschau (`ui/`).
- **Risiko:** mittel bis hoch. Battle Royale hat bis 45 Figuren: Skinning kostet GPU, der
  `AnimationMixer` kostet CPU (geschätzt 0,01-0,03 ms pro Roboter, also bis ~1 ms bei 45).
  Gegenmittel: Animation nur für sichtbare und nahe Figuren voll, ferne mit 15-30 Hz,
  Detailstufen (LOD) mit weniger Knochen und Dreiecken, sehr ferne als heutiges Block-Modell.
  Lesbarkeit (Silhouette, Teamfarbe, Leuchtteile) muss mindestens so gut bleiben wie heute.
- **Kosten:** +1 Draw Call pro sichtbarem Roboter (wie heute) bei zusammengeführtem Modell;
  GPU +0,05 ms pro Roboter nah (+0,2 ms); CPU wie oben.

### Stufe 3: Licht, Schatten, Umgebung, Color Grading

- **Was:** Das gebackene Licht bleibt (billig, weich, sieht gut aus). Neu:
  1. **Echtzeit-Schatten nur für bewegliche Dinge** (Roboter, ggf. Waffe beim Laufen): eine
     Schattenkarte, die der Kamera folgt, mit nur den Figuren als Werfer; der Level-Shader
     liest sie zusätzlich zur Lightmap. Ersetzt die Blob-Schatten auf Medium und höher.
  2. **HDRI- oder Himmels-Umgebung** pro Stimmung: die heutige prozedurale PMREM bleibt als
     Basis, optional ein kleines HDRI (1k) pro Thema für Reflexionen auf Metall.
  3. **Grading** bleibt in der Tone-Mapping-Funktion; Test von ACES/AgX gegen Neutral per
     A/B (die Testszene kann `&tone=` umschalten).
- **Dateien:** `levelMaterial.ts` (Schattenkarte lesen), `scene.ts`, `environment.ts`,
  `grading.ts`, `entities.ts` (Blob-Schatten nur noch auf Low), `quality.ts`.
- **Risiko:** mittel. Der Level-Shader ist eigener Code: three's Schatten-Chunks müssen
  sauber eingebunden werden. Gefahr von Schatten-Akne und Flimmern bei schneller Bewegung.
- **Kosten:** Schattenpass nur mit Figuren: +1 Draw Call pro Roboter in Reichweite
  (Brawl ~10, Battle Royale nur die nächsten ~8), GPU +0,1-0,2 ms (+0,5-1 ms). Zum Vergleich:
  volle Szenenschatten haben in der Testszene die Draw Calls verdoppelt.

### Stufe 4: Karten-Assets und Oberflächen

- **Was:** Die prozeduralen Detail-Schichten werden durch echte PBR-Sätze ersetzt (Albedo,
  Normal, ARM = AO/Rauheit/Metall), CC0 von Poly Haven/ambientCG, als KTX2-Textur-Arrays pro
  Thema. Der Level-Shader nimmt Rauheit und Metall aus ARM statt aus dem Rauschen; Lightmap,
  Kantenrundung, Nebel und Box-UVs (`aFaceUv`) bleiben. Dazu glTF-Props (Kisten, Fässer,
  Rohre, Barrieren) als **reine Deko** außerhalb der Kollisionsboxen, instanziert. Die
  Karten-Boxen der Sim ändern sich nicht.
- **Dateien:** `levelMaterial.ts`, `textures.ts`/`surfacePrep.ts` (werden Lader), `style.ts`
  (Schicht-Zuordnung), `decor.ts`/`decorProps.ts` (Props), `chunks.ts` (Props pro Chunk),
  neu `public/assets/surfaces/`.
- **Risiko:** mittel. Lesbarkeit von Kanten und begehbaren Flächen darf nicht leiden;
  Grafikspeicher auf schwachen Geräten (10 Schichten x 3 Karten x 1k = ~50 MB unkomprimiert,
  ~10 MB als KTX2). Props dürfen nie Sichtlinien verdecken, die die Sim nicht kennt (Bots sehen
  nur Boxen): darum nur flach am Boden oder an Wänden.
- **Kosten:** +1 Texturzugriff pro Pixel (+0,05-0,1 ms, +0,3 ms), +1 Draw Call pro Prop-Art
  (Instanzierung), Ziel +5-10 Draw Calls.

### Stufe 5: Full-HD-Antialiasing

- **Was:** MSAA 4x (heute) bleibt die Grundlage: scharf, billig, ohne Nachzieheffekt. Auf
  Ultra rendert die Welt in ein HDR-Target mit MSAA 4x (nötig für Bloom). Kein TAA: es
  verschmiert bei den schnellen Drehungen dieses Spiels (Nachziehen, Ghosting). Optional SMAA
  als Ergänzung für Kanten in Texturen (Alpha-Kanten). Dynamische Auflösung bleibt.
- **Dateien:** `scene.ts`, `quality.ts`, neu `render/post.ts`.
- **Risiko:** niedrig.
- **Kosten:** MSAA-Target plus Auflösen ca. +0,2-0,3 ms (gemessen als Teil des Ultra-Aufschlags),
  SMAA +0,2 ms (+1 ms), 0-2 zusätzliche Draw Calls (Vollbild-Pässe).

### Stufe 6: Partikel, Treffer- und Mündungseffekte

- **Was:** Mündungsfeuer als animierte Sprite-Sterne plus kurzes Licht (die Testszene zeigt
  es); für den Level-Shader als "Blitz-Uniform" statt echter Punktlichter, damit keine
  Shader neu kompilieren. Funken mit Bewegungsunschärfe, Einschlag-Decals mit PBR (Normal,
  Rauheit), Tracer als kameragerichtete Bänder statt 1-px-Linien (alte offene Stelle), weiche
  Partikel (Tiefen-Ausblendung) nur im Post-Pfad (Ultra), wo der Tiefenpuffer vorliegt.
  Bloom macht Kerne, Leuchtstreifen und Mündungsfeuer erst wirklich hell.
- **Dateien:** `effects.ts`, `particles.ts`, `hitBurst.ts`, `decals.ts`, `beams.ts`,
  `weaponView.ts`, `levelMaterial.ts` (Blitz-Uniform).
- **Risiko:** niedrig bis mittel. Effekte dürfen Gegner nicht verdecken (Lesbarkeit); alles
  bleibt in den vorhandenen Pools ohne Allokationen pro Frame.
- **Kosten:** +0,05-0,15 ms (+0,5 ms), +1-3 Draw Calls (eine Instanz-Gruppe pro Effektart).

### Stufe 7: Presets Low, Medium, High, Ultra

Vorschlag (die Testszene nutzt bereits diese Werte, `src/lookdev/presets.ts`):

|                                        | Low                  | Medium     | High       | Ultra                 |
| -------------------------------------- | -------------------- | ---------- | ---------- | --------------------- |
| Pixelverhältnis max.                   | 1                    | 1          | 1,25       | 2                     |
| Oberflächen                            | 512, ohne Normal/ARM | 1k KTX2    | 1k KTX2    | 2k KTX2               |
| Licht-Bake Texel                       | 0,4 m                | 0,25 m     | 0,2 m      | 0,15 m                |
| Figuren-Schatten                       | Blob                 | Karte 1024 | Karte 2048 | Karte 2048, weicher   |
| Roboter-LOD-Abstand                    | kurz                 | mittel     | weit       | weit                  |
| Ferne Roboter-Animation                | 15 Hz                | 30 Hz      | 60 Hz      | 60 Hz                 |
| AA                                     | MSAA 4x              | MSAA 4x    | MSAA 4x    | MSAA 4x im HDR-Target |
| Bloom, weiche Partikel                 | aus                  | aus        | aus        | an                    |
| Erwartete GPU-Zeit (RTX 3060, Full HD) | ~0,4 ms              | ~0,6 ms    | ~0,8 ms    | ~1,6 ms               |

`auto` bleibt: rät aus dem GPU-Namen und stuft nach langsamem Start einmal ab.

- **Dateien:** `quality.ts`, `game/graphics.ts`, Einstellungsmenü.
- **Risiko:** niedrig. **Kosten:** keine eigenen.

### Stufe 8: Stabile 60 FPS als Ziel

- **Budget pro Frame (16,7 ms):** Sim ≤ 1 ms (heute 0,02-0,7 ms), Render-CPU ≤ 4 ms,
  GPU ≤ 10 ms auf einer integrierten Referenz-GPU in Full HD mit Medium, < 100 Draw Calls in
  jeder Szene, keine Allokationen pro Frame, kein Shader-Kompilieren mitten im Spiel
  (Shader vorab beim Laden kompilieren, `renderer.compileAsync`).
- **Messen:** `gpuperf` bekommt die GPU-Timer-Spalte aus `tools/lookdevperf.ts`; jede Stufe
  berichtet vorher/nachher; `perf`-Fingerabdrücke müssen gleich bleiben; zusätzlich ein Test
  bei dir auf dem 144-Hz-Bildschirm und, wenn möglich, auf einem Laptop mit integrierter GPU.
- **Dateien:** `tools/gpuperf.ts`, `quality.ts` (`DynamicResolution`), `game/app.ts` (nur Messpunkte).
- **Risiko:** niedrig.

### Reihenfolge und Aufwand

Empfohlen: 0 → 1 → 2 → 3 → 6 → 4 → 5/7 → 8 (Messung läuft bei jeder Stufe mit).
Die größte sichtbare Wirkung pro Aufwand haben Waffen (immer im Bild) und Roboter (das, worauf
man schießt). Oberflächen kommen später, weil die Karten heute schon stimmig gebacken sind.

---

## 4. Testszene: was sie zeigt und was nicht

- **Zeigt:** echte glTF-Pistole mit PBR-Texturen (auf einer Kiste und als Ego-Waffe mit
  Schusszyklus: Schlitten, Rückstoß, Mündungsfeuer, Licht), animierten glTF-Roboter (wechselt
  alle 4 s zwischen Idle, Walking, Running, Punch, Jump, Wave mit Überblendung), PBR-Beton auf
  Boden und Wänden, HDRI-Himmel als Licht und Reflexion, Sonne mit Schattenkarte, Nebel, ACES
  Tone Mapping, auf Ultra Bloom und MSAA im HDR-Target.
- **Zeigt nicht:** den Spiel-Stil. Der Roboter ist ein freundlicher Comic-Roboter (CC0,
  Quaternius), kein Kampfroboter; er beweist Laden, Skinning und Animation. Für das Spiel
  braucht es passende Kampfroboter (eigene Auswahl oder Auftrag, mit dir zu klären). Die
  Wände sind bewusst schlichte Blöcke wie die Spielkarten, nur mit PBR-Material.
- Code: `src/lookdev/` (eigener Ordner, nichts vom Spiel-Renderer wird benutzt oder
  verändert), Einstieg per dynamischem Import in `src/main.ts`, nur bei `?lookdev=1`.
  Assets: `public/lookdev/` mit `LICENSES.md` (alles CC0).
- Hinweis zum Ausliefern: Vite kopiert `public/` in den Build, die 7,8 MB landen also beim
  nächsten Deploy mit auf dem Server, werden aber nur bei `?lookdev=1` geladen.

## 5. Offene Fragen an dich

1. Waffen: CC0-Modelle ohne fertige Animationen (Animation per Code wie heute) oder ein
   gekauftes Paket mit Ego-Animationen? Das entscheidet Aufwand und Look von Stufe 1.
2. Kampfroboter: welcher Stil (näher am heutigen Stein-und-Glüh-Look oder realistischer
   Mech)? Quelle CC0 (z. B. Quaternius-Mechs) oder Auftrag?
3. Darf Ultra Bloom bekommen, wenn es auf deinem Laptop zu langsam ist (dann nur Ultra)?

## 6. Stand nach deinem Feedback (2026-11-13, zweite Runde)

- **Umgebung im Spiel (`?gfx=next`, einmal aufrufen, dann gemerkt; `?gfx=classic` zurück):**
  7 der 10 Oberflächen kommen aus Poly-Haven-Fotos (Beton, Steinblöcke, Gras, Erde, Bretter,
  Ziegel, Putz). Sie füllen dieselben Textur-Arrays, die der Level-Shader schon liest:
  gleicher Shader, gleiches Licht-Bake, gleiche Draw Calls, gleiche Kartenfarben.
  Fliesenboden, Riffelblech und Wellblech bleiben gemalt, weil die Fotos dort das Raster und
  die Struktur verloren haben (Vergleichsbilder: `npx tsx tools/gfxcompare.ts`, nach
  `artifacts/gfx/`). Download zusätzlich 4,2 MB (WebP), Aufbereiten ~0,2 s beim Laden.
  GPU-Zeit (RTX 3060, Full HD, High): Freighter 0,38 -> 0,39 ms, Hotel und Insel innerhalb der
  Streuung zwischen Läufen (0,39-0,65 ms). Online-Duelle nutzen vorerst die gemalten Oberflächen.
- **Waffe:** Kenney "Blaster Kit" (CC0, stilisiert) statt der realistischen Pistole, ein Mesh,
  ein Material (1 Draw Call statt 5). Liegt schräg auf der Kiste, damit sie plastisch wirkt.
  Mündungsfeuer 0,05 -> 0,035 s, 0,12 -> 0,07 m, Licht 30 -> 8.
- **Roboter:** Quaternius "Animated Mech Pack" (CC0, FBX, mit `tools/fbx2glb.ts` zu GLB). Leela
  füllt die Hitbox-Säule 0,80 x 1,80 x 0,75 m (Höhe exakt, Breite um ~22 % gestaucht, nichts
  ragt hinaus). Der Comic-Roboter ließ sich nicht umformen (starre Teile mit versetzten
  Drehpunkten). Ein Mesh pro Mech: Testszene High 97 -> 56 Draw Calls.
- **Nächste Schritte zur Auswahl:** (a) echte Schatten der Figuren auf die Welt und eine
  Umgebungsbeleuchtung pro Stimmung (Stufe 3), (b) Deko-Props aus glTF (Kisten, Fässer) auf
  den Karten (Stufe 4, Teil 2), (c) die Mechs als Gegner im Spiel (Stufe 2).

## 7. Eigene Texturen pro Karte (2026-11-13, dritte Runde)

Vorher teilten alle Karten dieselben Oberflächen; Plaza, Twin Spires und Sky Crown bestehen zu
über 85 % aus Steinblöcken und Fliesen und sahen deshalb gleich aus. Jetzt hat jede Stimmung
eigene, saubere Sätze (`src/render/pbrSurfaceSets.ts`), nur für die Schichten, die ihre
Karten wirklich nutzen:

| Stimmung (Karten)                       | Boden                  | Wände / Blöcke            | Sonstiges                             |
| --------------------------------------- | ---------------------- | ------------------------- | ------------------------------------- |
| Mittag (Plaza, Playground, Kurse)       | große Sandsteinplatten | glatte Sandsteinblöcke    | Betonplatten, Gras                    |
| Sonnenuntergang (Twin Spires, Rooftops) | Terrakotta-Fliesen     | geschichteter Sandstein   | glatter Putz, Gras                    |
| Dämmerung (Sky Crown, Spire Run)        | große graue Platten    | geschnittene Steinwand    | Betonpaneele, Gras                    |
| Industrie (Foundry)                     | Riffelblech            | gebürsteter Beton         | gerippte Container                    |
| Abend (Freighter)                       | große Kaiplatten       | große Quader              | breit gerippte Container, Riffelblech |
| Wiese (Hollow Farm, Insel)              | Terrassenplatten       | Steinblöcke, Ziegel, Putz | Holz, Erde, Gras, Paneele             |
| Skyline Hotel                           | große Lobby-Fliesen    | glatter Putz              | Parkett                               |

Verworfen nach den Vergleichsbildern: feine waagerechte Verkleidung (flimmerte auf
Containern), glatter Beton als Boden (kein Raster mehr), weißer Rauputz und Eiche (fleckig,
ohne Brettfugen).

Kosten: keine zur Laufzeit (gleiche Arrays, gleicher Shader, gleiche Draw Calls; `perf`
unverändert). Download pro Karte 1,5-4 MB (alle zusammen 9,2 MB), erster Besuch gleich schnell,
wiederholter Besuch 50-300 ms langsamer (Dekodieren der WebP-Dateien). Messen:
`npm run gpuperf -- --next`, Bilder: `npx tsx tools/gfxcompare.ts` nach `artifacts/gfx/`.

## 8. Alles angeglichen (2026-11-13, vierte Runde)

- **Szenerie mit Textur:** Dächer, Stände, Platten, Säulen, Bäume, Hügel und die Felsen unter
  den Schwebeinseln waren reine Flachfarbe. Mit `gfx=next` (nicht auf Low) lesen sie jetzt
  dieselben Textur-Arrays wie die Wände der Karte, projiziert entlang ihrer Hauptachse (2
  Texturzugriffe pro Pixel, keine UVs nötig): Laub/Hügel Gras, Holz Bretter, Ziegeldächer
  Ziegelreihen, Säulen Beton, Holzpfosten und Stämme Erde (wirkt wie Rinde), Felsen Erde,
  helle Platten Putz; leuchtende Details bleiben unverändert (`sceneryLayer.ts`,
  `sceneryShader.ts`).
- **Holzpfosten:** Bretter auf hohen, schmalen Flächen laufen senkrecht statt quer.
- **RECOIL-Schriftzug (Insel):** gebürstetes Gold mit Himmelsreflexion, Sonnenglanz und
  warmem Kantenlicht (statt Kreideweiß). Erkannt im Renderer, die Kartendaten sind unverändert.
- **Kosten:** `perf` unverändert; GPU-Zeit (RTX 3060, Full HD, High) Freighter 0,38 -> 0,39 ms,
  Insel 0,65 -> 0,71 ms, Hotel 0,47 -> 0,70 ms (dort teils Messstreuung; klassisch schon
  0,39-0,63 ms gemessen), also bis etwa +0,2 ms. Draw Calls gleich.
- **Noch nicht angeglichen:** Kran und Schiff auf Freighter, Ferninseln am Horizont und das
  Wolkenmeer haben eigene Shader (gewollt stilisiert, weit weg).

## 9. Licht und Schatten, Teil 1 (2026-11-13)

- **Echte Schatten der Figuren** (`gfx=next`, Medium und höher): eine Schattenkarte aus
  Sonnenrichtung über 40 x 40 m um die Kamera (1024 px auf Medium, 2048 darüber), nur mit den
  Figuren. Jede Figur hat dafür einen unsichtbaren Zwilling mit gleicher Geometrie und Pose
  und einem unbeleuchteten Material, das nur Tiefe schreibt (die volle Figur dort zu zeichnen
  kostete im Hotel +0,47 ms). Level- und Szenerie-Shader vergleichen mit 4 Abtastpunkten
  (weiche Kanten). Der Ausschnitt springt in ganzen Texeln, damit Schatten beim Drehen
  nicht flimmern. Blob-Schatten bleiben nur unter dem eigenen Spieler (von innen gesehen,
  ohne sichtbaren Körper) und auf Low. Code: `figureShadows.ts`, `figureShadowGlsl.ts`.
- **Figuren im Gebäudeschatten** werden dunkler (Faktor 0,62, weich überblendet): ein
  Strahl pro Figur und Frame von der Brust zur Sonne über das Box-Raster der Sim (nur lesen).
- **Kosten** (RTX 3060, Full HD, High, GPU-Timer): Freighter 0,39 -> 0,45 ms, Hotel 0,69 ->
  0,70 ms, Insel mit 30 Bots 0,60 -> 0,74 ms. Draw Calls gleich (ein Schatten-Draw ersetzt
  den Blob jeder Figur in Reichweite). `perf` unverändert.
- **Offen:** Spieler-Schatten in der Ego-Sicht (es gibt keinen sichtbaren Körper), Schatten
  der Waffe, Umgebungslicht pro Stimmung und Bloom auf Ultra (Teil 2). `entities.ts` hat
  jetzt 353 Zeilen (Richtwert 300).

## 10. Licht und Schatten, Teil 2 (2026-11-13)

- **Bloom auf Ultra** (`gfx=next`, `post.ts`): Welt, Waffe und Speed-Lines zeichnen in ein
  HDR-Ziel mit MSAA 4x; Licht über der Schwelle 0,72 bekommt einen weichen Schein (halbe
  Auflösung, Stärke 0,35, Radius 0,35); danach dieselbe Tonwertkurve und dasselbe Grading pro
  Karte wie auf dem direkten Weg (three's OutputPass unterstützt die eigene Kurve), also
  keine Farbverschiebung. Die Werte sind bewusst dezent: Das Spiel ist für normale
  Helligkeiten gestaltet, Lampen und Leuchtteile liegen knapp unter 1; mit Schwelle 0 und
  Stärke 2 (Test) wirkt der Pass, sieht aber verwaschen aus.
- **Umgebungslicht:** kommt weiter aus dem Himmel jeder Stimmung, jetzt mit 256 statt 128 px
  (schärfere Spiegelung auf Metall von Waffen und Robotern), nur beim Laden teurer.
- **Kosten Ultra** (RTX 3060, Full HD, GPU-Timer, klassisch -> `gfx=next`): Freighter 0,39 ->
  1,19 ms, Hotel 0,47 -> 1,80 ms, Insel mit 30 Bots 0,78 -> 1,47 ms (enthält auch Schatten
  und Texturen). Bloom fügt etwa 11 Vollbild-Draws hinzu. Deshalb nur Ultra; auf
  integrierten GPUs ist mit dem 4- bis 8-fachen zu rechnen (Test beim Nutzer).
- Werkzeuge: `GFX_QUALITY=ultra` für `tools/gfxcompare.ts` und `tools/lookdevperf.ts`.

## 11. Performance und Feinschliff (2026-11-13)

Gemessen mit `npx tsx tools/spotperf.ts [--prod]` (feste Standpunkte, zwei volle Drehungen,
GPU- und CPU-Zeit pro Frame, Spitzen bei der ersten Drehung).

- **Battle-Royale-Start auf der Plattform (44 Figuren in Schattenreichweite):** Draw Calls
  117 -> 87 (High). Schattenwerfer stehen in einer eigenen kleinen Szene (der Pass durchläuft
  nicht mehr die ganze Insel) und höchstens die 16 nächsten Figuren werfen Live-Schatten;
  weiter entfernte behalten den Blob. Sonnenstrahlen pro Figur nur jeden 3. Frame (weich
  überblendet). CPU im Median 0,7 -> 0,5 ms.
- **Ruckler durch Speicher:** Die Foto-Oberflächen wurden über Kopien der 80-MB-Arrays
  geschrieben; die Originale räumte der Browser später mitten im Spiel auf (50-130-ms-
  Frames). Jetzt direkt in die Arrays, ohne Kopie.
- **Ultra:** Das HDR-Ziel mit MSAA blockierte den Hauptthread 10-25 ms pro Frame (auch mit
  2x). SMAA/FXAA nach der Ausgabe verursachten 30-50-ms-Frames beim Nachladen von
  Kartenteilen. Bloom liegt jetzt auf dem fertigen Bild: normales Zeichnen mit
  Browser-MSAA wie auf High, dann eine Kopie, der Schein auf Viertelauflösung, zurück.
  +0,5-0,8 ms GPU (RTX 3060). Shader der Nachbearbeitung und der Schattenwerfer werden beim
  Laden vorkompiliert.
- **Weiße Flächen:** Bloom nur noch für farbiges Licht (Helligkeit mal Sättigung): Weiß,
  Wolken, Putz und Teppich leuchten nicht; Gold, orange Lampen und Akzentstreifen schon.
  Dazu eine sanfte Schulter in der Tonwertkurve über 0,8 Luminanz (Weiß ca. 10-15 % weniger
  grell, Mitten und Schatten unverändert).
- **Waffen:** glattere Lacke und Metalle für schärfere Glanzlichter, Rauheit 0,55/0,4/0,26 ->
  0,4/0,3/0,2 (Form, Farben, Skins gleich).
- **Roboter:** gleiche Form und Hitbox-Füllung, Finish Rauheit 0,5 -> 0,36, Metall 0,15 -> 0,3.
- High mit `next` liegt im Produktions-Build gleichauf mit klassisch (Plattform: keine
  Spitzen; Stadt: wenige Spitzen um 20 ms wie klassisch).

## 12. Flackern beim Absprung, ein gemeinsamer Stand (2026-11-13)

- Tiefenpuffer umgekehrt (Reversed-Z, wo die GPU `EXT_clip_control` hat; `?depth=standard`
  schaltet zurück): gleichmäßige Genauigkeit bis 2400 m statt ~8 cm Auflösung auf 250 m.
- Feine Details (Fasen, Raster- und Kantenlinien, Normalen-Detail) blenden zwischen 70 und
  160 m aus, statt unter Pixelgröße zu flimmern.
- Die zwei Wasserfälle der Himmelsinsel (am Absprungrand) waren 10 cm dünne Boxen mit zwei
  fast deckungsgleichen leuchtenden Flächen; jetzt je eine Fläche (nur Szenerie).
- HUD-Marker (Zielpfeil, Gegner-Leisten, Schadenszahlen) prüfen "hinter der Kamera" im
  Kameraraum; mit Reversed-Z stimmte die alte Prüfung nicht mehr.
- Bots- und Waffen-Meilenstein (`bots-balance`) und Grafik sind in `main` zusammengeführt;
  `perf`-Fingerabdrücke gleich denen der Bot-Arbeit, check und e2e grün (Teile einzeln
  ausgeführt). Das genaue Flackern im echten Gleitflug war automatisch nicht nachstellbar:
  Test durch den Nutzer nach dem Deploy.

## 13. Glow-up: Insel, Himmel, Küste, neuer Look als Standard (2026-11-14)

- **Inselboden:** eigenes kleines Textur-Array nur für den natürlichen Boden der Insel
  (`groundSurfaces.ts`, 512 px, 5 Ebenen: Gras, Sand, Schnee, Fels, Feld; ~13 MB GPU mit
  Mipmaps, 0,8 MB Download, nur Battle-Royale-Karte, nicht auf Low). Neu geladen (CC0, mit
  Zustimmung): `coast_sand_01`, `snow_02`, `rocky_terrain_02`. Jede Fläche liest die Ebene
  zweimal (fein und größer/gedreht), so wiederholt sich das 2-m-Muster nicht; in der Ferne trägt
  die größere Lesung die Struktur. Breite Flecken in Helligkeit und Farbton (trockene,
  olivfarbene und kühlere, sattere Stellen), Gras weniger "Kunstrasen". Pflaster, Straßen,
  Plätze bleiben auf den gemeinsamen Ebenen. Rasenflächen auf Boxen bekommen dieselben Flecken.
- **Luftperspektive:** Ferne Flächen (Boxen und Szenerie) gehen lange vor dem Nebel leicht in
  die Himmelsfarbe über, oben etwas weniger; die Insel bekommt Tiefe.
- **Himmel:** heller Dunststreifen über dem Horizont (zur Sonne hin wärmer), weicher Schein um
  die Sonne, dünne hohe Schleierwolken, die langsam ziehen; alles im Himmels-Shader (kein
  zusätzlicher Draw Call, nur Himmelspixel, nicht auf Low).
- **Wolkenbänke:** weich schattiert (gemeinsame Ecken statt Facetten, feiner unterteilt), heller
  und wärmer statt grauer Klötze.
- **Licht:** festere Kontaktschatten an Wandfüßen und Ecken (Kurve der gebackenen Verdeckung
  1,8 -> 2,4), Sonne etwas wärmer, Himmelslicht etwas kühler; Szenerie bekommt mehr Licht von
  oben als von unten (Kronen und Dächer wirken runder).
- **Küste:** das Meer liest die Landmaske des Bodenrasters (gefiltert, leicht verwellt):
  türkises Flachwasser und Schaumlinien, die zum Strand laufen.
- **Standard:** `gfx=next` ist jetzt der Standard für alle; `?gfx=classic` schaltet zurück (wird
  gemerkt), `?gfx=next` wieder auf Standard. Testmodus (e2e) bleibt klassisch, solange die URL
  nichts anderes sagt.
- Nicht gemacht: Wind in den Bäumen und eigene Materialien für einfarbige Leisten und Schilder
  (zurückgestellt; Bäume bekamen nur den Licht-Verlauf).
- **Gemessen** (`tools/spotperf.ts --prod`, RTX 3060, Full HD, GPU-Median pro Bild, neuer Look
  vorher -> nachher): High Stadt 0,63 -> 0,67 ms, Stadt von oben 0,82 -> 0,84, Pyramide
  0,39 -> 0,50, Farm 0,52 -> 0,58, Hotel 0,96 -> 1,09, Himmelsinsel-Start 1,07 -> 0,69; Ultra
  höchstens +0,12 ms; Low gleich oder leichter (Stadt von oben 0,75 -> 0,49). p99 überall
  kleiner (High 1,25-2,76 -> 0,82-1,36 ms, außer Himmelsinsel-Start). Draw Calls wie vorher
  (Farm über 100 schon vorher, auch klassisch). `perf`-Fingerabdrücke gleich `main`.
