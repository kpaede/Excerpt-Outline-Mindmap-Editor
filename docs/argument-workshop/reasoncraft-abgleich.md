# Abgleich der Argumentationswerkstatt mit ReasonCraft

Vergleichsstand ist [ReasonCraft 0.2.0, b490c14](https://github.com/Patrick-Batenburg/ReasonCraft/tree/b490c14beb590aa5ea709d5a277ec84d18e9d8d8).
Die Ansicht und die Markdown-Bearbeitung orientieren sich an EOME.
Bei jeder weiteren Übernahme zuerst die Zielregeln, die Speicherung und die
Folgen für die übrigen Ansichten prüfen. Ein Screenshot allein zeigt diese
Zusammenhänge nicht.

## Grundlagen

| Bereich | Referenz | Umsetzung und Abweichung |
| --- | --- | --- |
| Palette | [Building](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/src/shell/building.rs) | Ziehen fügt am Ziel ein. In EOME zeigt dieselbe Palette zusätzlich den Typ der Auswahl und erlaubt den direkten Wechsel. |
| Kategorien | [Gruppierung](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/help/en/grouping-maps.md) und [Zielregeln](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/crates/reasoncraft_core/src/rules.rs) | Kategorien tragen Unterkategorien, Notizen und Kommentare. In EOME können Kategorien auch bestehende Argumente unter demselben Ziel ordnen. Jede Beziehung behält ihren eigenen Pfeil. Eine gemeinsame Begründung hat einen einzigen Pfeil. |
| Kommentare | [Zähler und Vorlagen](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/src/canvas/comments.rs) und [Eingabe](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/src/canvas/comments/popover.rs) | Vier Farben für frei eingegebene Texte. Die Eingabe und alle Kommentare stehen in EOME gemeinsam mit den Prüfhilfen in **Check**. ReasonCraft öffnet sie an der Karte. Autorennamen und Zeitstempel fehlen noch. |
| Werkzeugleiste | [Gemeinsame EOME-Leiste](../../src/ui/toolbar/floating-toolbar.ts) | Gemeinsame Bedienelemente für Verlauf, Einpassen, Zoom und Optionen. Die Werkstatt ergänzt Suche, Markdown und Export. |
| Verschieben | [EOME-Ablagebereiche](../../src/view/overlay-dnd.ts) | Die vier Bereiche bleiben der klassischen Mindmap vorbehalten. In der Werkstatt bestimmt die Zielkarte den Bezug. Der Kartenkopf bietet bei passenden Rollen das Verbinden an. Gleichrangige Karten werden in der Outline sortiert. Touch, Stift und Autoscroll auf Mobilgeräten separat testen. |
| Co-Prämissen | [Gruppe oder Einzelprämisse](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/help/en/whole-card-vs-premise.md) | Gemeinsamer Rahmen und einzelne Prämissen sind auswählbar. Noch offen sind vollständige Unterstützung und Kritik eines gesamten Schlusses über den Rahmen sowie die Abbildung auf Argdown. |
| Erwiderungen | [Rebuttals](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/help/en/rebuttals.md) | EOME speichert die explizite Rolle. ReasonCraft leitet sie aus dem Ziel eines Einwands ab. Vor einer Automatik beim Umhängen die Behandlung explizit verfasster Rollen klären. |

## Schreibplan und Prüfhilfen

### Essay

[Referenz für den Schreibplan](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/help/en/outline-and-essay.md)

- [x] Eigene Felder für Einleitung und Schluss mit Bezug zur These.
- [x] Abschnitte je Hauptzweig nach Bewertung sortieren und bei gleichem Rang Gründe vor Einwänden anzeigen.
- [x] Prämissen, Belege, Einwände und Antworten mit den zugehörigen Textfeldern zeigen.
- [x] Entwürfe und verwaiste Texte separat erhalten. Beim erneuten Zuordnen den Text wieder einblenden.
- [x] Fokuswechsel als Bearbeitungsschritt und eigenständigen Markdown-Export anbieten.

### Check

[Referenz für die Prüfregeln](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/app/reasoncraft/help/en/checks.md)

- [x] Keine automatische Vermutung über fehlende Co-Prämissen.
- [x] Fragen, zusammengesetzte Aussagen und fehlende Begründungen melden.
- [x] Fehlende und widersprüchliche Bewertungen erkennen. Entwürfe und Kategorien ausnehmen.
- [x] Hinweise pro Datei ignorieren und wieder einblenden. Zähler und Sprung zur betroffenen Karte abstimmen.

Leere Hauptkategorien und fehlerhafte Bezüge werden bereits gemeldet.
Für neue Regeln jeweils Klick, Ziehen, manuell geschriebenes Markdown,
Speichern, erneutes Öffnen, Undo und das klassische EOME prüfen.


### Unterschiede

- [Reihenfolge](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/crates/reasoncraft_core/src/essay/order.rs) und [Regeln](https://github.com/Patrick-Batenburg/ReasonCraft/blob/b490c14/crates/reasoncraft_core/src/checks.rs) wurden für die EOME-Outline umgesetzt.
- Pro Hauptthese kann es einen eigenen Schreibplan geben. Bei mehreren Bezügen erscheint derselbe Absatz einmal. Der Export schreibt Markdown. Word und weitere Exportformate bleiben offen.
- EOME prüft Deutsch und Englisch. Die Ignorierliste steht in der Notiz. Es gibt noch keine pluginweiten Schalter je Prüfregel. Fehlerhafte Bezüge bleiben bis zur Korrektur sichtbar.
