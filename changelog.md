# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Ein Test-Manifest und ein Sandbox-Harness**: Welche Tests laufen, stand bisher in zwei handgepflegten Listen (`package.json` mit 8 Dateien, `scripts/build.js` mit 5), und CI führte nur den Build aus — die 8 `npm test`-Dateien liefen dort nie, rund 18 weitere Testdateien nirgends. Neu: `tests/manifest.js` ist die einzige Testliste (21 Tests, markiert ob sie `dist/` brauchen), gelesen von `npm test` (`scripts/run-tests.js`) und vom Build-Schritt „Running tests“ — CI sichert damit alle 21 ab. Die veralteten Skripte `test_security.js` und `repro_vulnerability.js` (luden das Modul-Layout vor dem Splitter-Umbau und brachen mit `splitLanguage is not defined` ab) wurden entfernt. `tests/harness.js` ersetzt das in 18 Testdateien kopierte Laden von `src/`-Modulen (Regex-Strippen + `vm`-Kontext) durch `loadModules()` / `lang.load()` mit Standard-Stubs; Assertions bleiben je Testdatei (Regel aus `tests/AGENTS.md`). `tests/_langLoader.js` wurde in den Harness überführt. Doku: `tests/AGENTS.md`, `docs/TESTING.md`.

### Changed

- **Menü-Session-Modul (`src/menu_session.js`)**: Neu bündelt ein Modul „State geändert ⇒ UI aktualisiert“: den Re-Render-/Notify-Pfad (`publish`), das Laden (`loadMenu`) und die Flag-/Tag-Operationen (`setFlag`, `addTag`, `removeTag`) sowie die Cache-Schreibhelfer. Die Render-/Toast-Abhängigkeiten werden beim Start injiziert (`index.js`), sodass das Modul nur `state.js` und `constants.js` importiert — kein Import-Zyklus. Damit ist der alte `actions.js` ⇄ `ui_helpers.js`-Zyklus aufgelöst; die ~17 Aufrufer, die „State → Cache → render → Badge → Glocke“ von Hand setzten, rufen jetzt eine Operation. Verhalten unverändert (gegen den echten Webpack-Bundle verifiziert).
- **Vertrauensstufe an einer Stelle (Kandidat 6)**: Der Graceful-Tier im Blockformat (Übersetzung nicht verteilbar) setzte `confidence 0.6` / `medium` fest. Die Werte liegen jetzt neben `scoreSplit` in `src/lang/internals.js`, sodass die Vertrauens-/Label-Politik an einem Ort ist. Regression-Gate unverändert.

- **Ein Segmentierer-Modul statt sieben kleiner Sprachdateien**: normalize, templates, segment, alignTrailing, boundary, dishes, score und der Einstieg sind jetzt `src/lang/segmenter.js`. Nach außen sind nur `splitLanguage()` und neu `charAffinities()` (Zeichen-Heatmap der Entwickleransicht) erreichbar; die UI importiert nicht mehr Modell und Seed direkt. `blockFormat.js` bleibt eigenes Modul und zieht vier Helfer aus dem Segmentierer als interne Anschlüsse; `langModel.js`, `langModelSeed.js`, `loanwords.js` sind unverändert, `types.js` entfällt (nur ein ungenutzter Export). Doppelte Helfer (`isValidAllergen`, `hasSeparatorSlash`) gibt es je einmal. Die sechs Helfer-Testdateien (90 Assertions, davon 62 über `splitLanguage` testbar) werden zu `tests/test_segmenter.js`; 3 Assertions waren doppelt, 25 prüften Zwischenstände ohne sichtbare Wirkung. Verhalten unverändert: das Regressions-Gate (707 Menütexte) weist 0 Unterschiede aus. `GLOSSARY.md` legt die Begriffe fest (Menütext, Gang, Anker, Blockformat, Slash-Format, Zusatz, Vertrauensstufe).


### Fixed

- **Splitter: Slope-Lauf „DE / EN / DE“ wurde als Blockformat vereinnahmt, Gänge gingen verloren**: Texte wie `Erbsencremesuppe / Creamy pea soup / Spinatknödel mit Champignonsauce (AFO), Stracciatellajoghurt (F)/ Spinach dumplings with mushroom sauce(AFO)` landeten auf `medium` (0.60): „Creamy pea soup" stand in der deutschen Spalte, der Dessert-Gang begann mit einem führenden Komma, und der englischen Spalte fehlten zwei Gänge. Zwei Ursachen: (1) Der Slash-Format-Guard in `blockFormat.js` erkannte nur genau zwei Slash-Teile (`de`/`en`); bei drei Teilen (`de`/`en`/`de`) wurde der Text als Blockformat gelesen und der englische Rest konnte nicht auf zwei Gänge verteilt werden — solche Läufe gehen jetzt an die reguläre Pipeline. (2) Ein wiederholter Allergen-Anker zwischen einem mono-deutschen Gang und der folgenden englischen Übersetzung wurde nicht als Übersetzungszuordnung erkannt: die englische Seite wird jetzt dem vorherigen Gang zugeordnet, die deutsche Seite (mit eigenem Code, z. B. `(F)`) wird eigener Mono-Gang. Fixes #35. Regressionstests in `tests/test_issue35.js`; Snapshot-Diff über 707 Texte: 0 Änderungen.

- **Menü-Label stand hinter den Gerichten statt davor**: Das führende Menülabel („WEIHNACHSMENÜ:“) wurde als Note geparkt und hinten an die Beschreibung gehängt, sodass es unter den Gerichten stand. Das Label kommt jetzt als erste Zeile vor den Gängen. Damit die Bild-Vorschau weiterhin das Hauptgericht und nicht die Suppe trifft, überspringen `getCourseLines()` (neu, `src/image_search.js`) und die Index-Berechnung in `ui_helpers.js` die Label-Zeile; der neue Rückgabewert `splitLanguage().menuLabel` trägt das Label. Regressionstests in `tests/test_issue34.js`.

- **Splitter: Weihnachtsmenü mit verklebten DE/EN-Paaren fiel auf Rohausgabe zurück**: Texte wie `WEIHNACHSMENÜ: Cremige Zwiebelsuppe / Creamy onion soup(AGLM) Gefüllte Hühnerbrust … / Stuffed chicken breast with thyme sauce / vegetables(ACGLM) Spekulatiuscreme mit Orangenconfit / biscuit cream(ACGHO)` landeten auf `fallback` (Konfidenz 0.00): DE- und EN-Spalte waren identische Rohlisten. Ursachen und Fix: (1) `findDishBoundary()` schnitt auch Grenzen, deren rechte Seite englisch war („thyme sauce **/ vegetables**“) — jetzt beginnt eine Ganggrenze mit einem großgeschriebenen Wort; findet sich keine Grenze, bleibt der Slash Teil eines zweisprachigen Gerichts (interner EN-Slash). (2) Ein Slash, hinter dem ein großgeschriebenes deutsches Gericht beginnt, eröffnet einen neuen Gang: der verklebte Rest („Currywurst mit Pommes (Pork) Curry sausage with fries“) wird an der Sprachgrenze geteilt (`findTrailingBoundary()`, gespiegelte Logik zu `resolveInlineBoundary()`); rein englische Tails („Chef salad with chicken and egg“) gelten nicht als Gangöffner. (3) Ein führendes GROSSBUCHSTABEN-Menülabel („WEIHNACHSMENÜ:“) wird als Note geparkt statt als Kurs. (4) `scoreSplit()` markiert Kurse mit internem EN-Slash nicht mehr als `corrupted`. Fixes #34. Regressionstests in `tests/test_issue34.js`; Snapshot-Diff: 2 Fälle, beide Verbesserungen (W17 Gourmetteller: Hauptgericht wieder in der DE-Spalte, `medium`→`high`; W27 Basisch und Glutenarm: engl. „seeds(GLMHN)“ nicht mehr als DE-Pseudokurs).

- **Splitter: Allergencode und Übersetzung gingen beim Blockformat verloren** (gefunden von `tests/test_no_info_lost.js`): (1) Ein Zusatz mit eigenem Anker („Putengeschnetzeltes Züricher Art (LMGCO) mit Spiralen (AC)“) überschrieb beim Zusammenführen den Allergencode des Gerichts — `(LMGCO)` fehlte in der Ausgabe. Der vorherige Code bleibt jetzt im Text des Gerichts. (2) Zwei Gänge hinter einem Allergen-Anker, per Komma getrennt („Zucchini Zitronencremesuppe, Süsskartkoffel Brokkolicurry (AFN) mit Basmatireis, Brombeer Joghurt (F)“), fielen in die reguläre Pipeline, die drei englische Teile auf zwei deutsche Gänge verteilte; die Übersetzung „zucchini lemon soup“ fehlte. Neu in `blockFormat.js`: als letzte Variante wird jeder Komma-Teil eines Ganges zum eigenen Gang, aber nur über einem rein englischen Übersetzungsblock. Regressions-Gate (707 Texte): 9 Fälle geändert, alle Verbesserungen (zusätzliche Allergencodes bzw. korrekte Gangzuordnung, `medium` → `high`), kein Fall verschlechtert; Info-Verlust-Set von 3 auf 1 (verbleibend der Fehlalarm „Suppr“, eine vom Template korrigierte Quell-Typo, jetzt im Test ausgenommen). Regressionstests in `tests/test_block_format.js`.

- **Splitter: gemischte Segmente ohne Komma an der Sprachgrenze geteilt**: Hybrid-Freitagsmenüs fielen in zwei neue Fehlerklassen. (1) Leerzeichen-getrennte Segmente mit Allergencode und Inline-Übersetzung (`Gemüsecremesuppe (L) vegetable cream soup Spinatlasagne (AFO) …`) wurden als Ganzes der EN-Seite zugeschlagen und erzeugten in der DE-Spalte englische Texte — die Inline-Übersetzungs-Logik griff nur bei Komma-Phrasen. (2) Im klassischen Slash-Format mit anschließendem Block (`Lauchcremesuppe / leek cream soup Kartoffel -Gemüsegulasch (L) …`) wurde die rechte Slash-Hälfte, wenn sie selbst gemischt (eng + de) ist, nicht an der Sprachgrenze geteilt und der Text fiel in die reguläre Pipeline mit falscher Kurszuordnung. Neu: `resolveInlineBoundary()` (nutzt `resolveBoundary()` mit relaxed Kontext-Scoring, Guards gegen False Splits, z. B. Zutaten-Klammern), gemischte rechte Slash-Hälften, und eine Varianten-Arbitration, die strukturelle Verteilungen der EN-Phrasen bevorzugt. Fixes #31 und #32. Regressionstests in `tests/test_block_format.js`; Snapshot-Diff: 2 Fälle, beide Verbesserungen (kw44 Ginko medium→high, exakt dieser Bugtyp).

## [2.3.2] - 2026-11-27

### Fixed

- **Menü-Reihenfolge pro Tag (GH #30)**: Menüs innerhalb eines Tages wurden alphabetisch nach Name sortiert (`localeCompare`) — „Menü Grillhendl" landete dadurch hinter „Menü 1/2/…". Die Reihenfolge aus der Bessa-API (die gewünschte Speiseplan-Ordnung) wird jetzt unverändert übernommen (stabile Sortierung). Die Ausnahme für „heute" bleibt: bereits bestellte Items schwimmen weiter nach oben, danach gilt ebenfalls die API-Reihenfolge. regression test in `tests/test_dom.js`.

## [2.3.1] - 2026-11-24

### Fixed

- **Split-Fehler bei fehlender schließender Klammer (GH #29)**: In den Menü-Rohdaten fehlt gelegentlich die `)` nach einem Allergen-Code (z. B. `Cream of chicken soup(GLM  Salat mit …`). Die offene Klammer frass daraufhin alles bis zur nächsten Allergen-Klammer als eine Gruppe; der Gerichts-Trenner `/` („… Zwiebel / Salad …") wurde als Allergen-Slash interpretiert, Folgegerichte kollabierten in das erste Gericht und der DE/EN-Split lief auf `medium`-Confidence mit falscher Zuordnung (EN-Bullets enthielten deutschen Text). Neu in `normalize.js` (Schritt 2b `closeUnclosedAllergenParens`): Eine mitten im Text offene Klammer wird geschlossen, wenn ihr Inhalt mit einem Allergen-Code-förmigen Token beginnt (1–8 Großbuchstaben, dann Whitespace, dann Folgetext). Nicht-Allergen-Parens und das Trailing-Case (Schritt 3b) bleiben unverändert. Fall-Split geht von `medium` (0.78) auf `high` (0.99), Regression-Gate (707 Texte) unverändert, volle Testsuite grün.


## [2.3.0] - 2026-10-27

### Fixed

- **Stable-Release: Bestellungen nach Zeitumstellung wieder möglich** (DST-Bugfix aus v2.2.13, siehe unten). Das Order-`date` wird jetzt DST-sicher aus der lokalen Wanduhrzeit der Kantine abgeleitet; außerdem zeigt der Toast bei abgelehnten Bestellungen den vollen API-Fehler (Fix aus v2.2.11). Keine weiteren Änderungen gegenüber v2.2.13.

## [2.2.13] - 2026-10-27

### Fixed

- **Zeitumstellungs-Bug bei Bestellungen (DST)**: Das Order-Payload sendete ein fest genageltes UTC-Instant (`T09:00:00.000Z`) als Bestelldatum. Vor der Zeitumstellung entsprach das 11:00 Ortszeit (Anfang des Online-Bestellfensters der Kantine), nach der Umstellung auf CET nur mehr 10:00 — außerhalb des Fensters. Die Bessa-API lehnte jede Bestellung mit `400 {"non_field_errors":["Onlinebestellung sind nicht verfügbar, …"]}` ab. Das Datum wird jetzt aus der lokalen Wanduhrzeit (11:00 Europe/Vienna, `VENUE_TIME_ZONE`) per `Intl.DateTimeFormat` DST-sicher in UTC umgerechnet (`wallClockToUtcIso`) — zeitumstellungsfest, ohne externe Bibliothek. Dokumentiert in `docs/ARCHITECTURE.md` (Abschnitt „Bessa API: Bestell-Payload").

## [2.2.12] - 2026-10-22

### Fixed

- **Block-Splitter: gemischte Segmente an der Sprachgrenze geteilt**: In den Wochen 42–44 mischt Bessa beide Layouts. Zeilen wie `Gemüsebouillon mit Backerbsen (ACLM) vegetable soup / Rinderschmorbraten … (ACGLMO) Heidelbeerjoghurt (G) braised beef roast …` (Hybrid: eine Inline-Übersetzung, dann ein Slash, dann der nächste deutsche Gang) und `Saure Rahmsuppe (AGLM) sour cream soup, Frisches Grillhendl mit Semmel (A) Nußkrone (ACGH) roast chicken …` (Inline-Übersetzung am Segmentanfang bzw. in der Segmentmitte) fielen vorher auf Rohausgabe zurück bzw. landeten mit englischen Texten in der **deutschen** Spalte. Gemischte Segmente werden jetzt an ihrer Sprachgrenze geteilt: die englische Hälfte wird zur Inline-Übersetzung, der deutsche Rest zum Gang. Das klassische Slash-Format (`DE / EN`) läuft unverändert über die reguläre Pipeline.
- **Produktnamen bleiben deutsch**: `Balisto` sah englisch aus und wurde zum englischen Übersetzungsblock. Eine Inline-Übersetzung wird jetzt am wiederholten Allergen-Code erkannt (`DE1 (A) EN1 (A) DE2 …`); englisch aussehende Segmente ohne Code-Zuordnung bleiben deutsche Gänge.
- **Übersetzungsblock = letztes Segment**: Ein führender Slash im englischen Block (`/ indian; peas, …`) wird entfernt, ein slash-getrennter englischer Block wird Gang für Gang verteilt, und ein Produktname am Blockende (`Balisto` ↔ `balisto`) richtet die Aufteilung aus.
- **M6-Zeile mit neuer Schreibweise**: `Suppe, kleiner Beilagensalat + Dessert` (und die Variante mit `Desert`) wird als Template erkannt und bleibt ein Gang — die Zeile spiegelt den Quelltext.

### Added

- **Regressions-Gate für den Sprachsplitter** (`tests/test_lang_regression.js`): fährt **alle** bekannten Menübeschreibungen — 627 Fixture-Einträge plus 80 live erfasste Texte der Wochen 39, 43 und 44 — durch den Splitter und vergleicht Label, Konfidenz, Gangzahl und Textsignatur gegen `tests/lang_regression_snapshot.json`. Jede unbeabsichtigte Änderung lässt den Test fehlschlagen. Läuft in `npm test` **und** in der Build-Testliste (CI-Gate); Snapshot nach beabsichtigter Änderung neu erzeugen mit `UPDATE_LANG_SNAPSHOT=1 node tests/test_lang_regression.js`.

### Changed

- **Messbar**: KW44 (22 Texte, nächste Woche) Fallback 1 → 0, vier Zeilen von `medium` auf `high` mit sauberer deutscher Spalte; KW39 (28 Texte) und KW43 (30 Texte) unverändert ohne Regression; Altbestand (627 Einträge) 10 Einträge verbessert, keine Regression — bis auf eine Fixture-Zeile mit abgeschnittener Quelle, in der die englische Übersetzung um einen Gang verschoben ist (die deutsche Spalte ist dort jetzt korrekt aufgeteilt).

## [2.2.11] - 2026-10-22

### Fixed

- **Order-Fehler-Anzeige**: Bei abgelehnten Bestellungen (HTTP 400) wurde nur `data.detail` geprüft — feldspezifische DRF-Fehler (z. B. `{"date": ["…"]}`) kollabierten in den generischen Toast „Bestellung fehlgeschlagen". Der Toast zeigt jetzt Statuscode und alle Fehlerfelder, zusätzlich loggt die Console den kompletten Response-Body (`[Kantine] Order failed 400 …`). Diagnose-Hilfe für das aktuelle Problem „Bestellung nächste Woche → 400".

## [2.2.10] - 2026-09-21

### Changed

- **Dev-Mode-Heatmap bei Templates ausgeblendet**: Für Template-Zeilen (z. B. „Suppe, kleiner Salat + Dessert") wird die Zeichen-Klassifizierung (blau = EN … rot = DE) nicht mehr gerendert — die Zuordnung ist dort fest, eine Analyse wäre irreführend. Das Confidence-Badge (`template`) bleibt sichtbar.

## [2.2.9] - 2026-09-21

### Fixed

- **M6-Zeile als Template**: `Suppe, kleiner Salat + Dessert / soup small salad and dessert` (auch mit Komma-Trennung) lief bisher als `medium`-Split durch die Pipeline. Die Zeile ist jetzt ein Template und bleibt ein Gang — `label: template`, Konfidenz 1.0. Nebeneffekt laut FR-123: für diese generische Zeile erscheint kein Gerichts-Bild-Link mehr.

## [2.2.8] - 2026-09-21

### Fixed

- **Block-Splitter: Inline-Übersetzungen und Fehlklassifikationen**: Zeilen wie `DE1 (LMCOG) EN1 (LMCOG) DE2 … Donut (ACGH) EN2` (erster Gang inline übersetzt) fielen weiter auf Rohausgabe zurück. Segmente werden jetzt als `de`/`en`/`unknown` klassifiziert: ein englisches Segment startet den Übersetzungsblock nur, wenn kein deutsches Segment mehr folgt — sonst ist es die Inline-Übersetzung des vorigen Kurses. Zusätzlich: ambivalente Cues (`Sauce`, `Portion`) aus der Deutsch-Erkennung entfernt (englische Texte wurden sonst als Deutsch gelesen) und ein Varianten-Schiedsrichter für den Addendum-Merge — er greift nur, wenn die Gangzahl zum englischen Block passt, damit `mit Tomatensauce, Beeren Nusskuchen` keinen echten Gang mehr verschluckt.
- **Messbar (KW39, 28 Texte)**: Fallback 1 → 0, `low` 1 → 0, falsche Spalten 4 → 1 (Rest: im Quelltext verleimtes Deutsch/Englisch). **Altdaten (627 Fixture-Einträge)**: 0 Regressionen, 15 verbesserte Einträge (vorher 13), 611 unverändert; `eval-splitter` alle Schwellen erfüllt.

### Added

- **Release-Badge im Dev-Mode**: Die Versionsliste markiert Tags, die zusätzlich als GitHub Release existieren, mit einem neutralen `Release`-Badge (Tooltip: offizielles Release, kein reiner Dev-Tag). Dafür wird im Dev-Mode zusätzlich die Releases-Liste geladen (bewusst ohne ETag, da Release-Zugehörigkeit sich ohne Tag-Änderung ändern kann). Im Stable-Mode entfällt das Badge.

## [2.2.7] - 2026-09-21

### Fixed

- **Neues Bessa-Menüformat (Block-Layout seit 2026-04)**: Beschreibungen bestehen jetzt aus einem deutschen Block mit Allergenankern und einem englischen Übersetzungsblock ohne Slash („DE1 (A) DE2 (B) DE3 (C) EN1, EN2, EN3"). Der Splitter fiel dafür reihenweise auf Rohausgabe zurück oder verteilte Englisch in die deutsche Spalte. Neues Modul `src/lang/blockFormat.js` erkennt das Format (nur ohne Top-Level-Slash), filtert gespiegelte Allergen-Codes, merged Zusatz-Fragmente (`m. Schnittlauchdip`) und verteilt den englischen Block über Codes → Komma-Split → `small portion`-Cue; ist keine 1:1-Zuordnung möglich, bleibt die deutsche Spalte pro Gang korrekt und der englische Block als geordnete Zeile erhalten (Graceful Tier, `medium`).
- **Messbar (KW39, 28 Texte)**: Fallback 17 → 1, falsche Spalten 19 → 2. **Altdaten (627 Fixture-Einträge, beide Formate)**: 0 Regressionen, 13 verbesserte Einträge, 613 unverändert.
- **Kleinere Fixes**: `in`/`an` aus der deutschen Funktionswortliste entfernt (englische Alltagswörter führten zu Fehl-Repairs), `repairInterleavedEnglish` verlangt jetzt echtes Deutsch-Signal für den Rest-Text, abgeschnittene Quelltexte mit offener Klammer („… yoghurt (") werden bereinigt.

## [2.2.6] - 2026-09-08

### Fixed

- **Splitter schluckte Gerichte mit spanischen Lehnwörtern**: „Chili sin/con Carne" wertete das Trigramm-Modell als englisch, sodass der Gerichtenamen auf die EN-Seite wanderte und als DE-Zeile nur ein Beilagen-Fragment übrig blieb („mit Nachos"). `sin`/`con`/`carne` sind jetzt Loanwords (neutral) — die Grenze landet wieder nach der Suppe (Head-Noun-Bonus + Großschreibung). Betraf auch „Chili con Carne".
- **Splitter schluckte Komposita auf Lehnwort-Basis**: „Linsenlasagne"/„Spinatlasagne" werteten englisch → gleiche Fehlerklasse („mit Tomatensauce" als Zeile 2). `isLoanword` matcht jetzt zusätzlich Komposita, die auf ein volles Lehnwort enden (≥4 Zeichen).
- **Fehlende Lehnwörter ergänzt**: `Jambalaya`, `Arrabbiata` (Menü-Schreibweise mit Doppel-r; nur `arrabiata` war drin), `Olive`/`Oliven`/`Olives` (kommen in beiden Sprachen vor, werteten einseitig englisch).
- **Messbar**: Präpositions-Zeilen („mit …") als 2. Kurs über alle Live-Menüdaten: 8 → 1 (Rest: komma-verleimter Sonderfall, dessen Bild-Link bereits clientseitig unterdrückt ist).

## [2.2.5] - 2026-09-08

### Changed

- **Österreichisch-Deutsch-Synonyme Batch 2 (datengetrieben aus allen Menüdaten)**: `melanzani`→Aubergine, `kren`/`semmelkren`→Meerrettich, `schopfsteak`/`Schweinsschopf`→Schweinenackensteak, `faschiertes`→Hackfleisch, `Würstel`→Würstchen, `Käferbohnen`→Bohnen, `Geselchtes`→Speck, `Eierschöberl`→Eierknödel, `Rotkraut`→Rotkohl, `Jungzwiebel`→Frühlingszwiebeln, `Schnitzerl`→Schnitzel, `Sauerrahm`→Schmand, `Depreziner`→Debrecziner, `Vogerlsalat`→Feldsalat (Tippfehler im alten Key `vogelsalat` korrigiert). Empirisch belegt per Chefkoch-Probe: melanzani 0/39, kren 2/41, semmelkren 3/41, schopfsteak 0/19 on-topic-Bilder.
- **Suchseiten-Kanonisierung ersetzt jetzt auch direkte Tabellenwörter**: Die Original-Suche läuft weiterhin zuerst, die kanonisierte Form eskaliert nur bei Gate-Fehlschlag.
- **Side-Fragment-Filter**: Splitter-Zeilen ohne Hauptgericht („mit Oliven", „mit Nachos", „mit Tomatensauce" — der Splitter hatte das Gericht verschluckt) erzeugen keinen Bild-Link mehr (Client) bzw. liefern leer (Worker) statt beliebiger Treffer.

## [2.2.4] - 2026-09-07

### Changed

- **Bildersuche findet deutlich mehr Gerichte**: Query-Sanitizer entfernt jetzt alle Klammer-Anmerkungen (`(ACGLM)`, `(Koriander)`, `(vegan)`), Anführungszeichen und repariert abgerissene Bindestriche (`Linsen- Curry` → `Linsen-Curry`).
- **Progressive Query-Verkürzung pro Quelle**: Liefert die volle Query keine Treffer, versucht jede Rezeptseite automatisch kürzere Varianten (voll → erste zwei Wörter → erstes Wort) — z. B. findet „Penne mit Gemüsesugo" jetzt über „Penne" trotzdem passende Bilder.
- **Bindestrich-Tokenisierung im Scoring**: Zusammengesetzte Wörter (`Linsen-Curry`) werden an Bindestrichen getrennt bewertet.
- **Trefferqualität des Bild-Workers (manuelle Evaluation, 40 Live-Queries)**:
  - **Globaler Score-Merge statt Pool-Round-Robin**: Slide 1 ist jetzt immer der bestbewertete Treffer über alle Quellen — vorher zeigte chefkoch immer zuerst, auch wenn kochbar/eatsmarter bis zu 8 Punkte besser scoreten (55% der Queries zeigten nicht den besten Treffer). Beispiele: „Kaiserschmarren mit Apfelmus" zeigt jetzt das Apfelmus-Rezept (9.5) statt der glutenfreien Variante (1.5), „Schinkenrolle auf Blattsalaten" die Schinkenrolle statt Kabeljau.
  - **Suchseiten-Synonyme**: Die Rezeptseiten-Suche kanonisiert unbekannte Komposita (`frisches Grillhendl` → `frisches grillhaehnchen`) — chefkoch findet „grillhendl" nur in der standardsprachlichen Form (9 Junk- vs. 39 exakte Treffer). Direkte Tabellenwörter (semmel, erdäpfel) bleiben unverändert.
  - **Quality-Gate pro Candidate**: Ein Such-Pool wird nur akzeptiert, wenn der beste Score einen echten Kern-Token-Treffer enthält (≥1.25) — Junk-Pools eines Voll-Query-Treffers blockieren nicht mehr die Eskalation zu kürzeren/kanonisierten Candidates. Pools werden immer gegen die volle Gerichts-Query gescored, nicht gegen den verkürzten Candidate.
  - **Komposita-Bonus im Scoring**: `gemuesestrudel` (Query) matcht jetzt auch Slugs aus `gemuese` + `strudel` (Fugen-Buchstabe toleriert) — „Kartoffel-Gemüsestrudel mit Dip" zeigt das Strudel-Rezept statt Kartoffel-Rösti.
  - **„mit"-Gewichtung nach Wortart**: Integrale Bestandteile (Rahmsauce, Erbsenreis, Spinatspätzle, „mit Huhn") behalten volles Gewicht; echte Beilagen (Dip, Semmel, Salat) bleiben bei 0.25.
  - **Ernährungs-/Protein-Konflikte**: „Penne Bolognese" zeigt nicht mehr die vegane Variante (−2.5), „Soja-Tikka" matcht Tofu- statt Chicken-Rezepte (Protein-Konflikt −1.5; tofu≡soja, chicken≡hendl als Synonyme).
  - **1-Zeichen-Typo-Toleranz**: Menü-Schreibweise „geschmorrtes" matcht Rezept-Slug „geschmortes".
  - **Generische Menü-Zeilen ohne Gerichtsnamen** („Suppe, kleiner Salat + Dessert", „Kleine Hauptspeise von Menü 3") liefern jetzt leer → der Client zeigt seinen „Bei Google öffnen"-Fallback statt eines beliebigen Gerichts (Worker- und Client-seitiger Filter in `sanitizeDishQuery`).

### Fixed

- **Split-Feedback-Button inline**: Der Button nutzte `display: flex` (eigene Zeile) und rahmenloses Styling. Jetzt `inline-flex` direkt rechts neben dem Confidence-Badge, mit Rahmen im `.btn-flag`-Stil (22×22 px, Theme-Variablen).
- **DE/EN-Split bei geteiltem Kopfnomen**: Gerichte wie „Fusilli mit … / Fusilli with …" landeten mit dem Kopfnomen in der falschen Sprache (z.B. „Fusilli" in der englischen Suppe). Zwei Maßnahmen: 12 fehlende Pasta-Lehnwörter (`fusilli`, `farfalle`, `tortellini`, `tortelloni`, `macaroni`, `linguine`, `fettuccine`, `rigatoni`, `orecchiette`, `pappardelle`, `cannelloni`, `conchiglie`, `bucatini`) ergänzt + neuer Head-Noun-Bonus in der Boundary-Erkennung (EN₂-Eröffnungswort ≅ DE₂-Eröffnungswort), der auch unbekannte Wörter absichert.
- **Bootloader**: Domain-Prüfung (`web.bessa.app`) jetzt vor dem Version-Check im Bootloader, nicht erst nach dem Laden des Bundles. Vermeidet CORS/Netzwerkfehler auf fremden Domains.

### Added

- **Split-Feedback-Button**: Jedes Gericht mit Beschreibung hat jetzt einen kleinen Bug-Icon-Button, der ein vorausgefülltes GitHub-Issue (Rohtext + DE/EN-Split + Confidence + Version, Label `bug`) in einem neuen Tab öffnet — User klicken nur noch „Submit new issue". Hinweis: GitHub-Login erforderlich, anonyme Issues sind nicht möglich.
- **Bootloader-Update-Erinnerung**: Bei veraltetem Bookmarklet-Bootloader (älter als v2.0.5) wird ein animiertes ⚠️-Badge neben dem Versions-Tag angezeigt. Beim Hover erscheint ein Tooltip mit Erklärung und "Jetzt aktualisieren"-Button, der zur Installationsseite führt.
- **Dokumentation**: `AGENTS.md` und `README.md` um `stats/index.html` (Chart.js Usage Dashboard) ergänzt, damit zukünftige Agenten den Stats-Code direkt finden.

## [2.2.1] - 2026-09-02

### Changed

- **Bildvorschau ab mittlerer Konfidenz**: Der Gerichts-Link und die Bildvorschau erscheinen jetzt bereits bei Splitter-Konfidenz **'medium'** (bisher nur 'high') — deutlich mehr Speiseplan-Zeilen mit Bildvorschau. Unverändert: kein Link im Zweisprachig-Modus (ALL) und bei template/low/fallback.

## [2.2.0] - 2026-09-02

### Added

- **Bildvorschau für Gerichte (Hover-Popover)**: Bei sicher erkannten Hauptgerichten ist der Gerichtsname ein unterstrichener Link im Speiseplan. Hover ≥ 0,5 s öffnet eine schlanke Bild-Karte (~480 px) neben dem Link mit bis zu 5 Rezeptfotos als automatisch wechselndes Karussell; die Bildunterschrift zeigt pro Bild Rezeptname und Quelle. Die Karte verschwindet, sobald die Maus Link und Karte verlässt (X und ESC funktionieren weiterhin). Klick auf den Gerichtsnamen öffnet jederzeit die Google-Bildersuche im neuen Tab.
- **Rezeptfotos von Chefkoch, Kochbar & Eatsmarter**: Die Bildersuche läuft über den eigenen Cloudflare-Worker (serverseitig — ohne öffentliche Proxys und ohne API-Keys; der Worker ist per GitHub-Anbindung automatisch aktuell). Deutsche Rezeptseiten werden immer mit dem **deutschen** Gerichtsnamen gesucht; ein Relevanz-Score (Token-Überlappung zwischen Suchbegriff und Rezeptname) sortiert die besten Treffer zuerst, und alle Quellen kommen im Karussell verteilt zum Zug.
- **Weitere Quellen als Fallback**: Wikipedia-Artikelbild, Wikimedia-Commons-Suche und Openverse — direkt per CORS, ohne Proxy.
- **Selbstreinigender Bildcache**: Einträge laufen nach 7 Tagen ab, werden nie mehr ausgeliefert und automatisch aus dem localStorage entfernt (max. 50 Einträge, älteste werden beim Schreiben verdrängt).
- **Console-Diagnose**: Jeder Bildersuche-Schritt ist unter `[Kantine] Bildersuche:` nachvollziehbar (Quelle, Status, Dauer, Treffer).

### Removed

- **Suchmaschinen-Bilderscraping verworfen**: Google, Bing, DuckDuckGo und Yandex blocken serverseitiges Bilder-Scraping wirksam (JS-Shells, 403er, irrelevante Junk-Ergebnisse) — die öffentliche Proxy-Kette dafür wurde ersatzlos entfernt. Auch das Experiment mit dem eingebetteten Google-Programmable-Search-Widget ist raus.

## [2.1.2] - 2026-09-01

### Added

- **Bildvorschau für Hauptgerichte**: Bei sicher erkannten Menüs (Splitter-Konfidenz 'high') ist der Hauptgerichtstext (zweiter Gang; bei Ein-Gang-Menüs dieser Gang) jetzt ein Link innerhalb der Menübeschreibung. Verhalten: Hover ≥ 500 ms öffnet ein Popup mit bis zu 5 Gerichtsbildern als automatisch wechselndes Karussell, Klick/Enter öffnet immer die Google-Bildersuche in einem neuen Tab, kein Link bei Vorlagen-Karten, unsicherer Trennung oder im Zweisprachig-Modus (ALL), Bilder laden erst bei Popup-Öffnung (Cache 7 Tage), das Karussell wechselt alle 3 s, pausiert bei Hover/Fokus und ist bei `prefers-reduced-motion` deaktiviert.
- **Bildquellen ohne Credentials**: Die Bilder werden keyless beschafft, primär über eine Proxy-Kette der Google-Bildersuche und bei Ausfall über die Openverse-API. Keine API-Keys, keine laufenden Kosten. Ein dauerhaft sichtbarer „Bei Google öffnen"-Link im Popup federt den Fehler-/Leerzustand ab.

### Changed

- **Release-Flow vereinfacht**: `npm run release` bumpt nur noch die Patch-Version in `version.txt`, commitet und pusht nach `main` — Build, GitHub-Pages-Deploy und Git-Tag übernimmt vollständig die CI/CD (`.github/workflows/build-and-deploy.yml`). Das frühere lokale Tag/Push-Verhalten des Skripts ist entfernt; ein manuelles Taggen ist nicht mehr nötig (bzw. schädlich, da es den CI-Tag mit secrets-freien Artefakten überschreiben würde). Guard: nur von `main`, sauberer Working Tree, nächste Version darf noch nicht als Tag existieren.

## [2.1.1] - 2026-08-05

### Removed

- **Lang-Modell-Learning entfernt**: Die komplette Delta-Maschinerie (`learnFromCourse`, `loadDelta`, `saveDelta`, `mergeDelta`, `LS.LANG_MODEL_DELTA`) aus `langModel.js` gelöscht. Das Modell war nach der Erstellung faktisch unveränderlich — die Learning-Funktionen waren ungenutzter toter Code mit eigenem localStorage-Key. Tests (`test_langmodel_learning.js`) und Doku-Referenzen ebenfalls entfernt.

### Changed

- **Performance**: `splitLanguage()` erstellt das Lang-Modell nicht mehr pro Aufruf neu, sondern nutzt eine Singleton-Instanz auf Modulebene. Das eliminiert das wiederholte Kopieren der Trigramm-Tabellen bei jedem Menü-Item.
- **Performance**: `createDayCard` ruft `splitLanguage()` nur noch einmal pro Item auf und reicht das Ergebnis an `getLocalizedText()` durch (statt doppelt zu splitten).
- **Privatsphäre**: Der Installer-Text (`scripts/build.js`) macht korrekt klar, dass die pseudonymisierte Kennung ein stabiler kryptografischer Hash ist (kein "täglich wechselnder Hash") und es kein Opt-out innerhalb der Anwendung gibt — nur die Nicht-Verwendung beendet die Erfassung.

### Fixed

- **Stale Build-Artefakt**: Den versehentlich verschachtelten `dist/stats/stats/`-Copy entfernt (dort lag eine alte `index.html`-Version).

## [2.1.0] - 2026-07-31

### Hauptmerkmale

- **Sprachen-Splitter verbessert und Fehler behoben**: Der DE/EN-Splitter (`src/lang/splitter.js`) wurde umfassend überarbeitet. Neue Loanword-Erweiterungen (`schnitzel`, `schöberl`, `pizza`, `zucchini`, `strudel`, `backerbsen`, `bolognese` etc.) und die `mergeTrailingAnnotations()`-Heuristik verhindern das falsche Aufteilen von Zutaten-/Fleisch-Annotationen (z. B. `(ACGLMF)(Beef, Pork)`) als eigenständige Kurse. Besonders für Freitagsmenüs (Single-Course-Gerichte) relevant.
- **Trainingsbasis massiv verbessert**: Der Trigramm-Classifier (`langModel.js`) wurde von 500 auf 2500 Trigramme pro Sprache erweitert (`train-langmodel.js`) und das Corpus-Rebalancing (`totalDe == totalEn`) beseitigt die strukturelle EN-Bias bei unbekannten Trigrammen. Das Modell behandelt Loanword-Token jetzt explizit als neutral (kein DE-Bias durch Digraphen-Regel `sch`+`tz` bei `schnitzel`).
- **Build-Policy**: Keine lokalen Bundle-Builds mehr (`dist/` bleibt CI-exklusiv); nur Source-Änderungen committed.

### Fixed

- **DE/EN-Splitter**: Trailinge nicht-allergen-basierte Klammern-Annotationen (z. B. `(Beef, Pork)`) werden korrekt zum vorherigen Gang zusammengefasst. Korrekte 3-Kurs-Aufteilung bei Multi-Course-Menüs mit italienischen Loanwords (`Lasagne Bolognese`, `Spätzle`, `Strudel`).
- **Model-Smoothing**: Das Corpus-Imbalance (`totalDe` vs `totalEn`) wurde durch Rebalancing behoben — abwesende Trigramme erzeugen keinen systematischen EN-Vorteil mehr.
- **Funktionswort-Kollision**: `'an'` wurde aus `funcEn` entfernt (Kollision mit deutscher Präposition `an`).

### Added

- **Tests**: `tests/test_splitter.js` um Regressionstests für die Freitag-Multi-Course- und Single-Course-Fälle erweitert (`Faschierter Braten ... (ACGLMF)(Beef, Pork)`, `Zucchinisuppe / Zucchini soup Lasagne Bolognese ...`).
- **Dokumentation**: `docs/lang-splitter-comparison.md` — Vergleich Alte vs Neue Splitter-Logik (627 Einträge, identische Fallback-Zahl, keine Regression, Schema abgeleitet aus Freitagsdaten).

## [2.0.5] - 2026-07-21

### Changed

- **Stats-Dashboard**: Die Zeitverlaufs-Charts ("Featurenutzung über Zeit", "Unique Nutzer über Zeit", "Versionen über Zeit") in `stats/index.html` wurden von gestapelten Area/Line-Charts in gestapelte Bar Charts umgewandelt.

## [2.0.4] - 2026-07-21

### Fixed

- **DE/EN-Splitter**: Trailinge Zutaten-/Fleisch-Annotationen in Klammern nach einem Allergen (z. B. `(ACGLMF)(Beef, Pork)`) werden nicht mehr als eigene Kurse behandelt. Neue `mergeTrailingAnnotations()`-Heuristik in `src/lang/splitter.js` fasst solche Annotationen mit dem vorherigen Gang zusammen — besonders relevant für Freitags-Einzelgerichte.

### Added

- **Tests**: `tests/test_splitter.js` um Regressionstest für `Faschierter Braten mit Paprikagemüse und Bratkartoffeln / Mince meat roast with bell pepper vegetables and fried potatoes (ACGLMF)(Beef, Pork)` erweitert.

## [2.0.3] - 2026-07-20

### Added

- **Agent Knowledge Base**: Hierarchische `AGENTS.md` Dateien für Root, `src/`, `src/lang/` und `tests/` erstellt. Zentralisiert Architektur, Konventionen, Anti-Patterns und Test-Harness für zukünftige Agenten-Sessions.

## [2.0.1] - 2026-07-20

### Fixed

- **DE/EN-Splitter**: Englische Wörter mit Großbuchstaben (z. B. `Indian:`, `Mix`, `Sabji`, `Vegetables`) werden nicht mehr als Deutsch klassifiziert. Der Boundary-Detektor in `src/lang/dishes.js` verwendet jetzt kontinuierliche Sprachmodell-Scores und Großschreibung nur noch als Tiebreak.
- **Trailing-English-Block**: `src/lang/alignTrailing.js` erkennt jetzt `DE1 (A) DE2 (B) EN1 / EN2` und verteilt EN1/EN2 korrekt auf die vorherigen deutschen Gänge.

### Added

- **Dokumentation**: `docs/LANGUAGE_SPLITTING.md` beschreibt die logische Pipeline der automatischen Sprach-Split-Funktionen (Module, Verantwortlichkeiten, Grenzen).
- **Tests**: `tests/test_splitter.js` um zwei Regressionstests erweitert (Sabji-Beispiel und Trailing-English-Block).
- **Test-Harness**: `tests/test_no_info_lost.js` um fehlendes `alignTrailing.js` im Modul-Eval ergänzt.

## [2.0.0] - 2026-07-13

### Added

- **Auto-Update**: Bookmarklet ist jetzt ein Bootloader mit automatischen CDN-Updates.
  - `scripts/build.js` erzeugt neben den bisherigen Artefakten ein CDN-Bundle (`kantine-auto-update-bundle.js`) und ein Versions-Manifest (`version.json`).
  - Beim Start prüft der Bootloader `version.json` auf GitHub Pages, lädt das aktuelle Bundle von jsDelivr und cached es in `localStorage` (1h Gültigkeit).
  - Bei Netzwerkfehlern fällt er automatisch auf ein eingebettetes Fallback-Bundle zurück.
  - Splash-Screen (`#kantine-splash`) zeigt den Ladevorgang an ("Initialisiere...", "Update wird geladen...").
  - Console-Reporting: Loggt gebackene Version, Cache-Version, CDN-Version und Entscheidung (update/cache/baked-in).
  - Reinit bei wiederholtem Klick: Statt eines `alert()` wird die App sauber neu initialisiert, bei Bedarf mit Update.
- **Bookmarklet-Tests**: `auto-update-bootloader.test.js` mit strukturellen Bootloader-Tests und E2E-Verifikation.
- **Stats-Tracking**: `stats-tracker.test.js` und `stats-integration.test.js` für das Gist-basierte Nutzungs-Tracking.

### Changed

- **CI auf Node 24 migriert**: GitHub Actions auf `checkout@v7`, `setup-node@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`, `setup-java@v5`, `cache@v6`, `setup-android@v4` aktualisiert. `package.json` deklariert `"node": ">=24"`.
- CI erzeugt Git-Tags automatisch aus `version.txt` und pusht sie — `npm run release` ist obsolet.
- **DE/EN Splitter verbessert** – erkennt jetzt interleaved und trailing English Formate.
- Dev-Mode: Trigramm-Heatmap pro Zeichen für Low-Confidence-Splits (Farbintensität nach Affinitätsstärke).
- **Dokumentation**:
  - `docs/ARCHITECTURE.md`: Neuer Abschnitt "Deployment & Auto-Update" mit Komponententabelle, ASCII-Ablaufdiagramm und Einschränkungshinweis.
  - `README.md`: CI/CD-Sektion, Auto-Update-Beschreibung, dynamischer Version-Badge.
  - `docs/TESTING.md`: Um neue Testdateien ergänzt.

### Fixed

- **Build-Guard**: Version-Check aus `verifyAutoUpdateArtifacts()` entfernt (strukturelle Prüfung reicht vor dem Build), Versionsvergleich bleibt in `stepTests()` post-build.
- **Doppel-`v` in Logs**: Sowohl im Cache-Report als auch in Bootloader-Logs beseitigt.
- **Splash beim Reinit**: Splash wird jetzt auch dann entfernt, wenn kein Update verfügbar ist (kein Hängenbleiben).
- **PayPal SDK Duplicate Listener**: DOM-Ersetzung auf `#kantine-wrapper` beschränkt (statt `body.innerHTML`); PayPal-Render in `try/catch` gewrappt.
- **Lang-Splitter**: Nested-Paren-Allergen-Schlucken behoben; Slash-Separator-Recovery wenn orphaned `(` ihn verdeckt.

## [1.10.6] - 2026-07-13

### Fixed
- Category counters (`version`, `mobile`, `lang`, `logged_in`) now track per-session counts instead of overwriting on each `set()`. Enables proper version-adoption and device/language distribution charts.
- GitHub Pages dashboard: versions-over-time stacked area, unique-users-over-time line, and hourly-usage horizontal bar charts added.
- CI no longer pushes `dist/` commits to `main` — tags point to a detached dist commit, eliminating the need to rebase before each push.
- Android CI scoped to `android/` path changes only, skipping unnecessary builds on web-only pushes.

## [1.10.5] - 2026-07-08

### Added
- Dev-Mode now requires a password (SHA-256 gate) before it can be enabled.
- System notification (browser `Notification`) when next-week menus become orderable, mirroring the flagged-menu behaviour.

### Changed
- Low-stock indicator: menus with stock below 10 now show "Wenig verfügbar" in a green-yellow badge (normal mode); dev mode keeps showing the number.
- Translations with low confidence (`low`/`fallback`) now fall back to the raw source text instead of a guessed split.

### Fixed
- Build now fails loudly if `GIST_PAT`/`GIST_ID`/`GIST_SALT` are missing, preventing the Gist-sync `401` caused by un-injected placeholders.

## [1.9.4] - 2026-06-24

### Fixed
- `renderVisibleWeeks()` restores scroll position of the `.days-grid` container after DOM re-render. The page no longer jumps to top on refreshes (e.g. after ordering, cancellation, or flag changes).

## [1.9.3] - 2026-06-24

### Added
- On failed order (API or network error), available quantities of the menu are automatically reloaded and updated in the UI.

## [1.9.2] - 2026-06-24

### Changed
- GitHub API rate-limit protection for the version menu. `checkForUpdates()` now checks local cache (1h TTL) first, saving the API call during hourly polling. `fetchVersions()` sends stored ETag headers for conditional requests — GitHub responses with `304 Not Modified` do not count against the rate limit. DevMode switch also clears the ETag cache.

## [1.9.1] - 2026-06-24

### Fixed
- Language splitter no longer incorrectly interprets slashes inside parentheses as DE/EN separators. Menus with meat indications like `(Schwein/Rind)` or `(pork/beef)` are now correctly split bilingual (`high` confidence instead of `fallback`).

## [1.9.0] - 2026-06-23

### Added
- Hover tooltip on menu descriptions with doubtful split (medium/low confidence) shows the original text for verification.
- Language switch as a 3-state toggle (DE/EN/ALL) — one click, no dropdown.
- Version overview: "Install" and "→ Github" buttons are now visible for the currently installed version too.

### Changed
- Language splitter completely overhauled: hand-maintained word lists replaced by a self-learning trigram language model. Detects DE/EN boundaries based on slash structure and German capitalization — even for rare words the model does not know. Mono-desserts/brand words (Donut, Balisto, Vanillapudding) are recognized as their own course. Merged courses due to missing allergens are correctly separated. 2-course results are flagged as suspicious.
- DEV badge: confidence badge sits inline in the menu description, smaller and more discreet.

### Fixed
- Various bugfixes (v1.8.7–v1.8.9): host CSS overrides, blob URL redirect, menu name localization on language switch, live quantity update after ordering.

### Changed
- Build: platform-independent Node.js scripts (`npm run build`, `npm run release`) replace bash scripts.

## [1.8.11] - 2026-06-23

### Fixed
- Merged courses are now correctly separated. When a dish in the weekly menu had no allergen, two dishes were previously incorrectly merged (e.g. "Curryhuhn" and "Erdbeer-Rhabarber-Tiramisu"). The splitter now recognizes dish boundaries based on slash structure and German capitalization — even for rare words the language model does not know.
- A 2-course result is flagged as suspicious (normal are 3 courses or 1 on Friday) and downgraded in confidence.

### Added
- Individually written mono-desserts/brand words (e.g. Donut, Balisto, Vanillapudding) are recognized as their own third course, instead of sticking to the previous dish.
- For doubtful splits (confidence "medium" or lower), hovering over the menu description shows the original raw text as a tooltip for verification.

### Changed
- UI: The confidence badge (`kantine_dev_mode`) now floats bottom-right in the menu description instead of next to the availability badge.

## [1.8.10] - 2026-06-23

### Changed
- Language recognition (`splitLanguage`) completely rewritten. Hand-maintained word stem lists (DE_STEMS, EN_STEMS) were replaced by a self-learning trigram language model that automatically adapts to new menus and provides a confidence rating.
- Build scripts (`build-bookmarklet.sh` and `release.sh`) ported to platform-independent Node.js scripts (`scripts/build.js`, `scripts/release.js`). Build now runs via `npm run build`.

### Added
- DEV confidence badge in `kantine_dev_mode` — shows confidence score and sub-scores (Anchor/Purity/Course/Coverage) as tooltip.
- Comprehensive test suite for the new language model (9 module tests + 451-item "No Info Lost" check + hold-out evaluation harness).

### Fixed
- `test_logic.js` VM sandbox now loads ES6 modules in correct dependency order, so the splitter test no longer fails on undefined imports.
- Redirect test in `test_logic.js` now receives `document.querySelector`/`querySelectorAll` mock to avoid errors from top-level DOM accesses of imported modules.

## [1.8.9] - 2026-06-22

### Added
- After successful order of a watched menu, its "Notify" status (bell icon) is now automatically removed.
- After an order (or cancellation), the displayed remaining quantity of the menu is automatically updated via live API call.

### Fixed
- When switching languages, menu names on the cards were not immediately re-rendered. This was fixed by also localizing the menu title in real time.

## [1.8.8] - 2026-06-18

### Fixed
- Redirect check for blob URLs corrected. When the bookmarklet is executed on a `blob:` URL (e.g. on the installer page), the protocol is now correctly recognized and reliably redirects the user to `https://web.bessa.app/knapp-kantine`.

## [1.8.7] - 2026-06-18

### Fixed
- Background color and font specificity corrected. The host page's body background (class `.bg`) had previously overwritten our body background, causing the overview and semi-transparent title bar to turn gray. This is now fixed with more specific selectors (`body, body.bg`) and `!important`. The `Inter` font was also restored and `#kantine-wrapper` received an explicit background color.

## [1.8.6] - 2026-05-11

### Fixed
- PayPal button scaled via CSS (0.9) to prevent clipping at the bottom edge without changing the footer height.

## [1.8.5] - 2026-05-11

### Fixed
- Right footer padding increased to prevent donation buttons from being overlapped by the scrollbar.

## [1.8.4] - 2026-05-11

### Changed
- Layout: donation buttons (Ko-fi & PayPal) moved to the right side of the footer.
- UX: Ko-fi button further reduced (20px) for even more discreet integration.

## [1.8.3] - 2026-05-11

### Changed
- Donation buttons (Ko-fi & PayPal) reduced to 24px height.
- Footer layout optimized and padding reduced for more compact display.

## [1.8.2] - 2026-05-11

### Added
- Donation buttons (Ko-fi & PayPal) added to the footer.

### Changed
- Footer layout switched to Flexbox for better desktop and mobile display.

## [1.8.1] - 2026-05-11

### Fixed
- `htmlpreview.github.io` links were being blocked by firewalls. Installer pages are now loaded directly from GitHub raw content (`raw.githubusercontent.com`) via fetch and opened as a blob URL in the browser — no external proxy needed.
- The `🆕` update icon in the header now also links via blob fetch instead of `htmlpreview`.

### Added
- UX: In the version dialog, a two-button layout replaces the old single link:
  - **Install** — Loads `install.html` via blob from GitHub raw content and opens it rendered in a new tab.
  - **→ Github** — Opens the file directly in the GitHub file browser (new tab).

## [1.8.0] - 2026-05-10

### Fixed
- Critical error in order submission fixed.
  - The date format (`date`) in the `placeOrder` payload was changed from `T10:30:00Z` to `T09:00:00.000Z`. The canteen terminal strictly requires this format including milliseconds to display the order for lunch.
  - The `preorder` flag is now passed as `false` by default (instead of `true`), since pre-orders were otherwise filtered in the kitchen system even though the web backend accepted them.

### Changed
- Docs: OpenAPI specification (`bessa-openapi.yaml`) extended with new findings regarding the kitchen terminal.

## [1.7.3] - 2026-03-17

### Fixed
- Build error in DOM tests fixed (JSDOM domain check).

### Changed
- Metadata: version bumped to v1.7.3.

## [1.7.2] - 2026-03-12

### Security
- Logout logic completed (FR-006). When logging out, all app-related data (including order history, cache, and settings) is now deleted from `localStorage`.

### Changed
- Cleanup: obsolete `GUEST_TOKEN` residues in `events.js` and `ui_helpers.js` removed.
- Testing: security test suite extended with verification of logout data deletion.

## [1.7.1] - 2026-03-12

### Security
- XSS protection: `innerHTML` replaced by `textContent` in `renderTagsList` (Actions) and `showErrorModal` (UI-Helpers).
- XSS protection: dynamic card elements in `createDayCard` validated.
- Input validation: new keywords are now checked for length (2-20 characters) and allowed characters (alphanumeric + food special characters).
- `GUEST_TOKEN`: the hardcoded guest token was completely removed from the code. Non-logged-in users no longer have API access (security regulation).
- Auth guards: API functions (`loadMenuDataFromAPI`, `refreshFlaggedItems`) now explicitly check for existing authentication before fetching.
- Security test suite `tests/test_security.js` implemented.

## [1.6.25] - 2026-03-12

### Added
- Debounced resize listener. Height synchronization of menu cards is now also executed automatically and efficiently on viewport changes (e.g. window scaling or orientation change).
- `debounce` utility function added to `utils.js`.

## [1.6.24] - 2026-03-12

### Changed
- Performance: layout thrashing in `syncMenuItemHeights` fixed. Batch processing of DOM read and write operations improved rendering efficiency when switching weeks.

## [1.6.23] - 2026-03-12

### Added
- Glassmorphism: header background transparency reduced to 72% (was 90%) — the blur effect is now visible when scrolling.
- Dark mode contrast: `--bg-card` darkened (`#283548`), `--border-color` slightly lightened (`#526377`) — better separation between body and card.
- Accent color: in light mode changed from Slate-900 (almost black) to Blue-600 (`#2563eb`) — clearer visible accent.
- Typography: `.item-desc` `line-height` to 1.5 (body-consistent), `.day-date` smaller and more discreet (0.8rem, opacity 0.75), `.item-name` slightly reduced (0.95rem).
- Item separator: subtle dividing line between menu items in the day card.
- Badge consistency: all badges (`badge`, `tag-badge-small`) unified to `border-radius: 6px`.
- A11y — reduced motion: `@media (prefers-reduced-motion: reduce)` disables all decorative pulse/glow animations for motion-sensitive users.
- A11y — focus-visible: global `:focus-visible` outline ring (2px, accent-color) for keyboard navigation.
- Active states: `:active` feedback (`scale(0.97)`) for order, cancel, and flag buttons.
- Mobile breakpoint: extended from 600px to 768px (covers tablets); grid declaration explicitly set to avoid browser override bug.

## [1.6.22] - 2026-03-12

### Changed
- UX cleanup: text label at language switch removed. The button now only shows the `translate` icon, making the controls bar calmer.

## [1.6.21] - 2026-03-12

### Added
- Language switch redesign — the language selection (DE/EN/ALL) was moved from the header center to the right controls area. It is now available as an icon dropdown with current status display (e.g. "DE"). The 🇦🇹 flag is used for German.

## [1.6.20] - 2026-03-12

### Removed
- Weekly cost display removed — at user request, the display of weekly total costs in the header was removed to declutter the UI. FR-040 marked as obsolete.

## [1.6.19] - 2026-03-11

### Added
- Grid layout & glow overlap fix — card contents switched to a clean grid-gap model (`row-gap: 1.5rem`). This prevents technical overlaps of menu items and ensures glow effects (ordered, highlight) correctly wrap all contents. Manual spacing cleaned up.
- Glow styling adjusted — color highlights (ordered, highlight, flagged) were corrected so they no longer reach the card edge, but are displayed within the card body with appropriate side spacing.
- Fix card content overflow — in the 5-day view (landscape) on narrow screens, status badges and buttons now correctly wrap to a new line instead of protruding beyond the card edge. Card padding optimized for desktop views.
- Feature: when EN is selected, the entire user interface switches to English (buttons, tooltips, modals, status badges, weekdays, order history). DE and ALL retain German.
- Feature: the glow of the "Next Week" button is now only triggered when orderable menus without existing orders are available for Monday–Thursday. Friday is excluded from this check.
- `src/i18n.js` — central translation module for all static UI labels (DE/EN).

### Changed
- Maintainability: all remaining hardcoded German UI strings in `actions.js` translated via `t()` (progress texts, error labels, 'Logged in', 'Background synchronization').
- Maintainability: all `localStorage` keys centralized into a unified `LS` object in `constants.js`. All source files now use `LS.*` instead of raw strings.
- Robustness: `setLangMode()` and `setDisplayMode()` in `state.js` now validate input values — invalid values are discarded and logged.
- Documentation: JSDoc for `ui.js` and `injectUI()` added.
- Code quality check of all source files — JSDoc comments added, explanations for complex logic blocks added.

### Fixed
- Checked menus (`refreshFlaggedItems`) now only update the actually flagged items — no longer all menus of the affected day.
- When opening the highlights modal, existing tags are displayed immediately, even without prior new input.
- The number badges in the "Next Week" button were removed. The order overview (ordered / orderable / total + highlights) is now available as a tooltip.

## [1.6.14] - 2026-03-10

### Fixed
- The global "Updated at" time in the header is no longer reset on a manual check of flagged menus.

## [1.6.13] - 2026-03-10

### Added
- Manual refresh of flagged menus by clicking the alarm icon in the header ([FR-093](REQUIREMENTS.md#FR-093)).
- Visual feedback during the check via rotation of the icon.
- Notification: toast notification shows the number of checked menus.

## [1.6.12] - 2026-03-10

### Added
- Modularization of `kantine.js` into ES6 modules (`api.js`, `state.js`, `utils.js`, `ui.js`, etc.).
- Webpack integration into the build process to support the modular structure.
- Security: XSS protection through escaping of dynamic content in `innerHTML`.
- Performance optimizations:
  - Optimized tag badge generation and UI render loops (use of `reduce`).
  - Use of `insertAdjacentHTML` instead of `innerHTML` for more efficient rendering.
  - Batch fetching of `availableDates` to reduce API calls.
  - Performance fixes in `ui_helpers.js`.
- Testing: unit tests for GitHub API header generation added.
- Cleanup: removal of orphaned `console.log` statements.

### Fixed
- Correction of the tooltip at the alarm icon (polling time vs. global update time).

## [1.6.11] - 2026-03-09

### Changed
- Refactor: separation of timestamps for the main update (header) and the notification check (bell icon). Polling no longer incorrectly updates the "Updated at" time in the header.
- Metadata: version bumped to v1.6.11.

## [1.6.10] - 2026-03-09

### Added
- Robust course recognition in bilingual menus ([FR-121](REQUIREMENTS.md#FR-121)).
- Improved: heuristic split now more reliably recognizes the transition from English back to German (e.g. with "Achtung" notices).

### Fixed
- Prevents shifting of courses when English translations are missing.

## [1.6.9] - 2026-03-09

### Fixed
- Incorrect time display at the bell icon ("291h ago") fixed. The tooltip is now updated every minute and correctly reset after each menu check.

### Changed
- Timestamp management for the last update unified and persisted in `localStorage`.

## [1.6.8] - 2026-03-06

### Changed
- Performance: the JavaScript for the canteen bookmarklet is now minimized during the build process (via Terser), which noticeably reduces the length of the injected URL.

## [1.6.7] - 2026-03-06

### Changed
- Style: the new header logo (`favicon_base.png`) is now consistently generated and rendered at 40x40px.

## [1.6.6] - 2026-03-06

### Changed
- Style: shadow and protruding card effect for ordered menus on past days completely removed — they now remain visually flat and unobtrusive like non-ordered menus.

## [1.6.5] - 2026-03-06

### Added
- The `restaurant_menu` icon in the header was replaced by the new `favicon_base.png` logo, scaled to match the text size.

### Changed
- Style: purple border (ordered marking) on past days removed to focus attention on current and future orders.
- Style: the glow effect for menus ordered on the current day was intensified.

## [1.6.4] - 2026-03-05

### Added
- Language lexicon (DE/EN) massively expanded with Austrian terms (Nockerl, Fleckerl, Topfen, Mohn, Most etc.) and common typos from the Bessa system (trukey, coffe, oveb etc.).

### Changed
- Cleanup: language lexicon deduplicated and alphabetically sorted for better performance and maintainability.

### Fixed
- Separation of bilingual menus (`splitLanguage`) improved: now also catches slashes without spaces (e.g. `Suppe/Soup`).
- Incorrect badge display corrected (variable `count` vs `orderCount`).

## [1.6.3] - 2026-03-05

### Changed
- Slogan in the footer updated ("Jetzt Bessa Einfach! • Knapp-Kantine Wrapper • 2026 by Kaufis-Kitchen") and footer height optimized for more placement space.

## [1.6.2] - 2026-03-05

### Added
- Weekday headers (Monday, Tuesday etc.) now scroll as "sticky headers" and stick to the top of the screen.
  - The layout clips scrolling dishes neatly underneath.
  - Full viewport scrolling: the layout now uses the full height (`100dvh`), so scrollbars are cleanly positioned at the edge.

### Fixed
- Problems with Bessa's default `overflow` behavior fixed, which blocked `position: sticky` on iOS/WebKit browsers.

## [1.6.0] - 2026-03-04

### Added
- Language filter for bilingual menu descriptions. New DE/EN/ALL toggle in the header enables switching between German, English, and the full original text. Allergen codes are displayed in all modes. Setting is persistently saved.

## [1.5.1] - 2026-03-04

### Fixed
- Friday orders failed ("Online orders are not available"). Cause: the order payload used `preorder: false` and a wrong time (`T10:00:00.000Z` instead of `T10:30:00Z`). Both were corrected based on the original Bessa API.

## [1.5.0] - 2026-02-26

### Added
- **Order History**: clear history directly in the app — grouped by year/month, including sums, statuses (Open/Completed/Cancelled) and delta cache for lightning-fast loading.
- **Smart Cache & Performance**: massive reduction of API calls and loading times through intelligent local cache. The bookmarklet now starts practically delay-free.
- **GitHub Release Management**: in-app version menu with auto-update check (`🆕` icon). Switch between "Stable" and "Dev" versions as well as downgrade possibility directly via the GitHub API.
- **Smart Highlights & UX**: food favorites now glow in design purple and receive feature badges. The order badge for next week now intelligently filters personalized highlights.
- **Order Warning & Notifications**: the system alarm now correctly accounts for sessions, shows dynamic color changes (yellow/green/red) and reliably warns before the order deadline (10:00 AM). Legacy items from previous days are automatically cleaned up.
- **Own Favicon**: the bookmarklet and the installer now have their own icon (triangle with cutlery), which is adopted when dragged into the bookmark bar (dynamically generated as local PNG).
- **Local Cache Clear**: a "trash can" built into the version menu that exclusively cleans faulty canteen caches without accidentally destroying the active Bessa host session.
- **Session Persistence**: the login session now survives new tabs, windows, and version upgrades smoothly through the switch to `localStorage`.
- **Testing & Stability**: fully automated DOM and logic testing suites integrated into the release pipeline. Faulty UI buttons are a thing of the past.

## [1.4.0] - 2026-02-22

### Added
- Order history available at the press of a button. Clear display, grouped by months and calendar weeks, including cancellations.

## [1.3.2] - 2026-02-19

### Fixed
- Wrong number of highlight menus in the "Next Week" badge corrected (counted all menus instead of only highlights).

## [1.3.1] - 2026-02-16

### Changed
- Smart Cache — API refresh at startup is skipped when data for the current calendar week is present and cache is < 1h old.

## [1.3.0] - 2026-02-16

### Added
- GitHub Release Management
  - Version menu: click on version number shows all available versions.
  - Dev-Mode toggle: switch between releases (stable) and tags (dev).
  - Downgrade support: each version has its own installer link.
  - Update check now uses the GitHub API instead of `version.txt`.
  - GitHub PAT for higher API rate limit (5000/h).
  - SemVer check: update icon only on truly newer version.

## [1.2.9] - 2026-02-16

No changes.

## [1.2.8] - 2026-02-16

### Added
- Additional logging (fetch status, start log) for troubleshooting.

## [1.2.7] - 2026-02-16

### Added
- Verbose logging for update check built in.

## [1.2.6] - 2026-02-16

### Changed
- Version bump for testing live update detection.

## [1.2.5] - 2026-02-16

### Changed
- Update detection completely overhauled (hourly check, discreet 🆕 icon in header, no more banner).
- Cleanup: unused CSS code and network traffic reduced.

### Fixed
- Highlight logic stabilized (no false matches on empty tags).

## [1.2.4] - 2026-02-16

### Added
- Found highlights are now displayed directly in the menu as a badge.

## [1.2.3] - 2026-02-16

### Added
- Unit tests for update logic integrated into the build.

### Fixed
- Update icon is now clickable and leads directly to the installer.

## [1.2.2] - 2026-02-16

### Changed
- Installer changelog now collapsible for more overview.

## [1.2.1] - 2026-02-16

### Added
- Mock data (`mock-data.js`) for standalone tests built in.

### Changed
- Highlight glow with blue pulse animation (`blue-pulse`) revised.
- Tag badges designed consistently with the badge system.
- "Add" button (`#btn-add-tag`) styled as primary button.
- Modal body padding and input font corrected.
- README project structure with table for `dist/` artifacts added.

### Fixed
- Smart Highlights are now correctly applied to menu items (`checkHighlight` in `createDayCard`).

## [1.2.0] - 2026-02-16

### Added
- Build tests added.

### Changed
- Better UX in the installer (button at top, log at bottom, features updated).

### Fixed
- Encoding problems finally fixed (thanks to Python build logic).

## [1.1.2] - 2026-02-16

### Fixed
- Encoding problem with the bookmarklet fixed (URL Malformed Error).

## [1.1.1] - 2026-02-16

### Fixed
- Critical error that prevented the wrapper from loading fixed.

## [1.1.0] - 2026-02-16

### Added
- **Order Countdown**: shows a red countdown 1 hour before the order deadline.
- **Smart Highlights**: mark your favorite dishes (e.g. "Schnitzel", "Vegetarian") so they glow.
- **Changelog**: this overview of changes.

### Changed
- Live check of the version on update.

## [1.0.3] - 2026-02-13

### Fixed
- Update link now opens the installer directly as a web page (via htmlpreview).

## [1.0.2] - 2026-02-13

### Changed
- Version synchronized with GitHub.

## [1.0.1] - 2026-02-12

### Added
- Better design for "Next Week" (badges).

### Changed
- Core: basic functions (order, balance, token store).

---

> Die Android-App wurde in ein eigenes Repository ausgelagert: [github.com/TauNeutrino/kantine-app](https://github.com/TauNeutrino/kantine-app)

[Unreleased]: https://github.com/TauNeutrino/kantine-overview/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/TauNeutrino/kantine-overview/compare/v1.10.6...v2.0.0
[1.10.6]: https://github.com/TauNeutrino/kantine-overview/compare/v1.10.5...v1.10.6
[1.10.5]: https://github.com/user/repo/compare/v1.10.4...v1.10.5
[1.9.4]: https://github.com/user/repo/compare/v1.9.3...v1.9.4
[1.9.3]: https://github.com/user/repo/compare/v1.9.2...v1.9.3
[1.9.2]: https://github.com/user/repo/compare/v1.9.1...v1.9.2
[1.9.1]: https://github.com/user/repo/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/user/repo/compare/v1.8.11...v1.9.0
[1.8.11]: https://github.com/user/repo/compare/v1.8.10...v1.8.11
[1.8.10]: https://github.com/user/repo/compare/v1.8.9...v1.8.10
[1.8.9]: https://github.com/user/repo/compare/v1.8.8...v1.8.9
[1.8.8]: https://github.com/user/repo/compare/v1.8.7...v1.8.8
[1.8.7]: https://github.com/user/repo/compare/v1.8.6...v1.8.7
[1.8.6]: https://github.com/user/repo/compare/v1.8.5...v1.8.6
[1.8.5]: https://github.com/user/repo/compare/v1.8.4:...v1.8.5
[1.8.4]: https://github.com/user/repo/compare/v1.8.3...v1.8.4
[1.8.3]: https://github.com/user/repo/compare/v1.8.2...v1.8.3
[1.8.2]: https://github.com/user/repo/compare/v1.8.1...v1.8.2
[1.8.1]: https://github.com/user/repo/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/user/repo/compare/v1.7.3...v1.8.0
[1.7.3]: https://github.com/user/repo/compare/v1.7.2...v1.7.3
[1.7.2]: https://github.com/user/repo/compare/v1.7.1...v1.7.2
[1.7.1]: https://github.com/user/repo/compare/v1.6.25...v1.7.1
[1.6.25]: https://github.com/user/repo/compare/v1.6.24...v1.6.25
[1.6.24]: https://github.com/user/repo/compare/v1.6.23...v1.6.24
[1.6.23]: https://github.com/user/repo/compare/v1.6.22...v1.6.23
[1.6.22]: https://github.com/user/repo/compare/v1.6.21...v1.6.22
[1.6.21]: https://github.com/user/repo/compare/v1.6.20...v1.6.21
[1.6.20]: https://github.com/user/repo/compare/v1.6.19...v1.6.20
[1.6.19]: https://github.com/user/repo/compare/v1.6.14...v1.6.19
[1.6.14]: https://github.com/user/repo/compare/v1.6.13...v1.6.14
[1.6.13]: https://github.com/user/repo/compare/v1.6.12...v1.6.13
[1.6.12]: https://github.com/user/repo/compare/v1.6.11...v1.6.12
[1.6.11]: https://github.com/user/repo/compare/v1.6.10...v1.6.11
[1.6.10]: https://github.com/user/repo/compare/v1.6.9...v1.6.10
[1.6.9]: https://github.com/user/repo/compare/v1.6.8...v1.6.9
[1.6.8]: https://github.com/user/repo/compare/v1.6.7...v1.6.8
[1.6.7]: https://github.com/user/repo/compare/v1.6.6...v1.6.7
[1.6.6]: https://github.com/user/repo/compare/v1.6.5...v1.6.6
[1.6.5]: https://github.com/user/repo/compare/v1.6.4...v1.6.5
[1.6.4]: https://github.com/user/repo/compare/v1.6.3...v1.6.4
[1.6.3]: https://github.com/user/repo/compare/v1.6.2...v1.6.3
[1.6.2]: https://github.com/user/repo/compare/v1.6.0...v1.6.2
[1.6.0]: https://github.com/user/repo/compare/v1.5.1...v1.6.0
[1.5.1]: https://github accuser/repo/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/user/repo/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/user/repo/compare/v1.3.2...v1.4.0
[1.3.2]: https://github.com/user/repo/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/user/repo/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/user/repo/compare/v1.2.9...v1.3.0
[1.2.9]: https://github.com/user/repo/compare/v1.2.8...v1.2.9
[1.2.8]: https://github.com/user/repo/compare/v1.2.7...v1.2.8
[1.2.7]: https://github.com/user/repo/compare/v1.2.6...v1.2.7
[1.2.6]: https://github.com/user/repo/compare/v1.2.5...v1.2.6
[1.2.5]: https://github.com/user/repo/compare/v1.2.4...v1.2.5
[1.2.4]: https://github.com/user/repo/compare/v1.2.3...v1.2.4
[1.2.3]: https://github.com/user/repo/compare/v1.2.2...v1.2.3
[1.2.2]: https://github.com/user/repo/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/user/repo/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/user/repo/compare/v1.1.2...v1.2.0
[1.1.2]: https://github.com/user/repo/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/user/repo/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/user/repo/compare/v1.0.3...v1.1.0
[1.0.3]: https://github.com/user/repo/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/user/repo/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/user/repo/releases/tag/v1.0.1
