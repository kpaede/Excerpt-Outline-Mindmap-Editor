# Argumentationswerkstatt in EOME

Öffne eine beliebige Markdown-Datei. Im nativen Dreipunktmenü von Obsidian stehen
**Open as mindmap (EOME)** und **In Argumentationswerkstatt öffnen** nebeneinander.
Beide öffnen dieselbe Datei im aktuellen Tab. **Open in editor** führt zurück zur Quelle.
Die Befehle zum Anlegen einer leeren Werkstatt oder eines Beispiels sind optional.

Beim Öffnen bleibt die Datei unverändert. Listen werden als Karten mit der vorhandenen
Gliederung angezeigt. Grau gepunktete Linien zeigen eine Unterordnung ohne inhaltliche Beziehung.
Bei gemischtem Fließtext ohne eindeutige Outline bleibt der Inhalt in einer Karte zusammen.
Wenn eine vorhandene Notiz für die erste Bearbeitung Kennungen oder das EOME-Mehrzeilenformat
benötigt, zeigt die Werkstatt vor dem Speichern den vollständigen Markdown-Text
in der Seitenleiste. **Abbrechen**
lässt das Original bestehen. **Rückgängig** stellt es nach der ersten Änderung
in dieser Sitzung wieder her.

| Notiztyp | Frontmatter | Ansicht beim Öffnen |
| --- | --- | --- |
| Gewöhnliche Markdown-Notiz | Kein EOME-Eintrag oder `eome-view: markdown` | Obsidian |
| Klassische Outline | `eome-view: mindmap` oder vorhandenes `excerpt-outline-mindmap` | Klassische EOME-Mindmap |
| Argumentations-Outline | `eome-view: workshop` | Argumentationswerkstatt |

`eome-view: markdown` funktioniert auch für EOME-Notizen. Der manuelle Wechsel
über das Menü gilt für den aktuellen Tab. Die gewählte Ansicht ändert den
Dateiinhalt nicht. Das gemeinsame Mehrzeilenformat `eome-outline-format: 2`
kann in beiden Ansichten verwendet werden. In der klassischen Mindmap sind die
Kennungen und Beziehungszeilen Teil des bearbeitbaren Kartentextes.

## Schreibweise

Das [Beispiel zu Freiheit und Verantwortung](denklandschaft.md) enthält alle sechs Kartentypen.
Wie bei EOME v2 beginnen strukturelle Kinder mit einem Tab. Eigenschaften und
Markdown-Fortsetzungen beginnen mit zwei weiteren Leerzeichen auf derselben
Kartenebene. Eine leere Fortsetzungszeile trennt Eigenschaften vom weiteren
Markdown. In diesem Block sind auch Listen, Tabellen, Links und Einbettungen
möglich.

Jede Definition beginnt mit `[kennung]: Text`. Dieselbe Kennung steht in allen
Bezügen in eckigen Klammern. Ohne `kind` ist die Karte eine Aussage. Feldnamen und Familienkennungen sind englisch. Die optionalen Untertypen entsprechen dem deutschen Arbeitsvokabular. Freitext,
Titel und Bewertungen können in jeder Sprache stehen. Für neue Kennungen werden
Kleinbuchstaben, Zahlen und Bindestriche verwendet. Handgeschriebene Kennungen
sind groß- und kleinschreibungssensitiv.

```markdown
---
eome-view: workshop
eome-outline-format: 2
lang: de
---
- [sonntag]: Die Bibliothek soll sonntags öffnen.
  role: thesis
	- [bedarf]: Viele Berufstätige haben nur am Wochenende Zeit.
	  +> [sonntag]
		- [befragung]: Befragung der Bibliotheksmitglieder
		  kind: source
		  source-type: statistic
		  evidence: [bedarf]
	- [personal]: Sonntagsdienst belastet das Personal.
	  role: objection
	  -> [sonntag]
		- [freiwillig]: Der Dienst könnte freiwillig sein.
		  role: reply
		  -> [personal]
- [x] [geprueft]: Personalbedarf geprüft.
  kind: criterion
  assesses: [personal]
```

`[x]` oder `[ ]` vor der Kennung ist die optionale EOME-Checkbox. Die Werkstatt erhält vorhandene Aufgaben in der Datei. Für eigene Hinweise nutzt sie Kommentare. `+>` bedeutet Unterstützung, `->` Angriff und `_>`
Kritik am Schluss eines Arguments. Der Argdown-Export verwendet weiterhin
die eigene Argdown-Schreibweise für Aussagen und Argumente.

| Aufgabe | Schreibweise |
| --- | --- |
| Ein Argument mit einem Schluss rekonstruieren | `kind: argument` und `steps: [schluss]` |
| Gemeinsame Prämissen ausdrücken | `kind: inference` und `inference: [a] + [b] => [c]` |
| Eine Aussage erneut platzieren | `- [bedarf] ^bedarf-erneut` mit eigener Block-ID |
| Eine Notiz anfügen | `kind: note` und `annotation: [bedarf]` |
| Eine Karte kommentieren | `comment: Bitte die Stichprobe prüfen.` direkt unter ihrer Kennung |
| Einen Essayabsatz zuordnen | `kind: essay` und `essay-for: [bedarf]` |
| Eine Kategorie anlegen | `kind: category` und Unterkarten einrücken |
| Einen Entwurf ablegen | `draft: true` |

`acceptance`, `strength` und `reliability` erfassen Bewertungen zu Aussagen,
Schlüssen und Quellen. Eigene Erweiterungszeilen wie `extension Status: offen`
bleiben erhalten.

### Sprache und vorhandene Notizen

Mit `lang: en` im Frontmatter entstehen englische Kennungen wie `[reason]`
und englische Vorlagentexte. Kommentare schreibst du selbst. Auch `en-US` und `en-GB` werden
erkannt. `eome-language` hat Vorrang vor `lang` und `language`. Die Vorgabe ist
Deutsch. Bestehende Kennungen bleiben unverändert. Die Werkstattoberfläche
ist weiterhin deutsch.

Frühere Schreibweisen wie `Rolle: These`, `Quelle [id]:` und `<argument>:`
bleiben lesbar. Neue oder bearbeitete Karten werden einheitlich geschrieben.
**Prüfung → Schreibweise vereinheitlichen …** zeigt bei Bedarf die Vorschau
für die ganze Datei. Erst **Speichern** übernimmt sie. Bei einer fehlenden
Kennung im Ziel zeigt **Prüfung** die betroffene Karte und passende Ersatzziele.
Die Auswahl eines neuen Ziels speichert den Bezug und ist rückgängig zu machen.

Die Schreibweise bildet einen Ausschnitt der Argdown-Semantik ab. Die bisherige
Ein-Schritt-Ausgabe für Argdown 2.0.1 meldet ausgelassenes Werkstattmaterial.
Ein Gegencheck zeigte, dass 2.0.1 die explizite Unterstützung eines Arguments
für seine eigene Schlussaussage beim Modellaufbau weglassen kann. Der
Diskussionsentwurf und der 2.x-Parser verwenden außerdem unterschiedliche Ziele
für Schlusskritik. [Argdown RFC 0001](https://github.com/argdown/argdown/blob/rfc/0001-argdown-language-definition/rfcs/0001-argdown-language-definition.md)

## Gemeinsame Einstellungen

Die schwebende Leiste am rechten Rand der Karte enthält wie in EOME Undo, Redo,
Einpassen und die Zoomanzeige. Ein Klick auf die Prozentzahl öffnet den Regler.
Mit dem Mausrad oder Trackpad verschiebst du die Ansicht. Ziehen mit der mittleren Maustaste oder mit gedrückter Leertaste funktioniert auch über Karten. Mit **Strg/⌘ + Mausrad** oder der Zoomgeste am Trackpad zoomst du am Mauszeiger.
**Strg/⌘ + Plus** und **Strg/⌘ + Minus** zoomen um die Mitte. **Strg/⌘ + 0**
setzt den Zoom auf 100 %. Zoomen belegt keinen Schritt in der Bearbeitungshistorie.
Unter **Layout options** gilt der Linienstil für Verbindungen, Querverweise und
die Hilfslinien der Gliederung gemeinsam. In der Werkstatt wählst du unter
**Verbindungslinien** zwischen **Direkt**, **Kurve**, **90°** und **Gerundet**.
Je nach Stil kannst du Krümmung, Knickposition und Eckenradius einstellen.
Die Werkstatt verwendet die EOME-Menüs **General settings**, **Layout options** und
**Node options**. Beide Ansichten lesen dieselben Werte pro Datei, zum Beispiel
`excerpt-outline-mindmap: nodeWidth:260;rankDir:LR;edgeStyle:orthogonal`.
**Reset layout options** lässt Kartenbreite, Zoom und allgemeine Optionen bestehen.
Bei gewöhnlichen Notizen ergänzt die Werkstatt beim ersten Speichern dieser Optionen
`eome-view: markdown`, damit die Datei weiterhin im Markdown-Editor öffnet.
Der Text bleibt bei einer Einstellungsänderung unverändert.

Mit **Hierarchical** wechseln die Pfeiltasten nach oben und unten zur Elternkarte
und zur ersten Unterkarte, links und rechts zur vorherigen und nächsten Karte
derselben Ebene. **Spatial** folgt der sichtbaren Anordnung. **Classic single line**
beendet das Schreiben mit Enter. Vorhandener mehrzeiliger Text behält den
vollständigen Markdown-Editor. Die Optionen für Aufgaben gelten in der klassischen Mindmap.

**Strg/⌘ + ↓** legt eine Unterkarte an. **Strg/⌘ + ←** bzw. **→** fügt auf derselben Ebene
eine Karte davor oder dahinter ein. Unter **General settings → Neue Karten per Tastatur**
wählst du den Kartentyp und die Beziehung zur Elternkarte. Die Voreinstellung ist
**Aussage** mit **Stützung**. Hauptkarten haben keine Elternbeziehung. Mit **Ohne**
bleibt nur die gepunktete Gliederungslinie. Die Richtung folgt der Vorgabe der Familie.

## Auswählen und löschen

**Strg/⌘ + Klick** oder **Umschalt + Klick** nimmt einzelne Karten in die Auswahl auf
oder entfernt sie daraus. Ziehe ein Rechteck auf oder erweitere die Auswahl mit
**Umschalt + Pfeiltasten**. **Strg/⌘ + A** wählt alle sichtbaren Karten. Im Editor
gilt die Tastenkombination für den Text.

**Entf** oder **Rücktaste** entfernt die Auswahl. Nur bei zusätzlichen Unterkarten
oder Gruppenmitgliedern erscheint die Wahl, ob diese ebenfalls gelöscht werden. **Nur Komplex entfernen** behält alle Mitgliedskarten.
Beim Erhalten der Unterkarten rücken sie in der Outline hoch. Die Elternbeziehung jeder erhaltenen Unterkarte
wechselt zur nächsten verbleibenden Elternkarte.
Weitere Verweise auf gelöschte Ziele entfallen. Eigenständige Texte bleiben erhalten.
Eine ausgewählte Beziehung kannst du separat löschen. **Strg/⌘ + Z** macht den
gesamten Löschvorgang in einem Schritt rückgängig.

## Bausteine und Beziehungen

Ziehe die Innenkante von **Bausteine** oder **Gliederung / Essay / Prüfung**, um die Breite im aktuellen Tab anzupassen. Ein Doppelklick auf die Kante stellt die Standardgröße wieder her. Über das Symbol oben rechts in jeder Leiste kannst du sie schließen und am Rand wieder öffnen. Bei einem schmalen Fenster stehen die Bereiche übereinander. Dann lässt sich ihre Höhe anpassen.

Markiere eine Inhaltskarte und wähle unter **Karte bearbeiten** den Typ oder Untertyp.
Bei einem Typwechsel entfallen unpassende Klassifikationen. **Esc** hebt die Auswahl
auf. Danach legst du mit der Palette den Typ für neue Karten fest.

1. Wähle **Karte → Argument** und **Beziehung → Kritik**. Das Menü zeigt **Kritik** zuerst und darunter die genaueren Bezeichnungen. Die Vorschau zeigt die Karte und darunter die gewählte Linie.
2. Ziehe die Vorschau auf die untere Hälfte einer Aussage. Schreibe direkt in die neue Karte. Mit **Esc** kannst du die Anlage einschließlich der Verbindung abbrechen. Beide Auswahlen bleiben aktiv.
3. Ziehe dieselbe Vorschau auf die untere Hälfte einer zweiten Aussage, um ein weiteres Gegenargument zu schreiben. Um das erste Argument auch als Stützung zu verwenden, wähle **Stützung** und ziehe vom Anschluss unten in der Mitte des ersten Arguments auf eine weitere Aussage.
4. Ziehe eine vorhandene Karte am Kopf oder am Text auf eine andere Karte. Der ganze Zweig einschließlich aller Unterkarten wechselt seinen Platz in der Markdown-Liste. Das funktioniert auch in der Outline und bei Mehrfachauswahl. **Alt** beim Ziehen im Text markiert Text. Loslassen auf freier Fläche bricht das Verschieben ab.

Die gleichen Zielfelder gelten für die Vorschau einer neuen Karte und für vorhandene Zweige. Eine neue Karte auf derselben Ebene bezieht sich auf die gemeinsame Elternkarte. Auf der obersten Ebene entsteht eine unabhängige Hauptkarte.

| Bereich der Zielkarte | Platz in der Outline |
| --- | --- |
| Oben links / rechts | Auf derselben Ebene davor / dahinter |
| Unten links / rechts | Erste / letzte Unterkarte |
| Unten bei einer Karte ohne Unterkarten | Erste Unterkarte |

Die Einrückung in Markdown bestimmt die Elternkarte. Beim Verschieben eines Zweigs wechselt genau eine Beziehung zur neuen Elternkarte. Richtung, Beschriftung sowie Linienart und Stärke bleiben erhalten. Bei einer gemeinsamen Beziehung bleiben die übrigen Beteiligten am bisherigen Ziel. Beim Verschieben auf die oberste Ebene entfällt die bisherige Elternbeziehung. Verweist eine weitere Karte auf genau diese Beziehung, bleibt der Zweig zum Schutz des Bezugs an seiner Stelle. Zusätzliche Verbindungen zu anderen Karten bleiben erhalten.

Ziehst du den Zweig auf eine Mitgliedskarte, übernimmt er deren Gruppenzugehörigkeit. Beim Wechsel nach außen verlässt er die Gruppe. Rollen gelten nur im bisherigen Komplex. Ablegen direkt auf dem Rahmen ändert nur die Mitgliedschaft. Ziehe den Rahmen selbst, um ihn mit allen Mitgliedern zu bewegen.

### Beziehungen wiederherstellen und umhängen

- **Grau gepunktet** bedeutet, dass es nur die Gliederung gibt. Klicke auf die Linie und wähle links eine Beziehung. Alternativ wähle den Beziehungstyp und ziehe die Unterkarte auf die untere Hälfte ihrer Elternkarte. Die Reihenfolge bleibt dabei erhalten.
- **Elternbeziehung** bezeichnet die Verbindung, die dem Zweig folgt. Gibt es mehrere Linien zwischen Kind und Elternkarte, übernimmt nach dem Löschen automatisch eine der übrigen diese Aufgabe. Eine direkt an der Unterkarte eingetragene Beziehung hat Vorrang. Bei gleichem Rang zählt die Reihenfolge im Markdown. Die Pfeilrichtung spielt dabei keine Rolle.
- **Querverbindung** bezeichnet eine zusätzliche Beziehung. Klicke auf die Linie und ziehe einen ihrer Endpunkte auf eine andere Karte. Bei einer gemeinsamen Verbindung kannst du das gemeinsame Ziel wechseln. Über den Anschluss unten mittig an der Karte ziehst du eine neue Verbindung. Die Einrückung bleibt erhalten. Fehlt zwischen diesen beiden Karten die Elternbeziehung, übernimmt die neue Linie diese Aufgabe.
- **Zwei eigenständige Hauptkarten** ordnest du einander unter, indem du eine Karte auf die untere Hälfte der anderen ziehst. Eine bereits vorhandene Querverbindung kann dabei zur Elternbeziehung werden.

### Zwischen zwei Karten einfügen

Ziehe die Vorschau oder eine vorhandene Karte auf eine einfache Verbindung. Die neue Karte sitzt danach zwischen beiden Enden. Beide Linien übernehmen Typ, Richtung sowie Linienart und Stärke. Bei einer Elternbeziehung wird auch die Markdown-Liste entsprechend verschachtelt. Bei einer Querverbindung bleibt die bisherige Einrückung erhalten. Eine gepunktete Linie kannst du ebenfalls teilen. Gemeinsame Elternbeziehungen musst du zuerst im Kontextmenü der Linie aufteilen.

### Kopieren und einfügen

**Strg/⌘ + C** kopiert die Auswahl samt Unterkarten als eigenständige Markdown-Outline. Markiere eine Zielkarte und drücke **Strg/⌘ + V** oder wähle im Kontextmenü **Als Unterkarte einfügen**. Typen, interne Beziehungen und Kommentare werden unabhängig kopiert. Verbindungen zu Karten außerhalb der Kopie entfallen. Für die Verbindung zur neuen Elternkarte gilt die Tastaturvorgabe.

Dasselbe Einfügen funktioniert mit Exzerpten. Du kannst Text direkt auf eine Karte ziehen. Ein Zotero-Link erhält das Zotero-Symbol. Im Texteditor fügt **Strg/⌘ + V** an der Schreibposition ein.

### Karten bearbeiten

Doppelklick auf den Kartentext oder **F2** bearbeitet den Inhalt. Der Kontextmenüpunkt **Eigenschaften** enthält Kurzfassung, Kontext, Quelle und Breite. **Zusammenfassen** zeigt die Kurzfassung oder den Textanfang. **Volltext anzeigen** öffnet die Karte wieder.

Die Vorschau lässt sich auch anklicken. Bei einer ausgewählten Karte mit gewählter Beziehung wird sie zum Ziel. **Ohne** fügt an einer Karte eine Unterkarte ohne inhaltliche Beziehung ein. Doppelklick auf freie Fläche oder Ablegen der Vorschau dort erzeugt eine neue Hauptkarte. **Esc** oder Klick in den Hintergrund hebt die Auswahl auf.

| Ziel der Vorschau oder des Anschlusses | Ergebnis |
| --- | --- |
| Karte oder Komplexrahmen | Eigene Beziehung zur Karte oder zum ganzen Komplex |
| Linie oder Beschriftung beim Ziehen vom Anschluss | Bezug auf genau diese Beziehung, beispielsweise Schlusskritik |
| Kreis mit Plus beim Ziehen vom Anschluss | Gemeinsame Wirkung mit den bisherigen Teilnehmern. Wähle die passende Familie |
| **Mitglied aufnehmen** am Rahmen (Vorschau) | Zugehörigkeit ohne neue inhaltliche Beziehung |

Bei zwei unabhängigen Gründen gibt es zwei Verbindungen. Bei einem gemeinsamen Grund sind mehrere Karten an derselben Verbindung beteiligt. Das gilt auch für Beispiele, Bestimmungen und Bedingungen. Markiere Karten mit je einer gleichartigen Verbindung zum selben Ziel und wähle im Kontextmenü **Beziehungen zusammenführen**. Die Option erscheint nur bei eindeutiger Zuordnung ohne weitere Bezüge auf die einzelnen Verbindungen.

Ein Klick auf Linie oder Beschriftung markiert die Beziehung. Links unter **Elternbeziehung** oder **Querverbindung** änderst du Familie, Untertyp, Richtung sowie Linienart und Stärke. Der Rechtsklick öffnet weitere Aktionen, darunter die Erläuterung. Mit **Esc** oder Klick in den Hintergrund kehrst du zur vorherigen Werkzeugauswahl zurück. Für jede Farbe kannst du **Zum Ziel**, **Vom Ziel**, **Beidseitig** oder **Ohne Pfeil** wählen. Die Farbe bezeichnet die Familie. Direkt unter der Pfeilrichtung wählst du in der ersten Reihe **Durchgezogen**, **Gestrichelt** oder **Gepunktet** und in der zweiten **Dünn**, **Mittel**, **Dick** oder **Sehr dick**. Die Auswahl gilt für die markierte Beziehung oder, ohne markierte Beziehung, für die Vorschau neuer Karten. Standard ist eine durchgezogene Linie mittlerer Stärke. Unter **General settings → Linien für neue Beziehungen** legst du pro Notiz die Standardrichtung für jede Familie fest. Vorhandene Linien behalten ihre Richtung.

### Markdown der Werkstatt

```markdown
- [these]: Verantwortung setzt Wahlmöglichkeiten voraus.
- [a]: Wer keine Wahl hat, kann den Ausgang nicht vermeiden.
  relation: support / Begründet + [b] -> [these] ^grund
- [b]: Vermeidbarkeit ist eine Voraussetzung für einen fairen Vorwurf.
- [frage]: Welche Möglichkeiten zählen?
  content: question
  relation: critique / Problematisiert -> ^grund dashed thick ^kritik
  comment needs-work ^hinweis: Den Begriff der Möglichkeit erläutern.
```

Die Zeile mit `^grund` verbindet A und B gemeinsam mit der These. Die Frage zielt auf diese Verbindung. `dashed thick` zeichnet die Kritik dick und gestrichelt. Auf die optionale Linienart (`dashed` oder `dotted`) folgt die optionale Stärke (`thin`, `thick` oder `heavy`). Die Standardwerte entfallen. Älteres `draft` bleibt als gestrichelte Linie lesbar. Bei einer Karte ohne Untertyp entfällt der Teil hinter dem Schrägstrich samt Schrägstrich. Die Familien heißen `support`, `critique`, `definition`, `foundation`, `illustration`, `tension` und `development`. Mögliche Richtungen sind `->`, `<-`, `<->` und `--` innerhalb der Beziehungszeile.

**Aussage** ist der Standard. **Begriff**, **Fall / Beispiel**, **Sachverhalt** und **Frage / Problem** verwenden `content: concept`, `example`, `circumstance` bzw. `question`. **Argument** verwendet `kind: argument`. Ein Argument kann bereits als Text stehen, bevor ein Schluss rekonstruiert wurde.

### Direkt bearbeiten

Im Kartenkopf steht bei gewähltem Untertyp nur dessen Name, etwa **These**. Doppelklicke auf den Namen, um ihm eine eigene Beschriftung zu geben. Das gilt auch für Rahmen und Verbindungslinien. **Enter** oder Verlassen des Felds übernimmt die Änderung. **Esc** verwirft sie. Leere die Bezeichnung, um wieder den Namen des Typs zu zeigen. Die Bezeichnung gilt jeweils für die Karte oder die einzelne Beziehung. Andere Karten vom selben Typ bleiben unverändert.

```markdown
- [a]: Ein Beispiel
  subtype: These
  caption: **Nullaussage**
  relation: critique -> [b] ^kritik
  gloss: ^kritik *Pseudokritik*
- [b]: Eine andere These
```

Die Anordnung folgt der Markdown-Gliederung. Alte `position`- und `offset`-Angaben werden beim Öffnen ignoriert und beim Verschieben aus dem betroffenen Zweig entfernt. Doppelklicke auf den freien Rahmenbereich oder auf seinen Text, um eine mehrzeilige Beschreibung in Markdown zu schreiben. Kontext, Kurzfassung, Titel und Quellenangaben kannst du direkt an ihrem Text bearbeiten. Im Bereich **Prüfung** öffnet ein Doppelklick auf den Kommentar dessen Text im Eingabefeld. Änderungen werden automatisch gespeichert.

### Kartenuntertypen

Klicke auf den Namen, um den angezeigten Typ direkt anzuwenden. Nur der Pfeil öffnet die Untertypen. Die Palette merkt sich im geöffneten Tab für jeden Kartentyp und jede Beziehungsfamilie die letzte Auswahl. Der erste Menüeintrag stellt den Grundtyp wieder her. **Aussage → These** wählt zum Beispiel die Bezeichnung „These“. **Aussage → Aussage** stellt die Grundform wieder her. Über die Kartenüberschrift öffnest du dieselbe Auswahl. **← Alle Kartentypen** führt aus einem Untermenü zurück. Der Doppelklick bearbeitet den Namen. **Argument** hat keine Untertypen. Es wird direkt ausgewählt. Text, Kommentare und Beziehungen bleiben beim Wechsel erhalten.

**Aussage** hat eine betonte linke Kante. Der Rahmen von **Argument** übernimmt die Farbe des ersten ausgehenden Pfeils. Ein ausgehender Pfeil zur eigenen Elternkarte hat Vorrang. Ein beidseitiger Pfeil zählt an beiden Enden. Bei ausschließlich eingehenden oder pfeillosen Beziehungen bleibt der Rahmen neutral.

Unter **Node options → Reset to default** stellst du die Standardbreite wieder her. Die Werkstatt verwendet 360 Pixel, die klassische Mindmap 300 Pixel. Individuell festgelegte Kartenbreiten bleiben erhalten.

### Gruppen und Prozesse

Unter **Komplex bilden** fasst du eine Auswahl zu einem adressierbaren Gesamtzusammenhang zusammen. Die Karten behalten ihre Position und ihre Stellen in der Outline.

| Komplexart | Optionale Rollen der Mitglieder |
| --- | --- |
| Allgemein | Freie Zusammenstellung ohne vorgegebene Rollen |
| Argumentation | Prämisse, Konklusion |
| Entwicklung | Ausgangsbestimmung, Entwicklungsmoment, Ergebnis |

Klicke auf die Bezeichnung des Komplexes, um seine Art zu ändern. Wähle eine Mitgliedskarte und öffne **Rolle …**, um Markierungen hinzuzufügen oder zu entfernen. Rollen gehören jeweils zum Komplex. Du kannst dieselbe Rolle mehrfach vergeben und jede Markierung einzeln aufheben. Beim Wechsel der Art bleiben die Markierungen gespeichert. Die Werkstatt zeigt die zur aktuellen Art gehörenden Rollen.

Ziehe eine Verbindung auf den Kopf des Komplexes, auf eine einzelne Mitgliedskarte oder auf eine innere Beziehung. Jedes dieser Ziele behält seine eigene Kennung. Der Mitgliederanschluss mit Plus nimmt eine weitere Karte auf. **Zusammenfassen** behält alle internen Kennungen. **intern** an einer Verbindung kennzeichnet einen Endpunkt innerhalb des geschlossenen Rahmens.

Die Datei enthält die Mitgliedskennungen in einer eigenen Zeile. Die Reihenfolge und Einrückung der bisherigen Karten bleiben beim Gruppieren erhalten.

```markdown
- [argumentation]:
  kind: category
  structure: argument
  members: [a], [b], [these]
  member-role premise: [a], [b]
  member-role conclusion: [these]
```

**Aus Gruppe nehmen** löst einzelne Mitglieder. **Gruppierung aufheben** entfernt einen leeren, unreferenzierten Rahmen. Hat er eigene Inhalte oder Bezüge, bleibt er als Karte erhalten.

### Kommentare

Ziehe eine der vier Farben auf die Karte oder markiere die Karte und klicke auf die Farbe. Fahre mit der Maus über eine Karte und klicke oben rechts auf die Sprechblase, um einen Kommentar hinzuzufügen. Ab dem ersten Kommentar bleibt die Blase mit der Anzahl sichtbar. Die Farbe allein bleibt beim Verlassen als Markierung gespeichert. Text kannst du sofort oder später per Doppelklick in **Prüfung** ergänzen. Die Werkstatt speichert nach einer kurzen Schreibpause und beim Verlassen des Felds. Weitertippen aktualisiert denselben Kommentar. Im Obsidian-Editor erzeugt **Enter** eine neue Zeile und führt Listen fort. **Cmd/Strg+Enter** schließt den Kommentar ab. Grau bedeutet neutrale Notiz, Grün positiv, Orange Ausarbeitung, Rot grundsätzliches Problem. Die Farbe zeigt die höchste offene Stufe an. Die Zahl zählt alle Kommentare an dieser Karte. Ein Klick auf einen Kommentar hebt die zugehörige Karte in **Prüfung** gelb hervor. Die normale Auswahl bleibt unabhängig davon. Die gelbe Markierung verschwindet beim Tabwechsel. In **Prüfung** kannst du die Farbe ändern und den Kommentar erledigen oder wieder öffnen. Die entsprechende Markdown-Zeile lautet beispielsweise `comment problem done ^frage-a: Begriff klären.`

### Essay

Zu jeder Hauptthese gibt es eine Einleitung und einen Schluss. Dazwischen steht
ein Abschnitt je Hauptzweig. Unter **Prüfung → Bewertungen** bestimmst du die
Schlussstärke. Starke Zweige stehen vor unbewerteten, schwachen und solchen
ohne Stärke. Bei Gleichstand folgen die Einwände auf die Gründe. Ein Klick auf
den Kartentext im Schreibplan zeigt die zugehörige Karte.

Über dem Absatz siehst du die zugehörige Karte. Ein Klick darauf springt zur Karte auf der Map. Klicke auf einen Absatz, um ihn im Obsidian-Editor zu bearbeiten. Beim Verlassen des Felds oder mit **Cmd/Strg+Enter** wird
der Absatz als ein Bearbeitungsschritt gespeichert. Die Absätze stehen am Ende
der Outline. Die Karte selbst bleibt frei von Textkästen für den Essay.

```markdown
- [essay-introduction-these]: Ein Einstieg.
  kind: essay
  essay-part: introduction
  essay-for: [these]
- [essay-body-grund]: Ein Absatz zur Begründung.
  kind: essay
  essay-for: [grund]
```

Der Schluss hat `essay-part: conclusion`. Absätze zu geparkten oder gelöschten
Karten bleiben unter **Derzeit nicht im Essay** verfügbar. Der Bezug wird wieder
aktiv, sobald die Karte mit derselben Kennung im Argument steht. Bei fehlenden
Zielen kannst du unter **Prüfung** ein neues Ziel auswählen. **Essay kopieren** übernimmt alle zugeordneten Absätze in Lesereihenfolge in die Zwischenablage. **Als .md speichern** legt dieselbe Fassung als normale Markdown-Notiz neben der Map ab. Bei vorhandenen Dateien wird der Name nummeriert, etwa `Meine Map-essay-2.md`.

### Check

Die Zahl neben **Prüfung** zählt jede Karte mit einem offenen Kommentar, einer Farbmarkierung oder einem offenen Hinweis genau einmal. Erledigte Kommentare und ignorierte Hinweise zählen nicht mit. Klicke auf den Farbpunkt, um die Farbe zu ändern. Prüfe Fragen, zusammengesetzte
Aussagen und unbelegte Prämissen gemeinsamer Begründungen per Klick auf den Hinweis.

Ein Hinweis ist keine Aussage über die Gültigkeit
eines Arguments. Klicke auf den Text, um zur Karte zu springen. Über das
Augensymbol ignorierst du einen Hinweis für diese Datei. Die Eigenschaft
`ignore-check: question, multiple` ist direkt bearbeitbar. Unter **Ignorierte
Hinweise** kannst du einzelne Regeln für die Karte wieder aktivieren.

Unter **Bewertungen** gibt es Akzeptanz (`accept`, `unsure`, `reject`),
Schlussstärke (`strong`, `weak`, `nil`) und Zuverlässigkeit (`solid`, `shaky`,
`nil`). Nach der ersten Bewertung zeigt ein Sammelhinweis noch fehlende
Bewertungen. Wiederholte Klicks führen zur nächsten betroffenen Karte.


### Einbetten

Öffne in der Zielnotiz die Befehlspalette und wähle **Argumentationskarte einbetten** oder **Mindmap einbetten**. Wähle anschließend die Quelldatei. Alternativ verwende einen Codeblock mit dem Namen der Werkstattnotiz
und optional einer Prozentangabe in der zweiten Zeile. Ohne Größenangabe oder mit `fit` passt die vollständige Karte in die Notizbreite. `75%` zeigt drei Viertel der eingepassten Größe, `150%` erlaubt horizontales Scrollen. Möglich sind 1 bis 400 Prozent. Du kannst auch `map` in die zweite und die Größe in die dritte Zeile schreiben. **Werkstatt öffnen** steht oben rechts neben dem Symbol zum Bearbeiten des Codeblocks.

Für eine Textansicht schreibe `outline`, `essay` oder `check` in die zweite Zeile.
`mindmap-eome` bleibt der klassischen Mindmap vorbehalten.

````markdown
```argument-workshop-eome
Argumentationswerkstatt Beispiel.md
75%
```
````
