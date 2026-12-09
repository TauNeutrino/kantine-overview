# GLOSSARY.md

Begriffe des Kantine-Bookmarklets (Wrapper um die Bessa-Kantine). Erklärt, was ein Wort hier bedeutet, nicht wie es umgesetzt ist. Gilt für Code, Tests, Changelog und Besprechungen.

## Menü und Bestellung

**Menütext**:
Die Rohzeile der Kantine für ein Gericht eines Tages: deutscher Name, englische Übersetzung und Allergencodes in einem Text.
_Avoid_: Beschreibung, description, Menüpunkt-Rohdaten

**Gericht**:
Ein bestellbarer Eintrag eines Tages, bestehend aus Name, Preis und Menütext.

**Merker**:
Eine vom Nutzer gesetzte Markierung an einem Gericht, über die es bei Verfügbarkeit benachrichtigt wird.
_Avoid_: Flag, Favorit

## Sprachtrennung

**Split**:
Die Zerlegung eines Menütexts in seine deutsche und seine englische Seite.

**Segmentierer**:
Der Teil der Anwendung, der aus einem Menütext den Split liefert. Von außen wird nur er angesprochen, nie seine Einzelteile.

**Gang**:
Ein Teil eines Menütexts, der in der Ausgabe eine eigene Zeile bildet (Suppe, Hauptspeise, Nachspeise). Ein Gang hat eine deutsche und eine englische Fassung.
_Avoid_: Kurs, course, Segment (ein Segment ist ein Zwischenstand, kein Ergebnis)

**Allergencode**:
Die Kennbuchstaben in Klammern hinter einem Gerichteteil (z. B. `(LMCGA)`), die anzeigen, welche Allergene enthalten sind.

**Anker**:
Ein Allergencode im Menütext, an dem die Kante zwischen zwei Gängen erkennbar ist.
_Avoid_: allergen anchor (im Deutschen), Marker

**Blockformat**:
Das Menülayout seit April 2026: erst die deutschen Gänge mit ihren Ankern, danach die englischen Übersetzungen am Stück.
_Avoid_: neues Format, block layout

**Slash-Format**:
Das ältere Menülayout, bei dem jeder Gang unmittelbar hinter seinem deutschen Namen einen Schrägstrich und seine englische Übersetzung trägt (`Rindsuppe / beef soup`).
_Avoid_: klassisches Format, old format

**Übersetzungsblock**:
Der englische Teil eines Menütexts im Blockformat.
_Avoid_: English block, EN-Block

**Zusatz**:
Ein Bestandteil, der zu dem Gang davor gehört, aber im Menütext einen eigenen Anker trägt (z. B. `mit Spiralen (AC)`).
_Avoid_: Addendum, Anhang

**Lehnwort**:
Ein Wort, das in beiden Sprachen gleich lautet (z. B. „Donut“, „Sushi“) und deshalb beim Split keiner Seite zugeordnet werden kann.

**Vertrauensstufe**:
Die Einschätzung des Segmentierers, wie sicher sein Split richtig ist: `high`, `medium`, `low`, `fallback` oder `template`.
_Avoid_: Konfidenz, confidence-Label

**Template**:
Eine bekannte, immer gleich lautende Menüzeile mit einer fest hinterlegten Übersetzung; sie wird am Split vorbei direkt eingesetzt.
