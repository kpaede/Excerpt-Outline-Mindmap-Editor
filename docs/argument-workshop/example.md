---
eome-view: workshop
eome-outline-format: 2
title: Sonntagsöffnung der Bibliothek
---
- [sonntag]: Bibliothek soll sonntags öffnen.
  role: thesis
  acceptance: offen
	- [zugang]: Bedarf und zugängliche Zeiten sprechen für Sonntagsöffnung.
	  kind: argument
	  title: Zugang ermöglichen
	  steps: [schluss-zugang]
	  +> [sonntag]
		- [schluss-zugang]: Beide Prämissen tragen gemeinsam den Schluss.
		  kind: inference
		  inference: [bedarf] + [zugangsregel] => [sonntag]
		  title: Gemeinsamer Schluss
		  strength: problematisch
			- [bedarf]: Viele Berufstätige erreichen die Bibliothek nur am Wochenende.
			  title: Bedarf
			- [zugangsregel]: Die Bibliothek soll öffnen, wenn Berufstätige sie sonst nicht erreichen.
		- [befragung]: **Beispieldaten, keine reale Erhebung.**
		  kind: source
		  title: Befragung
		  source-type: statistic
		  reliability: ungeklärt
		  evidence: [bedarf]
		  
		  
		  | Gruppe | Wunsch |
		  | --- | --- |
		  | Berufstätige | Sonntag |
		  
		  Fundstelle: [[Befragung#Tabelle 2]], S. 4.
		  [Hintergrund](https://example.org/studie)
		- [uebertragbarkeit]: Unklar bleibt die Übertragbarkeit.
		  kind: comment
		  annotation: [schluss-zugang]
		  
		  
		  - Stichprobe prüfen
		  - Unterschiede zwischen Stadtteilen beachten
		- [ ] [regel-pruefen]: **Trägt die Regel den Schluss?**
		  kind: criterion
		  title: Regel prüfen
		  assesses: [schluss-zugang]
		  
		  
		  Zusätzliche Kosten und Personalbedarf berücksichtigen.
	- [personal]: Sonntagsdienst belastet das Personal.
	  role: objection
	  -> [sonntag]
- [essay-zugang]: Berufstätige benötigen erreichbare Öffnungszeiten. Ob eine Sonntagsöffnung dies rechtfertigt, hängt auch von Personal und Kosten ab.
  kind: essay
  title: Zugang ausformulieren
  essay-for: [zugang]
  
  
  Dieser Absatz bleibt dem Argument zugeordnet, auch wenn die Karte verschoben wird.
- [arbeitsmaterial]: Arbeitsmaterial
  kind: category
- [pilotmonat]: Vielleicht zuerst einen Pilotmonat anbieten.
  draft: true
  position: 640, 180
  
  
  Noch keinem Argument zugeordnet.
