# NeoNutri — Regelwerk (Manuskript)

Stand: 28.12.2026, Version v3.6.36, 392 Tests. Quellen: [QUELLEN.md](./QUELLEN.md).

Dieses Dokument beschreibt **jede Regel, nach der der Rechner arbeitet**: Wert, Herkunft,
Entscheidungsdatum, Stelle im Code und Absicherung durch Tests. Es dient dazu, Regeln später
gegenzulesen und gezielt zu ändern.

**Pflege:** Wird eine Regel eingeführt, geändert oder gestrichen, wird sie hier im selben
Arbeitsschritt nachgezogen. Das steht auch in `AGENTS.md`.

## Legende

| Status | Bedeutung |
|---|---|
| **Entscheidung** | vom Neonatologen ausdrücklich festgelegt (mit Datum) |
| **Haus** | hausinterner Standard, übernommen aus dem bisherigen Protokoll |
| **Leitlinie** | aus einer Leitlinie übernommen (Quelle genannt) |
| **Technisch** | Tippfehlerschutz oder Rechenkonvention ohne klinische Aussage |
| **Offen** | noch nicht entschieden, siehe Abschnitt 17 |

**Quellen:** Welche Regel durch welche Literatur belegt ist (und welche nicht), steht in [QUELLEN.md](./QUELLEN.md).

Spalte *Code*: Funktion bzw. Konstante in `calculator.js`. Spalte *Test*: ID in
`tests/calculator.test.js`; „–“ heißt, es gibt keinen eigenen Test.

---

## 1. Unveränderliche Regeln

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 1.1 | Alle Tests müssen grün sein, die Zahl darf nie schrumpfen | Entscheidung | `AGENTS.md` | alle |
| 1.2 | ELBW-Grenze **inklusiv bei 1000 g** (`bw <= 1000`), überall im Code (seit v3.5 auch im Natrium-Block) | Entscheidung | `getTargets`, `calculate` (IWL-Block) | C1, Q7, S1 |
| 1.3 | Eingabeprüfung am Anfang von `calculate()` darf nie entfernt oder gelockert werden | Entscheidung | `calculate` Step 0 | A3a–c, A4*, A5* |
| 1.4 | In der Oberfläche läuft `calculate()` nur innerhalb von try-catch | Entscheidung | `index.html` | J1 |
| 1.5 | **Versionswächter:** Die Oberfläche rechnet nur, wenn `calculator.VERSION` zu `EXPECTED_CALC_VERSION` in `index.html` passt, sonst Banner „Rechenkern veraltet“ und keine Berechnung. Die Skript-Tags tragen `?v=` gegen den Browser-Cache. Bei jeder Änderung an `calculator.js` oder `index.html` die Version an **drei Stellen** hochzählen | Entscheidung 20.10.2026 | `VERSION`, `index.html` | W1, W2 |

## 2. Eingaben und Plausibilitätsgrenzen

Außerhalb dieser Bereiche bricht die Berechnung mit einer roten Meldung ab. Es sind reine
Tippfehlergrenzen (Technisch), keine klinischen Ziele.

| Feld | Bereich | Feld | Bereich |
|---|---|---|---|
| Geburtsgewicht | > 200 bis 8000 g | Calcium | 0–200 mg/kg/d |
| aktuelles Gewicht | 0–10 000 g | Phosphat | 0–150 mg/kg/d |
| Lebenstag | 0–365 | Natrium / Kalium | 0–15 / 0–10 mmol/kg/d |
| SSW | 22–44 | enteral | 0–250 ml/kg/d |
| TFI | 0–400 ml/kg/d | FM85 | 0–6 % |
| GIR | 0–25 mg/kg/min | Mahlzeiten | 1–24 |
| Protein (PN) | 0–6 g/kg/d | Liquigen / Eiweißzusatz / Aptamil | 0–20 ml / 0–3 g/100 ml / 0–5 g/kg/d |
| Lipide (PN) | 0–6 g/kg/d | Triglyzeride / Harnstoff | 0–2000 mg/dl / 0–100 mmol/l |
| Trägerlösung / Mikro | 0–100 ml/kg/d / 0–50 ml/d | NaCl / KCl | 0–50 / 0–20 mmol/kg/d |
| Sekundärinfusion | 0–200 ml/kg/d | Hidden Sodium | 0–20 mmol/kg/d |
| Länge / Kopf | 0–100 / 0–60 cm | Vortagsgewicht | 0–10 000 g |

Nichtnumerische Eingaben brechen immer ab.

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 2.1 | **Geburtsgewicht leer → keine Berechnung** (vorher stiller Ersatzwert 1000 g) | Entscheidung 02.10.2026 | `calculate` Step 0 | T9 |
| 2.2 | **Ab Lebenstag 2 aktuelles Gewicht leer → keine Berechnung**; Tag 1 gilt das Geburtsgewicht | Entscheidung 02.10.2026 | `calculate` Step 0 | T10, Q12 |
| 2.3 | Die Oberfläche zeigt bei fehlendem Gewicht das rote Banner, springt aber nicht dorthin | Technisch | `index.html` | – |

## 3. Rechengewicht

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 3.1 | Bis einschließlich Lebenstag 10 rechnet der Rechner mit dem **größeren** von Geburts- und aktuellem Gewicht, ab Tag 11 mit dem aktuellen | Haus, **Offen** (Sprung, siehe 17.3) | `calculate` Step 1 | – |

## 4. Flüssigkeit (TFI)

Zielspannen in ml/kg/d (`TFI_TARGETS`). ELBW und VLBW liegen **bewusst 10 ml unter ESPGHAN 2018**
(Entscheidung 28.09.2026; Begründung: Cochrane Bell/Acarregui, hohe Inkubatorfeuchte, J Perinatol 2025).

| Lebenstag | ELBW (≤ 1000 g) | VLBW (≤ 1500 g) | > 1500 g |
|---|---|---|---|
| 1 | 70–90 | 60–80 | 60–80 |
| 2 | 90–110 | 90–100 | 80–100 |
| 3 | 110–130 | 100–120 | 100–120 |
| 4 | 130–150 | 120–140 | 120–140 |
| ab 5 | 150–170 | 150–170 | 140–160 |

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 4.1 | Beatmungs-Cap: bei invasiver Beatmung Obergrenze **140 ml/kg/d**, sonst 180 | Haus | `getTargets` | – |
| 4.2 | Invasiv beatmet und TFI > 140 → **CRITICAL** | Entscheidung 02.10.2026 („macht Sinn“) | `calculate` Step 12 | – |
| 4.3 | TFI > 180 Hinweis, > 200 Warnung, > 300 Plausibilitäts-Flag, > 400 Abbruch | Entscheidung 14.08.2026 | `LIMITS.TFI` | N11–N14 |
| 4.4 | TFI unter Zielminimum → Hinweis „restriktive Flüssigkeit“ | Haus | `calculate` | – |
| 4.5 | Enterales Volumen größer als TFI → Warnung | Technisch | `calculate` | – |
| 4.6 | Plateau ab Tag 5 statt Rampe | Entscheidung 28.09.2026 | `TFI_TARGETS` | Q1–Q6 |
| 4.7 | **Tatsächliche Gesamtmenge:** Die Gesamtflüssigkeit (TFI) ist die Summe aus Infusion und Teilen, die enterale Nahrung steckt darin und kommt nicht dazu. Übersteigt die Summe aus enteraler Nahrung, Spülflüssigkeit, Sekundärinfusion und Mikro-Zufuhr den eingetragenen Wert, prüfen **Beatmungs-CRITICAL (> 140 ml/kg/d), TFI-Hinweise (unter Zielbereich, über 180, über 200), ELBW-IWL-Hinweis (unter 100) und Gewichtsverlauf (Zielrand)** mit der Summe. Die Meldung heißt dann „Gesamtmenge“ und nennt die eingetragene Gesamtflüssigkeit. Die CRITICAL-Meldung „TFI überschritten“ nennt die Summe der Teile statt nur Sekundärinfusionen. Unter dem Feld steht die Aufteilung (davon enteral, Rest für Infusion). Anlass: intubiertes Kind, Gesamtflüssigkeit 2,5 ml/h (75 ml/kg/d), enteral gesteigert, Beatmungsgrenze blieb stumm | Entscheidung 02.11.2026 (Neonatologe: „Punkt 1 umsetzen“) | `calculate` (`tfiEffective`), `index.html` (`tfi-converted`) | AP1–AP7, AK6 |
| 4.8 | **Infusion gesamt + enteral = Gesamtflüssigkeit:** Das Eingabefeld heißt „Infusion gesamt“ (ml/kg/d, ml/Tag, ml/h) und enthält alle Infusionen (PN, Lipide, Spülflüssigkeit, Sekundärinfusion, Mikro-Zufuhr). Die Oberfläche addiert die enterale Nahrung und übergibt **Infusion + enteral als TFI** an `calculate()`; unter dem Feld steht die Aufteilung. Die Grenzen (Invariante 3, z. B. 400 ml/kg/d) gelten damit für die Summe; eine **negative Infusion** wird unverändert durchgereicht und bricht ab, damit die enterale Menge sie nicht verdeckt. (Die frühere Übernahme von Vorschlägen und die Vorlagen sind seit v3.6.22 entfernt, Regel 4.11.) **Früher gespeicherte Werte** des Feldes (damals Gesamtflüssigkeit) werden nicht übernommen (sie würden die Summe still um die enterale Menge erhöhen); ein Hinweis erscheint, bis die Infusion neu eingetragen ist. Der Haken „Nur enteral“ setzt die Infusion auf 0. Anlass: 430 g, intubiert, Infusion 2,5 ml/h plus enteral 0,5 ml/h; die App zog die enterale Menge von den 2,5 ml/h ab, die Summe 3,0 ml/h (167 ml/kg/d) blieb unbemerkt | Entscheidung 02.11.2026 (Neonatologe: „Infusion plus enteral addieren, Feld als ‚Infusion gesamt‘“) | `index.html` (`updateCalculations`, `applySmartDefault`, Migration `neo-tfi-semantics`) | AQ1–AQ8, AK6, AO2, AO3, AP7 |
| 4.9 | **Infusion aus Laufraten:** Neben „Summe aller Infusionen“ (Regel 4.8) gibt es die Eingabeart **„Laufraten einzeln“**. Dann ergibt sich die Infusion aus **PN-Lösung (Laufrate, ml/h, ml/Tag oder ml/kg/d) + Lipide + Spülflüssigkeit + Sekundärinfusion** (und Mikro-Zufuhr); die Lipide werden aus der Dosis in g/kg/d mit der Konzentration des gewählten Lipidprodukts in ml umgerechnet (20 g/100 ml, 5 ml je g), Spülflüssigkeit und Sekundärinfusion zählen mit den dort eingetragenen Raten. Die Gesamtflüssigkeit ist wie in 4.8 Infusion + enteral; die PN-Lösung im Rechenkern ergibt sich damit gleich der eingetragenen Laufrate. Unter dem Feld steht die Rate je Pumpe in ml/h. Eine **negative Teilmenge** wird unverändert durchgereicht und bricht ab. Die Eingabeart wird gespeichert; der Haken „Nur enteral“ setzt auch die PN-Laufrate auf 0. Anlass: Auf der Station sind die Raten der einzelnen Pumpen bekannt | Entscheidung 02.11.2026 (Neonatologe: „zusätzlich eine Option, über die Laufraten die Gesamtflüssigkeit zu berechnen, beide Möglichkeiten“) | `index.html` (`infusionParts`, `input-infusion-mode`) | AR1–AR8 |
| 4.10 | **Lipide als Laufrate:** Das Lipidfeld hat eine Einheiten-Auswahl **g/kg/d** (Standard) oder **ml/h**. Bei ml/h rechnet die Oberfläche mit dem Rechengewicht und der Fettkonzentration des gewählten Lipidprodukts (20 g/100 ml) in g/kg/d um und übergibt diese Dosis an `calculate()`; die Grenzen (Lipide 0–6 g/kg/d, Tippfehlerschutz) gelten damit für die umgerechnete Dosis, eine negative Rate bricht ab. Unter dem Feld steht die jeweils andere Angabe (bei g/kg/d die Rate in ml/h und g/d, bei ml/h die Dosis in g/kg/d). Bei „Laufraten einzeln“ (Regel 4.9) zählt die Lipidrate direkt zur Infusion. Die Einheit wird gespeichert; der Haken „Nur enteral“ sperrt sie mit dem Feld | Entscheidung 02.11.2026 (Neonatologe: „Lipidrate direkt in ml/h eintragbar“) | `index.html` (`lipidDose`, `input-lipids-unit`) | AS1–AS5 |
| 4.10a | **Lipide laufen über 16 Stunden.** Laufrate (ml/h) = Lipid-Tagesvolumen ÷ 16; eine eingetragene Rate zählt mit 16 h zur Tagesmenge. Die Dosis (g/kg/d), das Tagesvolumen, die Gesamtflüssigkeit und das PN-Restvolumen hängen nicht von der Laufzeit ab; PN-, Spül- und Sekundärlösung rechnen weiter mit 24 h. Anzeige unter dem Lipidfeld, bei den Laufraten, in der Tabelle, im PDF und im Doku-Text. Im Summenfeld „Infusion gesamt“ gilt ml/h für 24 h, dort steht ein Hinweis. **Fehlerkorrektur:** v3.6.22 bis v3.6.30 rechneten mit 24 h (angezeigte Rate ein Drittel zu niedrig, aus einer Rate berechnete Dosis 50 % zu hoch) | Hausstandard, Vorgabe des Neonatologen 27.12.2026 | `LIPID_INFUSION_HOURS`, `lipidDose` | BA1–BA4, AR1, AS1–AS4 |
| 4.10b | **Fettlösliche Vitamine (VitIntra Infant) laufen in der Fettspritze mit.** Ist der Haken unter „Mikronährstoffe“ gesetzt, gilt Laufrate = (Lipide + VitIntra) ÷ 16 h; aus einer eingetragenen Pumpenrate wird das Vitaminvolumen vor der Umrechnung in g/kg/d abgezogen. In Gesamtflüssigkeit und PN-Rest zählt es genau einmal (über das Mikronährstoff-Volumen). Menge 1 ml/kg/d nach dem Beispiel im Stationsplan (vorher Vitalipid 4 ml/kg/d). Soluvit bleibt bei der Rate außer Betracht. Beispiel 1520 g: 16,72 ml, 1,05 ml/h | Stationsplan, Entscheidung des Neonatologen 28.12.2026 | `lipidVitaminMlKg`, `inLipidSyringe` | BD1–BD5 |
| 4.11 | **Anzeige und schlankere Seite:** Die berechnete Gesamtflüssigkeit steht groß (ml/kg/d) mit ml/d und ml/h über der Umrechnungszeile; bei einem Eingabefehler steht „–“. **Entfernt** sind in der Oberfläche die **Startwerte** (Vorschlagsbox mit Übernahme-Buttons) und die **Simulationspatienten** (Vorlagen und Validierungsbox), weil sie die Seite überladen. Der Rechenkern behält `getSmartDefaults()` (Tests L1–L5), es wird nur nicht mehr angezeigt | Entscheidung 02.11.2026 (Neonatologe: „brauchen wir nicht, überlädt die Seite“) | `index.html` (`tfi-total-value`) | AS6, AS7, M2, M3, M5, AF5, AK10, AL11, AO6, AQ7, AQ8, AR7, AR8 |

## 5. Energie

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 5.1 | Ziel kcal/kg/d: Tag 1 **45–60**, Tag 2 **60–80**, Tag 3 **80–100**. Ab Tag 4 nach Ernährungsweg: überwiegend Infusion **90–120** (ESPGHAN 2018), überwiegend enteral **115–140** (ESPGHAN 2022). „Überwiegend enteral“ heißt: Die Nahrung macht mindestens die Hälfte der Gesamtflüssigkeit aus. Bis v3.6.35 galt ab Tag 4 einheitlich 110–140. Der Energiedeckel des enteralen Zielvolumens (140) ist unverändert | Entscheidung 28.12.2026 | `_applyRouteTargets` | BF4, BF6, O2 |
| 5.1a | **Bei Reifgeborenen (ab 37+0 SSW) wird das Energieziel nicht bewertet:** keine Meldung „unter/über Zielbereich“, keine Zeile in den nächsten Schritten, Ampel neutral, kein Energiedefizit im Verlauf. Der Wert wird weiter berechnet und angezeigt | Entscheidung 17.11.2026 | `calculate` (`reifgeboren`) | AU1, AU2 |
| 5.2 | Ab Tag 4: unter Ziel → Hinweis; über Ziel → Hinweis „Überernährung prüfen“ | Haus | `calculate` Step 12 | – |
| 5.3 | Brennwerte: Glukose 4, Protein 4, Lipide 9 (Standard) bzw. 10 kcal/g (SMOFlipid) | Technisch | `CALORIES` | – |
| 5.4 | Plausibilitäts-Flag bei > 180 kcal/kg/d | Technisch | `calculate` | – |

## 6. Protein

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 6.1 | Ziel g/kg/d nach Ernährungsweg (Grenze wie 5.1): **Tag 1: 1,5–3,5**; überwiegend Infusion **2,5–3,5**; überwiegend enteral unter 1800 g Geburtsgewicht **3,5–4,0**, bis 4,5 wird nicht bemängelt; überwiegend enteral ab 1800 g **3,0–3,5**. Bei Infusion gilt die Obergrenze 3,5 für die Aminosäuren i. v., das Eiweiß der Nahrung kommt dazu. `getTargets()` behält die Grundwerte je Gewichtsklasse (≤ 1000 g 3,5–4,0; ≤ 1500 g und sonst 3,0–3,5; Reifgeborene 2,5–3,0) | Entscheidung 28.12.2026, ESPGHAN 2018/2022 | `_applyRouteTargets`, `getTargets` | BF1–BF7, C1, C2, Q7 |
| 6.1a | **Bei Reifgeborenen (ab 37+0 SSW) wird das Eiweißziel nicht bewertet** (wie 5.1a). Die Obergrenze 4,5 g/kg/d bleibt CRITICAL | Entscheidung 17.11.2026 | `calculate` (`reifgeboren`) | AU1, AU2 |
| 6.2 | Obergrenze gesamt (PN + enteral) **4,5 g/kg/d** → CRITICAL, `isSafe = false` | Haus + Leitlinie | `LIMITS.PROTEIN` | – |
| 6.3 | Ab Tag 4: unter Zielminimum → Hinweis | Haus | `calculate` | – |
| 6.4 | Ampel (grün/gelb/rot) vergleicht an **jedem** Lebenstag gegen das Ziel, auch an Tag 1–3 (an Tag 1 seit v3.6.36 ab 1,5 g/kg/d) | Haus, **Offen** (17.5) | `comparisons` | – |
| 6.5 | Überschreitung durch Anreicherung: Hinweis nennt noch mögliche Zielkonzentration und FM85-Stufe | Entscheidung 01.10.2026 | `calculate` Step 12 | Q22, Q23, S8 |

*Leitlinie (ESPGHAN 2022, < 1800 g):* mindestens 3,5–4,0 g/kg/d, bis 4,5 nur bei langsamem Wachstum,
guter Proteinqualität und ausreichender Energie. Mit den Packungswerten ergibt EBM + FM85 4 % bei 150 ml/kg 3,8 g/kg und bei
160 ml/kg 4,1 g/kg (vorher fälschlich 4,5 bzw. 4,8); die Obergrenze 4,5 wird erst bei höherem Volumen oder zusätzlichem Eiweißzusatz erreicht. *Parenteral:* 2,5–3,5 g/kg/d ab Tag 2,
darüber nur in Studien (ESPGHAN 2018).

## 7. Lipide

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 7.1 | Ziel g/kg/d: Tag 1 1,0–2,0; Tag 2 1,5–3,0; Tag 3 2,0–3,5; ab Tag 4 2,0–4,0 | Haus | `LIPID_TARGETS` | – |
| 7.2 | Obergrenze 4,0 g/kg/d → CRITICAL | Haus | `LIMITS.LIPIDS` | – |
| 7.3 | Triglyzeride > 250 mg/dl → CRITICAL, Lipide auf 0,5–1,0 g/kg/d; 200–250 → Erinnerung | Leitlinie; **ruht in der Oberfläche seit v3.6.28** (kein Triglyzerid-Feld mehr) | `calculate` | – |
| 7.4 | Lipidanteil an Nicht-Protein-Energie unter 25 % oder über 50 % → Warnung | Leitlinie | `calculate` | – |
| 7.5 | Lipid unter Tagesziel bei laufender PN → Erinnerung | Haus | `calculate` | – |
| 7.6 | Lipidvolumen größer als PN-Volumen → CRITICAL | Technisch | `calculate` | – |
| 7.7 | **Das Lipidziel (7.1) gilt für Lipide über die Vene und wird nur bei laufender Infusion bewertet.** Ohne PN-Volumen und ohne Lipide i. v. ist die Ampel neutral, es gibt keine Aussage „Lipide-Target unterschritten“ und der Status wird dadurch nicht „Aufmerksamkeit“. Bei laufender PN wie bisher | Fehlerkorrektur 17.11.2026 (aus der kritischen Prüfung; passt zu 7.5) | `calculate` (comparisons), `generateClinicalAssessment` | AT13, AT14 |
| 7.8 | **Bei Reifgeborenen (ab 37+0 SSW) wird das Lipidziel nicht bewertet** (wie 5.1a, 6.1a): Ampel neutral, keine Erinnerung zur Steigerung. Die Warnung zum Lipid-Anteil unter 25 % (Fettsäuremangel) kommt bei Reifgeborenen nur, wenn auch Aminosäuren laufen; eine reine Glukose-Infusion löst sie nicht aus. Die Obergrenze 4,0 g/kg/d bleibt CRITICAL | Entscheidung 28.12.2026 | `calculate` (`reifgeboren`) | BF8, BF9 |

## 8. Glukose und Osmolarität

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 8.1 | GIR-Grenzen **3–12 mg/kg/min** | Haus | `LIMITS.GIR` | – |
| 8.2 | GIR > 12 → CRITICAL | Haus | `calculate` | – |
| 8.3 | **GIR unter 3 bei laufendem PN-Volumen → CRITICAL**, gilt auch für GIR = 0. Bewertet wird die Gesamt-Glukose inklusive enteraler Kohlenhydrate | Entscheidung 02.10.2026 | `calculate` Step 12 | S2, S3, T1 |
| 8.4 | Peripherer Zugang: Glukosekonzentration > 12,5 % → CRITICAL; Osmolarität > 900 mOsm/l → CRITICAL | Haus | `calculate` | – |
| 8.5 | Plausibilitäts-Flag bei GIR < 1 oder > 18 | Technisch | `calculate` | – |
| 8.6 | **Glukose wird in g/kg/d eingegeben und angezeigt** (1 mg/kg/min = 1,44 g/kg/d). Eingabefeld „Glukose i. v. (g/kg/d)“ mit Umrechnung in die GIR darunter; Meldungen und Doku-Text nennen g/kg/d, die GIR in Klammern. Die Grenzen bleiben unverändert: 3 mg/kg/min = 4,3 g/kg/d, 12 mg/kg/min = 17,3 g/kg/d. Ein früher gespeicherter GIR-Wert wird beim Laden umgerechnet. Die Ergebnistabelle trennt „Nur über die Infusion (i. v.)“ (Glukose i. v., Glukose-Konzentration im PN-Beutel, Aminosäuren i. v., Lipide i. v.) und „Gesamt (i. v. + enteral)“ (Glukose gesamt, Eiweiß gesamt, Fett gesamt) | Wunsch des Neonatologen 17.12.2026 (GIR der Infusion war zweimal als Gesamt-Glukose gelesen worden) | `index.html`, `calculate` | AZ1–AZ4 |

## 8a. Hauslösungen (v3.6.23)

Quelle: Stations-Verordnungstabelle „IntensivVerordnung KITS PZ September 2023“, Blatt „Eingabemaske“
(Zellen V4:AD10 und W22:AK58), übermittelt vom Neonatologen am 17.11.2026. Die Tabelle rechnet
Zufuhr = Gehalt × Menge der Basislösung in ml/kg/d; so rechnet auch die App (PN-Volumen × Gehalt).

| Lösung | Aminosäuren g/100 ml | Glukose g/100 ml | Na | K | Ca | Mg | Phosphat | Cl (mmol/100 ml) | Elektrolyt-Konzentrat |
|---|---|---|---|---|---|---|---|---|---|
| FG-Mix 7,5 % | 2,5 | 7,5 | 0 | 0 | 0,994 | 0 | 0 | 0 | – |
| Basislösung FG | 2,0 | 4,0 | 4,44 | 3,004 | 1,545 | 0,203 | 1,432 | 4,56 | 40 ml/100 ml |
| Basislösung 100 | 3,5 | 15,0 | 4,44 | 3,004 | 1,545 | 0,203 | 1,432 | 4,56 | 40 ml/100 ml |
| Basislösung 120 | 2,92 | 12,5 | 3,70 | 2,503 | 1,288 | 0,169 | 1,193 | 3,80 | 33,33 ml/100 ml |
| Basislösung 150 | 2,33 | 10,0 | 2,96 | 2,003 | 1,030 | 0,135 | 0,955 | 3,04 | 26,67 ml/100 ml |
| Basis peripher | 1,75 | 7,5 | 2,22 | 1,502 | 0,773 | 0,101 | 0,716 | 2,28 | 20 ml/100 ml |

Elektrolyt-Konzentrat je 100 ml: Na 11,1, K 7,51, Ca 3,863, Mg 0,507, Phosphat 3,58, Cl 11,4 mmol.

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 8a.1 | **Zusammensetzung je 100 ml wie in der Tabelle oben.** Die Zufuhr je kg ergibt sich aus PN-Volumen × Gehalt; `perKgAtTarget` wird aus `per100ml` × Zielvolumen berechnet (keine zweite, von Hand übertragene Zahl mehr) | Stations-Tabelle 09/2023, übernommen 17.11.2026 | `products.js` | AT1–AT4 |
| 8a.2 | **Fehlerkorrektur:** Bis v3.6.22 standen in `products.js` die Werte, die die Stations-Tabelle bei einer Einstellung von 70 ml/kg/d anzeigt (Basislösung 100: 2,45 statt 3,5 g Aminosäuren, 10,5 statt 15 g Glukose, 3,11 statt 4,44 mmol Natrium). Alle Nährstoffe aus Hauslösungen wurden 30 % zu niedrig gerechnet; bei Basislösung 120 und 150 kam die Teilung durch das Zielvolumen dazu (42 % und 53 % zu niedrig, z. B. Basis 150 bei 150 ml/kg/d: 1,63 statt 3,5 g Aminosäuren, GIR 4,9 statt 10,4) | Fehlerkorrektur 17.11.2026 | `products.js` | AT3, AT4, F1 |
| 8a.3 | Basislösung 100, 120 und 150 liefern bei 100, 120 bzw. 150 ml/kg/d dieselbe Tagesdosis: 3,5 g Aminosäuren, 15 g Glukose (GIR 10,4), Na 4,44, K 3,0, Ca 1,55, Phosphat 1,43 mmol je kg | folgt aus 8a.1 | `products.js` | AT3, AT4 |
| 8a.4 | Die Oberfläche zeigt bei Auswahl einer Hauslösung den Gehalt je 100 ml und die Zufuhr beim Zielvolumen | Technisch | `updateSolutionUI` | AT19 |
| 8a.5 | Magnesium und Chlorid der Hauslösungen sind hinterlegt, werden aber **noch nicht** in die Bilanz gerechnet (Chlorid: siehe offener Punkt 17.24) | **Offen** | `products.js` | – |
| 8a.6 | **NG-Mix 7,5 %** als Infusionslösung wählbar: Glukose 7,5 g, Natrium 4,0 mmol, Calcium 0,994 mmol, Chlorid 4,0 mmol je 100 ml, keine Aminosäuren | Stations-Tabelle 09/2023, Entscheidung 18.11.2026 | `products.js` | AV3, AV4 |
| 8a.7 | **Weitere Sekundärlösungen** (je 100 ml): Sterofundin VG-5 (Glukose 5 g, Na 14,0, Cl 14,1, K 0,4, Ca 0,25 mmol), Halbelektrolyt-Lösung G5 % (Glukose 5 g, Na 7,7, Cl 7,7), NaCl 0,45 %/Glukose 2,5 % (Glukose 2,5 g, Na 7,7, Cl 7,7), Elektrolyt-Infusionslösung 153 (Na 14,0, Cl 10,3, K 0,5, Ca 0,25) | Stations-Tabelle 09/2023, Entscheidung 18.11.2026 | `products.js` | AV1, AV2, AV4 |
| 8a.8 | **Die Eingabefelder starten leer** (Infusion, GIR, Aminosäuren, Calcium, Phosphat, Lipide; vorher 80 / 6 / 2 / 40 / 31 / 1). Vorbelegte Werte wirkten wie eine Verordnung und erzeugten Meldungen | Entscheidung 18.11.2026 | `index.html` | AV4, AQ5, AQ8 |

## 9. Elektrolyte

### Natrium

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 9.1 | Gesamt-Natrium = PN + enteral + Hidden Sodium; PN-Wert bleibt getrennt für Osmolarität | Entscheidung (v3.2) | `totalNaMmolKg` | O14–O17 |
| 9.2 | ELBW (≤ 1000 g), Lebenstag ≤ 7: TFI < 100 ab Tag 2 → Hinweis (insensibler Verlust, Hypernatriämie); Na > 5 mmol/kg/d → Warnung | Haus | `calculate` | S1 |
| 9.3 | ~~Natrium-Zufuhr steigt innerhalb von 48 h um > 5 mmol/kg/d → Hinweis~~ **entfällt in der Oberfläche (18.11.2026):** Die App wird je Kind und Sitzung neu geöffnet, ein Verlauf über 48 h liegt nicht vor; Natrium wird über die BGA überwacht. Gespeichert und weitergegeben wird nur noch das Gewicht je Tag. Die Rechenfunktion bleibt im Kern | Entscheidung 18.11.2026 | `_analyzeSodiumTrend` (ruht) | I3, I4, AY2 |
| 9.4 | Plausibilitäts-Flag Na > 10 mmol/kg/d | Technisch | `calculate` | – |

### Kalium (neu v3.5)

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 9.5 | **Kaliumfreie Phase an Lebenstag 1 und 2**: jede Kaliumzufuhr > 0 löst eine Warnung aus | Entscheidung 02.10.2026 | `POTASSIUM.freeUntilDay` | T2, T3 |
| 9.6 | **Obergrenze**: Geburtsgewicht < 1500 g → 5 mmol/kg/d, ab 1500 g → 3 mmol/kg/d; darüber Warnung | Entscheidung 02.10.2026, Werte nach ESPGHAN 2018 | `POTASSIUM` | T4 |
| 9.7 | Bewertet wird nur das parenterale Kalium (inkl. KCl-Zusatz); enterales Kalium wird nicht gerechnet | Technisch, **Offen** (17.6) | `effectiveK` | – |

*Leitlinie (ESPGHAN 2018 Fluid and Electrolytes):* wachsende Frühgeborene 2–5 mmol/kg/d bei < 1500 g
und 1–3 mmol/kg/d bei > 1500 g, Reifgeborene 1,5–3 mmol/kg/d. In der oligurischen Phase kann eine
Verschiebung der Kaliumgabe nötig sein (Risiko nicht-oligurische Hyperkaliämie).

### Säure-Basen-Näherung

| ID | Regel | Status | Code |
|---|---|---|---|
| 9.8 | **Zu Chlorid gibt es keine Meldungen** (gestrichen: „SID-light negativ → CRITICAL“ und „Na:Cl < 1 → Warnung“). Der Säure-Basen-Status wird über die fast tägliche BGA beurteilt; Chlorid und Na + K − Cl werden weiter berechnet und in der Tabelle gezeigt (Test AW1) | Entscheidung 18.11.2026 | `calculate` |

## 9a. Sekundärinfusionen (v3.6.3)

Auswahl in der Oberfläche; die Rate wird in ml/h eingegeben und in ml/kg/d umgerechnet. Das Volumen zählt zur
Gesamtflüssigkeit und verkleinert den PN-Anteil. Werte je 100 ml:

| Lösung | Glukose | Natrium | Chlorid | Kalium | Calcium |
|---|---|---|---|---|---|
| Glucose 5 / 10 / 20 % | 5 / 10 / 20 g | – | – | – | – |
| NaCl 0,45 % | – | 7,7 mmol | 7,7 mmol | – | – |
| NaCl 0,9 % | – | 15,4 mmol | 15,4 mmol | – | – |
| **Sterofundin ISO** | – | 14,5 mmol | 12,7 mmol | 0,4 mmol | 0,25 mmol |

Sterofundin ISO je 1000 ml: Na 145, K 4, Ca 2,5, Mg 1, Cl 127, Acetat 24, Malat 5 mmol, theoretische Osmolarität
309 mOsm/l. Magnesium, Acetat und Malat werden nicht gerechnet.

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 9a.1 | **Sterofundin ISO** ist als Sekundärinfusion wählbar und trägt Natrium, Chlorid, Kalium und Calcium bei | Entscheidung 23.10.2026 | `products.js`, `calculate` Step 3b | AC1–AC9 |
| 9a.2 | **Kalium aus der Sekundärinfusion** zählt zur Kaliumzufuhr und löst damit die kaliumfreien Tage 1–2 und die Obergrenze aus (Regeln 9.5, 9.6) | Entscheidung 23.10.2026 | `effectiveK` | AC6 |
| 9a.3 | **Calcium aus der Sekundärinfusion** zählt zur Gesamtzufuhr, nicht zur PN-Konzentration (die Ausfällungsprüfung betrifft nur den PN-Beutel) | Entscheidung 23.10.2026 | `totalCaMgKg` | AC2 |
| 9a.4 | **Korrektur der Produktdaten:** NaCl 0,9 % hatte 154 statt 15,4 mmol Natrium je 100 ml, NaCl 0,45 % 77 statt 7,7. Die App rechnete bei diesen Lösungen mit zehnfachem Natrium (z. B. 74 statt 7,4 mmol/kg bei 48 ml/kg/d) | Fehlerkorrektur 23.10.2026 | `products.js` | AD1–AD4 |
| 9a.5 | Jede Auswahl der Oberfläche muss in den Produktdaten existieren | Technisch | `index.html`, `products.js` | AC8 |
| 9a.6 | **PN-Beutel und Sekundärinfusion sind getrennt:** Osmolarität und Glukosekonzentration der PN betrachten nur Glukose, Eiweiß, Natrium und Kalium des PN-Beutels, geteilt durch das PN-Volumen. Natrium, Kalium und Glukose der Sekundärinfusion gehen in Gesamtzufuhr, GIR und Energie ein, nicht in die PN-Konzentration. Ohne PN-Inhalte ist die PN-Osmolarität 0 | Fehlerkorrektur 23.10.2026 (Praxisfall: 430 g, Sterofundin 1 ml/h, keine PN) | `calculate` (`pnGlucoseG`, `pnNaMmolKg`, `pnKMmolKg`) | AE1–AE4 |
| 9a.7 | **Die Sekundärlösung selbst** wird bei peripherem Zugang gegen 900 mOsm/l geprüft (Faustformel Glukose g/l × 5 + (Na + K) mmol/l × 2). Glucose 20 % peripher: CRITICAL, Glucose 10 % und Sterofundin: keine Meldung | Entscheidung 23.10.2026 | `secondaryOsmolarity` | AE5 |
| 9a.8 | **Ursachenzeile:** Bleiben bei eingetragenen PN-Inhalten weniger als 50 ml/kg/d PN-Volumen frei (TFI − enteral − Sekundärinfusion − Träger − Lipide), nennen die CRITICAL-Meldungen zu Osmolarität, Glukosekonzentration, Ausfällung und Lipid-Volumen diese Ursache. Die Meldung bleibt bestehen, die Eingaben passen dann nicht zusammen | Entscheidung 23.10.2026 | `pnVolumenUrsache` | AE6, AE7 |
| 9a.9 | **Auswahl „Keine parenterale Ernährung“** (Infusionslösung): GIR, Aminosäuren, Calcium, Phosphat, Natrium und Kalium werden von der App auf 0 gesetzt und gesperrt; **Lipide bleiben unabhängig einstellbar** (manche Kinder erhalten Lipide i. v. ohne PN-Lösung, Korrektur 23.10.2026), ein Hinweis erklärt das. Bei anderer Auswahl (oder Vorlage) kehren die bisherigen Werte zurück bzw. werden verworfen. Der Rechenkern erhält `selectedSolution: none` mit Nullen | Entscheidung 23.10.2026 (Neonatologe: „selbst leeren“) | `index.html` (`applyNoPN`, `discardNoPN`) | AF1–AF6 |

## 10. Calcium, Phosphat, Eiweiß-Verhältnisse

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 10.1 | **Ca:P-Verhältnis wird nicht mehr bewertet** — keine Warnung, kein Fazit, kein Zielbereich. Der Wert wird weiter berechnet und angezeigt. Grund: Calcium und Phosphat werden dienstags im Urin bestimmt und die Phosphat-Substitution daran angepasst | Entscheidung 02.10.2026 | `calculate` Step 9 | C3 |
| 10.2 | **P:AA-Verhältnis wird nicht mehr bewertet** — keine Warnung, kein Fazit. Der Wert wird weiter berechnet und angezeigt. Grund: Phosphat wird über Urin und Labor gesteuert, alle Hauslösungen liegen bei 0,5–0,77 mmol/g und lösten die Warnung ständig aus | Entscheidung 20.10.2026 | `calculate` | C4 |
| 10.3 | Energie je g Protein (NPC/P): unter 20 → Warnung „Protein wird energetisch verwertet“, **nur bei laufender PN** (Energie i. v. größer 0). **Keine Obergrenze mehr** (früher „Verfettungsrisiko“ über 40). Der Wert bleibt immer sichtbar. Begründung: kein belegter Schwellenwert (die ESPGHAN/ESPEN/ESPR/CSPEN-Gruppe nennt das optimale Energie/Eiweiß-Verhältnis bei Frühgeborenen ausdrücklich als offen, Johnson 2022, doi:10.1038/s41390-021-01670-9); Muttermilch allein liegt bei 50–60 kcal/g; die implizierte Maßnahme (Energie senken) widerspricht der Datenlage, nach der niedrige Energie- und Eiweißzufuhr mit höherer Fettmasse einhergehen (Lingwood 2020, doi:10.1017/S000711451900343X; Cardoso 2023, doi:10.3390/nu15061533). Echte Überversorgung melden weiter Energie-Zielbereich, Lipid-Maximum, Lipid-Anteil an NPC und Triglyzeride. Untergrenze: Huston 2025 (doi:10.1177/19345798251318605), niedriges NPC:AA mit höherem Harnstoff | Entscheidung 23.10.2026 nach Literaturrecherche | `calculate`, `generateClinicalAssessment`, Tooltip | AG1–AG5 |
| 10.4 | Ausfällung in der PN: Ca + P > 72 mmol/l → CRITICAL; > 55 → Warnung | Haus | `calculate` | – |
| 10.5 | **Lipid-Anteil an der Nicht-Eiweiß-Energie (NPC)**: Die Empfehlung 25–50 % gilt laut Zusammenfassung der ESPGHAN/ESPEN/ESPR/CSPEN-Leitlinie 2018 (Lipide, Lapillonne et al., doi:10.1016/j.clnu.2018.06.946; nur die Zusammenfassung war einsehbar, nicht der Volltext) für **vollständig parenteral ernährte** Patienten. Deshalb: Bezug auf die Gesamtenergie (parenteral + enteral), Regel **nur bis zur trophischen Ernährung** (enteral unter 25 ml/kg/d, wie Phase „trophisch“) und nur bei PN-Energie. Unter 25 % → Warnung (Mangel an essentiellen Fettsäuren), über 50 % → Warnung (Glucose-Anteil erhöhen). **Ab 25 ml/kg/d enteral gibt es keine Anteilsregel** (Milch liefert selbst etwa die Hälfte als Fett); dann gelten nur Lipid-Maximum und Triglyzerid-Prüfung. Die reinen PN-Werte (`npcLipidPercent`, `npcGlucosePercent`) bleiben im Rechenkern erhalten, die Anzeige nutzt die Gesamtwerte (`npcLipidPercentTotal`, `npcGlucosePercentTotal`, `npcTotalAll`). Anlass: Sterofundin 1 ml/h + Muttermilch + Lipide i. v. meldete „Lipid-Anteil 100 % > 50 %“ | Entscheidung 23.10.2026 (Neonatologe: Bezug Gesamtenergie; Leitlinie: vollständige PN) | `calculate`, Stationstabelle, Tooltip | AH1–AH7, C5 |
| 10.6 | ~~Triglyzerid-Kontrollhinweis (Lipide i. v. über 3 g/kg/d, bei Geburtsgewicht bis 1000 g ab 2 g/kg/d)~~ **entfällt (18.11.2026):** Triglyzeride werden selten bestimmt, es gibt kein Eingabefeld mehr, und bei überwiegend dystrophen Kindern ist das nicht die vordringliche Sorge. Die Lipid-Obergrenze 4 g/kg/d (7.2) bleibt CRITICAL | Entscheidung 18.11.2026 (vorher v3.6.11) | `calculate` | AI1–AI5, AY3 |
| 10.7 | **Lipide brauchen Volumen:** Lässt die Gesamtflüssigkeit (Gesamtflüssigkeit − Milch − Sekundärinfusion − Träger − Mikro) gar kein Volumen frei, werden eingetragene Lipide **nicht gerechnet** (weder Energie noch Summen, Lipid-Volumen 0) und die App meldet einen Hinweis mit dem benötigten Volumen in ml/kg/d. Reicht das Volumen nur teilweise, bleibt CRITICAL „Lipid-Volumen übersteigt parenterale Kapazität“. Gleiches Prinzip wie bei den übrigen PN-Feldern ohne PN-Volumen. Anlass: 800 g, rein enteral, stehengebliebener Lipid-Standardwert 1 g/kg/d zählte still 9 kcal/kg/d zur Energie (117,5 statt 108,5 kcal/kg/d). Kinder mit Lipiden ohne PN-Lösung geben das Lipid-Volumen in der Gesamtflüssigkeit an, dann zählen die Lipide unverändert | Fehlerkorrektur 23.10.2026 | `calculate` (`lipidsNoRoom`) | AJ2–AJ4 |
| 10.8 | **Enterales Volumen wird in ml/kg/d eingegeben.** Unter dem Feld zeigt die App die Umrechnung: Tagesmenge in ml, Menge je Mahlzeit und das Rechengewicht (vor Tag 11 das größere von Geburts- und aktuellem Gewicht, danach das aktuelle). Anlass: 12 × 12 ml bei 800 g sind 180 ml/kg/d; eingegeben wurden 144 (die Tagesmenge in ml), die App rechnete richtig, aber mit 144 ml/kg/d (9,6 ml je Mahlzeit) | Entscheidung 31.10.2026 | `index.html` (`enteral-converted`), `results.calculationWeightG` | AJ1, AJ5, AJ6 |
| 10.9 | **Mengen in anderer Einheit eingeben:** Gesamtflüssigkeit (ml/kg/d, ml/Tag, ml/h), enterale Ernährung (ml/kg/d, **ml je Mahlzeit**, ml/Tag) und Spülflüssigkeit (ml/kg/d, ml/h, ml/Tag) haben eine Einheiten-Auswahl, Standard ml/kg/d. Die Oberfläche rechnet mit `getCalculationWeightG` und `volumeToMlKg` des Rechenkerns in ml/kg/d um (ml je Mahlzeit × Mahlzeiten pro Tag ÷ Rechengewicht); `calculate()` erhält weiter ml/kg/d, die harten Grenzen (Invariante 3, z. B. Gesamtflüssigkeit über 400 ml/kg/d) gelten damit für den **umgerechneten** Wert. Unter den Feldern steht die Umrechnung (ml/kg/d, ml/d, ml/h, ml je Mahlzeit, Rechengewicht). Ohne Gewicht keine Umrechnung. Die Sekundärinfusion (ml/h) rechnet jetzt mit dem Rechengewicht statt mit dem aktuellen Gewicht (vorher mit Ersatzwert 1000 g, wenn das aktuelle Gewicht fehlte; bei Geburtsgewicht über aktuellem Gewicht vor Tag 11 wurde die Menge um bis zu das Verhältnis der Gewichte überschätzt) | Entscheidung 31.10.2026 (Neonatologe: Mengen direkt eintragen) | `calculator.js` (`getCalculationWeightG`, `volumeToMlKg`), `index.html` (`input-*-unit`) | AK1–AK10 |
| 10.10 | **FM85 und Eiweiß-Zusatz aus der Verordnung:** FM85 kann als % (Standard), als **ml 50-%-Lösung je Mahlzeit** oder als g Pulver je Mahlzeit eingegeben werden, der Eiweiß-Zusatz zusätzlich als g Aptamil-Eiweiß+-Pulver je Mahlzeit oder ml Eiweißlösung je Mahlzeit (neben g/100 ml und g/kg/d). Die Konzentration ergibt sich aus dem Nahrungsvolumen je Mahlzeit (`fm85PercentFromDose`, `proteinAddPer100mlFromDose`); `calculate()` erhält weiter % bzw. g/100 ml, die Grenzen (z. B. FM85 6 %) gelten für den umgerechneten Wert. Unter den Feldern steht die Umrechnung, die Zubereitungs-Kachel nennt FM85 zusätzlich in ml 50-%-Lösung je Mahlzeit und pro Tag (Gegenprobe Verordnung: 0,24 ml je 12 ml, 2,88 ml/d), die Energie je 100 ml und den **Spielraum bis zur Eiweiß-Obergrenze** (4,5 g/kg/d minus aktuelle Gesamtzufuhr) als g/kg/d, als zusätzliche g Eiweiß je 100 ml und als zusätzliche FM85-Prozent. Vorlagen stellen % und g/100 ml zurück | Entscheidung 31.10.2026 (Neonatologe: Verordnung zeigt nur Mengen je Mahlzeit) | `calculator.js` (`FM85_SOLUTION`, `preparation`), `index.html` (`input-fm85-unit`) | AL1–AL11, V5 |
| 10.11 | **Aus dem Stations-Excel (01.11.2026, Punkte 17.16–17.22) ist nur Neocate übernommen:** 67 kcal, 1,8 g Eiweiß, 3,4 g Fett, 7,2 g Kohlenhydrate je 100 ml, in der Auswahl mit dem Zusatz „(Stations-Excel)“, nicht an der Packung geprüft, Natrium und Mineralstoffe nicht hinterlegt (zählen 0). Auf Anweisung des Neonatologen **nicht** übernommen: Aptamil HA Pre, Aptamil AR, Primergen, Frühkarotten, die Einheit „g Pulver je 100 ml“ und die Mineralstoff-Korrekturen (Muttermilch-Phosphor 15,5 statt 32 mg, Beba FG 1 Calcium 116 und Phosphor 77 mg); sie bleiben als offene Punkte 17.18 bis 17.22 stehen | Entscheidung 01.11.2026 („nur Neocate“) | `products.js`, `_enteralDensity`, `index.html` | AM1–AM4 |
| 10.12 | **Keine Anreicherungs-Empfehlung bei erreichter Energieobergrenze:** Liegt die Energie bei **rein enteraler Ernährung** (keine parenterale Energie) ab Lebenstag 4 an oder über der Obergrenze des Zielbereichs (ab Tag 4: 140 kcal/kg/d), entfallen die Empfehlungen zu mehr Anreicherung: „vorrangig Anreicherung statt Volumen steigern“ (stattdessen der Satz „Die Energie liegt bereits an der Obergrenze … keine weitere Anreicherung“), „FM85 Start-Kriterium“, „Fortifizierung (FM85) empfohlen“, „Monat 2+ … Fortifizierung auf 4 % empfohlen“, das Fazit „FM85-Fortifizierung starten“ und der Zusatz „Fortifizierung prüfen“ bei Wachstumsstagnation. Läuft noch PN, bleiben die Empfehlungen (die PN-Energie sinkt beim Ausschleichen). Die Warnung „Energie über Zielbereich“ bleibt. Anlass: Kind mit 195 ml/kg/d, FM85 1 %, 149 kcal/kg/d bekam gleichzeitig „Anreicherung steigern“ und „Überernährung prüfen“ | Entscheidung 01.11.2026 | `_energyAtLimit`, Hinweise im Rechenkern | AN1–AN6 |
| 10.13 | **Haken „Nur enteral (keine Infusion)“:** Gesamtflüssigkeit = enterale Menge (ml/kg/d, nach Umrechnung der gewählten Einheit), Infusionslösung „Keine parenterale Ernährung“, **Lipide, Spülflüssigkeit, Sekundärinfusion, NaCl- und KCl-Zusatz auf 0**; die Felder sind gesperrt. Beim Abwählen kehren die bisherigen Werte zurück, eine Vorlage verwirft den Haken. Gedacht für Kinder ohne jede Infusion; Kinder mit Lipiden ohne PN-Lösung wählen den Haken nicht. Außerdem nehmen die Mengenfelder Gesamtflüssigkeit, enteral und Spülflüssigkeit jetzt Dezimalwerte an (Schrittweite `any`; vorher 1, sodass z. B. 0,5 ml je Mahlzeit als ungültig galt) | Entscheidung 01.11.2026 (Neonatologe: „Haken einbauen, Lipide dabei auf 0“) | `index.html` (`applyEnteralOnly`, `updateCalculations`) | AO1–AO7 |
| 10.5 | Ab Tag 14 bei enteral ≥ 100 ml/kg/d: Calcium gesamt < 120 oder Phosphat gesamt < 60 mg/kg/d → Hinweis (Osteopenie) | Leitlinie, **Offen** (17.2) | `calculate` | – |
| 10.5a | **Calcium und Phosphat werden in mmol/kg/d eingegeben und angezeigt** (manuelle Mischinfusion; Ca 40,08 mg/mmol, P 30,97 mg/mmol). Unter dem Feld steht der Wert in mg/kg/d; Tabelle, PDF, enterale Werte und Meldungen nennen mmol. Früher gespeicherte mg-Werte werden beim Laden umgerechnet. Eingabegrenzen unverändert: Ca 200 mg = 5 mmol, P 150 mg = 4,8 mmol/kg/d. Die Tabellenzeilen heißen „aus der PN-Lösung“ (vorher fälschlich „gesamt“). Der Rechenkern erhält weiter mg/kg/d | Vorgabe des Neonatologen 27.12.2026 | `index.html` (`mmolToMg`), `calculate` | BB1–BB3 |
| 10.5b | **Natrium aus Natrium-Glycerophosphat:** Bei der manuellen Mischinfusion zählt je mmol Phosphat 2 mmol Natrium mit; das Feld „Natrium als NaCl“ enthält nur das NaCl. Unter dem Feld steht die Summe. Bei Hauslösungen gilt das Natrium der Rezeptur, dort wird nichts addiert | Stations-Verordnungstabelle 09/2023 (Zelle Y12), bestätigt vom Neonatologen 28.12.2026 | `NA_PER_MMOL_GLYCEROPHOSPHATE`, `manualSodium` | BC1–BC4 |

## 11. Enterale Ernährung

### 11.1 Zielvolumen und Aufbau

| Klasse | Kriterium (unreifere Einstufung gewinnt) | Ziel ml/kg/d | Aufbau Start / Schritt |
|---|---|---|---|
| ELBW | ≤ 1000 g | 160–180 | 10 / 15 |
| VLBW | ≤ 1500 g oder < 32 SSW | 160–180 | 15 / 20 |
| spät-frühgeboren | 32–36 SSW | 150–170 | 20 / 25 |
| reif | ≥ 37 SSW | 130–160 | 20 / 25 |

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 11.1 | Tagesziel des Aufbaus = Start + (Tag − 1) × Schritt, gedeckelt am Zielmaximum | Haus (DGPM/GNPI, SIFT) | `enteralRamp` | N1–N10 |
| 11.2 | Zielmaximum = Minimum aus Basisziel, Beatmungs-Cap, Protein-Obergrenze, Energie-Obergrenze | Entscheidung (v3.2) | `getTargets` | O1–O6 |
| 11.3 | **Energie-Obergrenze nur ab Lebenstag 4.** An Tag 1–3 war sie die PN-Tagesgrenze und lieferte „Ziel 80–80“ | Entscheidung 02.10.2026 | `getTargets` | T5, T6, O3 |
| 11.4 | Phasen: keine / trophisch (< 25) / Aufbau (< Zielminimum) / voll / pausiert | Leitlinie | `calculate` | N* |
| 11.5 | Steigerungshinweis ab 10 ml/kg/d Lücke zum Tageskorridor, **immer** mit Toleranz-Vorbehalt; nie ein Stopp | Entscheidung | `calculate` | N7 |
| 11.6 | Ampel bewertet den Tageskorridor: grün ab erreicht, gelb bis 2 versäumte Schritte, darüber rot | Entscheidung (v3.2) | `comparisons.enteral` | O11–O13 |
| 11.7 | **Nahrungspause** (Grund aus fester Liste: NEC-Verdacht, instabil, peri-OP, sonstiges) unterdrückt Aufbau-Hinweise, Ampel neutral | Entscheidung (v3.2) | `feedingPaused` | O7–O10 |
| 11.8 | Vollnahrung erreicht und noch PN → Erinnerung „Beendigung der PN prüfen“ | Haus | `calculate` | N* |

### 11.2 Anreicherung (FM85) und Supplemente

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 11.9 | **FM85 wirkt nur auf Muttermilch, Zusammensetzung nach Packung** (je 100 g Pulver: 435 kcal, 35,5 g Eiweiß, 18,1 g Fett, 32,4 g Kohlenhydrate, 918 mg Natrium, 1890 mg Calcium, 1095 mg Phosphor). Je 1 % (= 1 g auf 100 ml; 4 % = 1 g auf 25 ml): +0,355 g Eiweiß, +4,35 kcal, +0,181 g Fett, +0,324 g Kohlenhydrate, +9,18 mg Na, +18,9 mg Ca, +10,95 mg P je 100 ml. Vorher 0,4675 g Eiweiß und 3,5 kcal je 1 %, was das Eiweiß um rund 30 % zu hoch und die Energie zu niedrig rechnete | Entscheidung 20.10.2026 (Packungsangabe) | `FM85_PER_PERCENT`, `products.js` | AB1–AB4, Q14–Q21 |
| 11.10 | Basis EBM je 100 ml: 71 kcal, 1,13 g Protein, 4,03 g Fett, 7,0 g KH, 7 mg Na, 28 mg Ca, 32 mg P | Haus | `calculate`, `products.js` | – |
| 11.11 | **Bei Formelnahrung wird ein stehendes FM85-Feld ignoriert**, die Zubereitung zeigt 0 g, ein Hinweis erscheint | Entscheidung 01.10.2026 | `fm85Ignoriert` | S7, S7b |
| 11.12 | **FM85 frühestens ab 100 ml/kg/d enteral.** FM85-Empfehlungen (Start-Kriterium ab 100 ml/kg/d, Titrationsplan auf 4 %, Fazit-Zeile, Hinweis ab Tag 28) nur bei **Geburtsgewicht < 1800 g**. Die frühere Erinnerung „empfohlen ab 50 ml/kg/d“ ist entfallen | Entscheidung 02.10.2026 (Geltungsbereich ESPGHAN 2022) und 17.11.2026 (Start ab 100) | `FORTIFIER.maxBirthWeight`, `calculate` | T7, T8, AU3 |
| 11.13 | FM85 bei enteral < 100 ml/kg/d → Hinweis; Voraussetzungs-Erinnerung (stabiles Abdomen, > 5–7 Tage toleriert) | Haus | `calculate` | – |
| 11.14 | Zielkonzentration wird eingegeben (g Eiweiß/100 ml, FM85 in 0,5-%-Schritten); Aptamil Eiweiß+: 82,1 g Protein je 100 g Pulver, 338 kcal; Zielkonzentration hat Vorrang | Entscheidung (v3.4) | `calculate` | Q15–Q19 |
| 11.14a | **Eiweißlösung der Station: 1 g Eiweiß = 1 ml.** Die Zubereitung nennt das Zusatz-Eiweiß in g und das Volumen der Lösung je Mahlzeit und pro Tag. Die Zeile „Nahrung: … ml je Mahlzeit“ meint die Milchmenge, nicht das Eiweiß. Das Pulver bleibt als zweite Zeile | Entscheidung 20.10.2026 | `PROTEIN_SOLUTION`, `results.preparation` | U1–U3 |
| 11.14b | **Eiweiß-Zusatz in zwei Einheiten** über eine Auswahl am Eingabefeld: **g/100 ml** (Hauptform, die Station steigert in der Regel bis 2 g/100 ml) oder **g Eiweiß/kg/d**. Vorrang: g/100 ml, dann g/kg/d, dann direkte Pulvereingabe. Grenzen: g/100 ml 0–3, g/kg/d 0–5. Zusatz ohne enterale Nahrung → Hinweis | Entscheidung 20.10.2026 | `proteinAddGKg`, `proteinAddPer100ml` | V1–V5, Q16–Q19 |
| 11.14c | **Der Hinweis zur noch möglichen FM85-Stufe bzw. zum möglichen Eiweiß-Zusatz zieht die Aminosäuren der Infusion ab** (enteral erlaubt = 4,5 − Aminosäuren i. v.). Vorher wurde mit der vollen Obergrenze gerechnet („FM85 höchstens 17,5 % möglich“) | Fehlerkorrektur 17.11.2026 | `calculate` Step 12 | AT16 |
| 11.15 | Liquigen: 4,5 kcal/ml, 0,5 g Fett/ml. Supplement-Volumen erhöht die Gesamtflüssigkeit **nicht** | Haus | `calculate` Step 7b | N15–N20 |
| 11.16 | Harnstoff < 3 mmol/l bei enteral ≥ 100 → Hinweis (Eiweißmangel); > 8 mmol/l → Hinweis (Eiweiß prüfen) | Haus, **Offen** (17.4) | `calculate` | – |
| 11.17 | Wachstumsrate = (Gewicht − Vortag) / Gewicht × 1000 g/kg/d; ab Tag 28 unter 15 → Hinweis (Bezeichnung „Wachstumsrate“) | Leitlinie | `calculateGrowthVelocity` | E1 |

*Leitlinie (ESPGHAN 2022, < 1800 g):* Energie 115–140 kcal/kg/d, darüber nur bei zu geringem Wachstum
und höchstens 160. Multikomponenten-Fortifier ab 40–100 ml/kg/d enteral. Harnstoff > 5,7 mmol/l ohne
Volumen- oder Nierenproblem: Eiweißzufuhr senken erwägen.

## 12. Erinnerungen

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 12.1 | **Vitamin D und Proprems**, sobald die Einzelmahlzeit **≥ 3 ml** beträgt. Die absolute Grenze bleibt bewusst so; der Text nennt die Grenze und die aktuelle Menge je Mahlzeit | Entscheidung 02.10.2026, bestätigt 27.12.2026 | `calculate` Step 11 | F4, BB4 |
| 12.2 | **FG-Mix 7,5 % über Lebenstag 2 hinaus** (ab Tag 3): Erinnerung „Wechsel auf Basislösung FG (enthält Natrium, Kalium und Phosphat)“ und Hinweis „kein Phosphat, kein Kalium: Serum-Phosphat und Kalium kontrollieren“. Hausstandard: Alle Frühgeborenen wechseln ab Lebenstag 3 vom FG-Mix auf die Basislösung FG | Entscheidung 17.11. und 18.11.2026 | `calculate` | F6, AU4 |
| 12.3 | Triglyzeride 200–250: Lipid-Reduktion erwägen | Haus | `calculate` | – |

## 13. Gewicht, Perzentilen, SGA

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 13.1 | Physiologischer Verlust rund 3 %/Tag, kumulativ 7–15 %; Rückkehr zum Geburtsgewicht bis Tag 14 | Haus, **Quelle fehlt** (vorher „Leitlinie“ ohne Beleg, QUELLEN.md) | `WEIGHT_COURSE` | Q8–Q12 |
| 13.2 | Tag 3–7, Verlust < 2 % und TFI am oberen Zielrand → Hinweis (Überwässerung, PDA) | Haus | `calculate` | Q8–Q12 |
| 13.3 | Verlust > 15 % → Warnung; nach Tag 14 Geburtsgewicht nicht erreicht → Hinweis | Haus | `calculate` | Q8–Q12 |
| 13.4 | Gewichtsregeln laufen nur, wenn ein aktuelles Gewicht eingegeben wurde | Entscheidung (v3.4) | `calculate` | Q12 |
| 13.5 | **Gewichtsperzentile** nach Fenton gegen das **korrigierte** Gestationsalter (SSW + Lebenswochen) | Entscheidung 01.10.2026 | `calculate` Step 0 | S6 |
| 13.6 | Fenton-Tabelle **männlich** für alle (kein Geschlechtsfeld); die weibliche Tabelle liegt rund 5 % niedriger | Haus, **Offen** (17.7) | `calculate` | – |
| 13.7 | **SGA**: Geburtsgewicht unter der **10. Perzentile** beim Gestationsalter bei Geburt → Hinweis; unter der **3.** → „schwer“. Der Hinweis nennt Hypoglykämie-, Phosphat- und Kaliumrisiko; kein Eingriff in Zielwerte | Entscheidung 02.10.2026 | `SGA` | T11, T12 |
| 13.11 | **Bereich „Anthropometrie & Labor“ entfällt** (Länge, Kopfumfang, Triglyzeride; mit ihm die Z-Scores für Länge und Kopfumfang in der Tabelle). Im Alltag nicht genutzt, die App soll überschaubar bleiben. Die Gewichtsperzentile (13.5) bleibt | Entscheidung 18.11.2026 | `index.html` | AY1 |
| 13.8 | **Vortagsgewicht ist optional.** Es kommt aus dem Feld „Gewicht gestern“ (hat Vorrang, gilt nur für den Lebenstag der Eingabe) oder aus dem Verlauf desselben Kindes. Fehlt es, wird keine Wachstumsrate berechnet; die App bricht nicht mehr mit „previousWeight: NaN“ ab | Fehlerkorrektur 17.11.2026, Wunsch des Neonatologen | `updateCalculations` | AT6, AT7 |
| 13.9 | **Plausibilität des Vortagsgewichts:** Weicht es um mehr als **15 %** vom aktuellen Gewicht ab, wird keine Wachstumsrate berechnet und eine Warnung ausgegeben (anderes Kind oder Tippfehler). 15 % an einem Tag sind nicht möglich (physiologisch rund 3 %/Tag, Regel 13.1) | Technisch, Vorschlag aus der Prüfung 17.11.2026 | `WEIGHT_COURSE.maxDailyChangePercent`, `calculate` Step 0b | AT11 |
| 13.10 | **Der Verlauf gehört zu einem Kind.** Jeder berechnete Tag trägt das Geburtsgewicht als Kennung; Tage mit anderer Kennung werden für Vortagsgewicht, Energiedefizit, Natrium-Trend und Verlaufskurven nicht verwendet. Der Knopf „Neues Kind“ bei den Patientendaten leert Eingaben und Verlauf | Fehlerkorrektur 17.11.2026 | `childHistory`, `btn-new-child` | AT10, AT18 |

## 14. Beurteilung, Ampeln, Fazit

| ID | Regel | Status | Code |
|---|---|---|---|
| 14.1 | Ampel je Größe: grün im Ziel, gelb bis 10 % der Spannbreite daneben, sonst rot | Haus | `checkStatus` |
| 14.2 | Beurteilung **kritisch**, wenn mindestens ein CRITICAL oder ein Sicherheitslimit gerissen ist; **Aufmerksamkeit**, wenn andere Warnungen oder eine Ampel nicht grün; sonst stabil | Haus | `generateClinicalAssessment` |
| 14.3 | Höchstens 5 Aussagen, kritische zuerst (zwei) | Haus | `generateClinicalAssessment` |
| 14.4 | **Fazit enthält alle CRITICAL-Befunde** (GIR, Osmolarität, Triglyzeride, Hypoglykämie, Kristallgefahr, SID). „Keine Korrekturen erforderlich“ steht nur bei leerer Befundliste. Bei Hypertriglyzeridämie keine Zeile „Energie steigern“ | Entscheidung 01.10.2026 | `calculate` Step 16 (S4, S5) |
| 14.5 | Plausibilitäts-Flags: TFI < 30 oder > 300; Protein > 6; Lipide > 5; Gewicht < 200 oder > 6000 g | Technisch | `calculate` |
| 14.6 | **Die Zusammenfassung nennt die Abweichungen beim Namen** (z. B. „Eiweiß unter Ziel (1,7, Ziel 2,5–3)“) und die Zahl der Meldungen. Vorher „2 Optimierungspunkte — siehe Befunde“, auch wenn die Befundliste leer war | Fehlerkorrektur 17.11.2026 | `generateClinicalAssessment` |
| 14.7 | **Nach einem Eingabefehler sind die Ergebnisse als nicht aktuell gekennzeichnet:** ausgegraut, nicht bedienbar, mit Hinweiszeile; Quick-View zeigt „–“, der Doku-Text ist leer (Tests AT9) | Fehlerkorrektur 17.11.2026 | `markResultsStale` |
| 14.8 | **Doku-Text:** „AS“ nennt die Aminosäuren der Infusion; „Eiweiß gesamt“ steht immer, getrennt nach Infusion und enteral; FM85 und Eiweiß-Zusatz mit Menge je Mahlzeit; Lipide i. v. nur, wenn sie laufen; Volumen ohne Glukose und Aminosäuren heißt „Infusion … ohne eingetragenen Inhalt“ (Tests AT12, AT13) | Fehlerkorrektur 17.11.2026 | `generateDocumentationString` |
| 14.9 | Haken werden als angehakt/nicht angehakt gespeichert; die **Nahrungspause bleibt nach dem Neuladen** gesetzt (Test AT8); ebenso die Haken unter „Mikronährstoffe“ (v3.6.35, Test BE1). Ausnahme: „Nur enteral“ wird bewusst nicht gespeichert (AO6) | Fehlerkorrektur 17.11.2026 | `index.html` (Speichern/Laden) |
| 14.9a | Lädt die Rechenbibliothek nicht (offline, Netzwerksperre), nennt der Banner das und es wird nicht gerechnet. Ausgeblendete Meldungen bleiben auch ohne externes Stylesheet ausgeblendet. Der Doku-Text enthält kein Chlorid und keine SID mehr (bei manueller Eingabe stand dort „Cl 0.0“); Tests BE3–BE5 | Fehlerkorrektur 28.12.2026 | `index.html`, `generateDocumentationString` |
| 14.10 | **Die Karte „7-Tage-Trend“ ist entfallen** (es wird kein Verlauf über 7 Tage erhoben; die App soll überschaubar bleiben). Eine Natrium-Meldung ab fester Schwelle wird nicht eingeführt (BGA fast täglich) (Test AW2) | Entscheidung 18.11.2026 | `index.html` |
| 14.11 | **Die Tabelle aller Werte („Alle Werte im Einzelnen“, früher „Ergebnis-Zusammenfassung“) ist zugeklappt** und wird bei Bedarf aufgeklappt; die Wahl wird je Gerät gemerkt. Das Wesentliche steht in der klinischen Beurteilung. Die Sicherheits-Anzeige in der Kopfzeile bleibt sichtbar (Test AW4) | Entscheidung 18.11.2026 | `index.html` (`btn-toggle-results`) |
| 14.12 | **Der Energiedefizit-Index entfällt in der Oberfläche** (Kachel und Hinweis „Kumulatives Energiedefizit“): Es wird kein Verlauf über mehrere Tage erhoben. Energiewerte je Tag werden nicht mehr gespeichert und nicht an den Rechenkern gegeben; die Rechenfunktion bleibt im Kern (Regel 15.1 ruht). Der Natrium-Trend über 48 h (9.3) bleibt (Tests M4, M5, AX1) | Entscheidung 18.11.2026 | `index.html` |

## 15. Vorhersagehinweise (nur Hinweis, nie Sperre)

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 15.1 | Kumuliertes Energiedefizit > 150 kcal/kg über ≥ 3 Tage → Hinweis | Haus; Konzept Embleton 2001, **die Schwelle steht dort nicht** (QUELLEN.md) | `_analyzeEnergyGap`, `calculateEnergyGapIndex` | K1–K5, I* |
| 15.2 | Natrium-Trend siehe 9.3 (entfällt in der Oberfläche) | Entscheidung 18.11.2026 | `_analyzeSodiumTrend` | I*, AY2 |

## 16. Versorgungsphasen

Phase A Tag 1–7 (Übergang), Phase B Tag 8–28 (Aufbau), Phase C ab Tag 29 (Konsolidierung). Haus.

---

## 16a. Darstellung und Priorisierung von Meldungen (v3.6)

Ziel: wenige, eindeutige Signale statt vieler gleichfarbiger Zeilen (Alarmmüdigkeit). Alle Meldungen
bleiben im vollen Wortlaut erhalten; es wird nur gestaffelt, nie unterdrückt.

| ID | Regel | Status | Code | Test |
|---|---|---|---|---|
| 16a.1 | **Vier Stufen:** kritisch (`CRITICAL:`), Warnung (`Warnung:`), Hinweis (`Hinweis:` und alles Übrige), Erinnerung (💡). Die Stufe ergibt sich aus dem **Präfix des Meldungstextes**; neue Meldungen müssen mit einem dieser Präfixe beginnen | Entscheidung 20.10.2026 | `_buildAlerts` | Y2 |
| 16a.2 | **Kritisch ist immer vollständig sichtbar**, nie eingeklappt, mit `role="alert"` | Entscheidung 20.10.2026 | `renderFindings` | Z1 |
| 16a.3 | **Warnungen:** die ersten 3 sichtbar, weitere unter „n weitere Warnungen“. Hinweise und Erinnerungen eingeklappt, je Zeile aufklappbar | Entscheidung 20.10.2026 | `renderFindings` | Z2, Z3 |
| 16a.4 | Reihenfolge: Stufe, dann Bereich (Wachstum, Glukose & PN, Elektrolyte, Enteral, Flüssigkeit, Eiweiß & Energie) | Haus | `_buildAlerts` | Y2 |
| 16a.5 | Eine Stufe ist immer an **Symbol, Text und Farbe** erkennbar (⛔ kritisch, ⚠ Warnung, ℹ Hinweis), nie nur an der Farbe | Entscheidung 20.10.2026 | CSS `.f-*` | Z6 |
| 16a.6 | Zähler oben nennen die Anzahl je Stufe; gibt es keine Befunde, steht „✓ Keine Befunde“ | Entscheidung 20.10.2026 | `renderFindings` | Z2 |
| 16a.7 | **Nächste Schritte** (bisher „Klinisches Fazit“): höchstens 3 Handlungen, ohne Wiederholung der kritischen Meldungen | Entscheidung 20.10.2026 | `renderFindings` | Z4 |
| 16a.8 | Ein Satz wird in Titel (bis zum ersten Gedankenstrich oder Satzende) und Detail zerlegt; der Bereich folgt dem **Titel**, eindeutige Leitbegriffe (z. B. Hypernatriämie) gelten über den ganzen Text | Entscheidung 20.10.2026 | `_buildAlerts` | Y4–Y6 |
| 16a.9 | Der Toleranz-Vorbehalt beim Steigerungshinweis bleibt im vollen Wortlaut erhalten, auch wenn die Zeile eingeklappt ist | Entscheidung (v3.1) | `_buildAlerts` | Y7, N7 |
| 16a.10 | Entfallen sind die getrennten Listen (Warnliste, Erinnerungsbox, Empfehlungsbox, Fazit-Karte) und die Bullets der Beurteilung. Alles steht in einem Bereich der Beurteilungskarte | Entscheidung 20.10.2026 | `index.html` | Z5 |
| 16a.11 | „Im Ziel“-Zeile ersetzt die einzelnen grünen Positiv-Meldungen | Entscheidung 20.10.2026 | `renderFindings` | – |
| 16a.12 | Nur in der Oberfläche berechnet: Wachstumsrate > 30 g/kg/d → kritisch (Ödem, Plausibilität). Beeinflusst `isSafe` nicht | Haus | `renderFindings` | – |
| 16a.13 | Lipid- und Triglyzerid-Meldungen gehören zum Bereich „Eiweiß & Energie“ (vorher wegen einzelner Wörter bei „Wachstum“ bzw. „Enteral“); Mengen in Meldungen sind auf eine Nachkommastelle gerundet | Fehlerkorrektur 17.11.2026 | `_buildAlerts`, `calculate` | AT15, AT17 |

## 17. Offene Punkte (brauchen eine Entscheidung)

| Nr. | Punkt | Stand |
|---|---|---|
| 17.1 | ~~P:AA-Warnung~~ | **entschieden 20.10.2026: entfällt** (siehe 10.2) |
| 17.2 | **Osteopenie-Hinweise (10.5)**: Calcium und Phosphat steuern Sie über den Urin am Dienstag. Sollen die Zufuhr-Hinweise entfallen? | offen |
| 17.3 | **Rechengewicht (3.1)**: Tag-10-Sprung. Immer aktuelles Gewicht, oder Geburtsgewicht bis es wieder erreicht ist? | offen |
| 17.4 | **Harnstoff (11.16)**: Haus-Grenze > 8 mmol/l, ESPGHAN 2022 nennt > 5,7 mmol/l als Anlass, die Proteinzufuhr zu senken | offen |
| 17.5 | **Protein-Ziel und Aufbau (6.4)** (Tag 1 entschärft durch 6.1, Entscheidung 28.12.2026): Soll die Protein-Ampel erst gelten, wenn enteral aufgebaut wird? Die Regel „Protein erst beim enteralen Aufbau“ ist in den Projektdokumenten nicht auffindbar | Passage aus dem Protokoll nötig |
| 17.6 | **Kalium-Schwere (9.5, 9.6)**: aktuell Warnung. Soll es CRITICAL sein? Soll enterales Kalium mitgerechnet werden? | offen |
| 17.7 | **Geschlecht (13.6)** für Perzentile und SGA | zurückgestellt |
| 17.8 | **Protein-Obergrenze 4,5 g/kg/d für Reife** (6.2): in ESPGHAN 2022 nicht geregelt (nur < 1800 g). Bleibt als Sicherheitsgrenze; das Ziel wird bei Reifen nicht mehr bewertet (6.1a) | Quelle fehlt |
| 17.9 | ~~Energie- und Protein-Ziele für Reife~~ **entschieden 17.11.2026:** werden bei Reifgeborenen nicht bewertet (5.1a, 6.1a) | erledigt |
| 17.10 | ~~FM85-Zusammensetzung~~ | **entschieden 20.10.2026:** Packungswerte übernommen (siehe 11.9). Folge: Der Standardverlauf EBM + FM85 4 % ist nicht mehr dauerhaft kritisch; die Energie begrenzt das Volumen bei 4 % auf 150 ml/kg/d |
| 17.11 | **Sterofundin ISO (9a)**: Zusammensetzung aus meinem Wissen eingetragen, **nicht an der Packung geprüft**. Bitte mit dem Etikett abgleichen. Ist eine andere Sterofundin-Variante im Einsatz (z. B. mit Glucose oder Halbelektrolyt), fehlt sie noch | Packungswerte nötig |
| 17.12 | ~~Osmolarität bei Sekundärinfusion~~ **erledigt 23.10.2026** (Regeln 9a.6–9a.9). Die stehengebliebenen PN-Felder leert die App jetzt selbst über die Auswahl „Keine parenterale Ernährung“ | erledigt |
| 17.13 | ~~NPC/P bei gemischter Ernährung~~ **erledigt 23.10.2026** durch Wegfall der Obergrenze (Regel 10.3). Offen bleibt: Soll die Untergrenze 20 für „zu knapp“ an einer Quelle belegt werden (ESPGHAN-Volltext lag nicht vor)? | erledigt / Quelle offen |
| 17.14 | ~~Triglyzeride und Lipiddosis~~ **erledigt 23.10.2026** durch Regel 10.6. Offen: Die Schwellen 200/250 mg/dl der App sind nicht an der Leitlinie belegt (Volltext der ESPGHAN-Lipidleitlinie lag nicht vor) | erledigt / Quelle offen |
| 17.15 | **FM85-Lösung der Station**: Die Umrechnung nimmt 1 ml „Beba FM85 50 % Lösung“ = 0,5 g Pulver an (50 g auf 100 ml). Gegenprobe: 0,24 ml je 12-ml-Mahlzeit sind 1 % und passen zur Verordnung (2,88 ml/d bei 144 ml/d). **Packungsbeilage (vom Neonatologen übermittelt 01.11.2026):** bestätigt die Standardauflösung 1 g Pulver auf 25 ml Frauenmilch (= 4 %, Regel 11.9) und „eine individuell errechnete Menge, die dein Arzt verschrieben hat“; die **50-%-Lösung kommt darin nicht vor**, ihre Konzentration bleibt also eine Annahme und ist an der Apothekenzubereitung zu bestätigen. Die Beilage fordert außerdem, die Nahrung vor jeder Mahlzeit frisch zuzubereiten, Reste zu verwerfen und das Pulver nur mit dem beiliegenden, abgestrichenen Messlöffel abzumessen; Dose nach dem Öffnen innerhalb von 3 Wochen aufbrauchen | Standard bestätigt, Lösung zu bestätigen |
| 17.16 | **Stations-Excel „FG-Plan Zeitleiste“ (2022), Blatt „Nahrung“, ausgewertet am 01.11.2026.** Eingaben: aktuelles Gewicht, Mahlzeiten pro Tag, Portion (ml), Nahrung, Aptamil Eiweiß (g Pulver je 100 ml Milch), FM85 (g je 100 ml Milch), Frühkarotten (ml je Mahlzeit), Liquigen (ml). Ausgaben: enterales Volumen (ml/d, ml/kg/d), Energie, Eiweiß, Kohlenhydrate, Fett (g/kg/d), Calcium, Phosphat (mmol/kg/d). Beispiel im Blatt: 800 g, 12 × 12 ml Muttermilch, Aptamil 1, FM85 1 → 180 ml/kg/d, 132,6 kcal/kg/d, Eiweiß 4,17 g/kg/d | dokumentiert |
| 17.17 | **Rechenfehler im Excel (nicht in der App):** Die Beiträge von Aptamil, FM85, Liquigen und Frühkarotten werden pro Tag statt pro kg zu den g/kg/d addiert (nur der Milchanteil wird durch das Gewicht geteilt). Die Zusätze sind damit um den Faktor Gewicht in kg zu klein: bei 800 g um 20 %, bei 1,6 kg um 38 %. Im Beispiel Eiweiß 4,17 statt 4,54 g/kg/d mit den eigenen Konstanten. Außerdem zählt das Liquigen-Volumen dort zum enteralen Volumen und die Frühkarotten ml je Mahlzeit ebenfalls | dem Neonatologen mitgeteilt |
| 17.18 | **Muttermilch: Stations-Excel 1,5 g Eiweiß, 3,8 g Fett, 7,0 g KH, 68,2 kcal je 100 ml (Ca 0,64 mmol, P 0,5 mmol) gegen App 1,13 g Eiweiß, 4,03 g Fett, 7,0 g KH, 71 kcal (Ca 28 mg, P 32 mg).** Entscheidung 01.11.2026: **1,13 g Eiweiß bleibt.** Für die Veröffentlichung fehlt aber der Beleg: In Code, Regelwerk und Spezifikation ist keine Quelle genannt (Wert seit dem ersten Upload im Repository). Literatur (Gidrewicz und Fenton 2014, BMC Pediatr 14:216, doi:10.1186/1471-2431-14-216, Frühgeborenenmilch, gemessenes Eiweiß): Woche 2 1,5; Woche 3/4 1,4; Woche 5–12 1,1 g/100 ml. 71 kcal entsprechen dort Tag 4–14 (71 kcal, gemessen). Fett 4,03 g (Studie: 3,5 g) und Phosphor 32 mg (Studie: 12–15 mg) sind dort nicht gedeckt. **Offen:** belegbare Quelle eintragen oder Werte an die Literatur angleichen | beibehalten, Quelle offen |
| 17.19 | **FM85 im Excel entspricht der alten Rezeptur** (347 kcal, 20 g Eiweiß, 66 g KH, 0,4 g Fett je 100 g; Ca 0,375, P 0,29 mmol/g). Die App rechnet nach aktueller Packungsangabe (Regel 11.9: 435 kcal, 35,5 g Eiweiß, 32,4 g KH, 18,1 g Fett). Aptamil Eiweiß+ stimmt überein (338 kcal, 82,1 g Eiweiß, 2,2 g KH, 0,1 g Fett je 100 g). Das Excel sollte aktualisiert werden | Excel veraltet |
| 17.20 | **Produkte nur im Excel (Werte je 100 ml, aus dem Excel, nicht an der Packung geprüft):** Aptamil HA Pre 66 kcal, 1,5 g Eiweiß, 3,4 g Fett, 7,2 g KH; Aptamil AR Komplettnahrung 66 kcal, 1,6 g, 3,5 g, 6,8 g (Ca 77, P 43 mg); Neocate 67 kcal, 1,8 g, 3,4 g, 7,2 g; „Primergen, Aptamil“ 62 kcal, **0,7 g Eiweiß** (wirkt zu niedrig, vermutlich Tippfehler), 3,6 g, 6,4 g; Frühkarotten je 100 ml 39 kcal, 0,8 g Eiweiß, 1,0 g Fett, 5,5 g KH. Soll das in die App? Frühkarotten und Liquigen als Volumen zusätzlich oder in der Mahlzeit enthalten? | zu entscheiden |
| 17.21 | **Mögliche Datenverwechslung in `products.js`:** Beba FG 1 hat dort 116 mg Phosphor, im Excel stehen 116 für Calcium und 77 für Phosphat; Beba FG 2 hat 77 mg Phosphor. Bitte an der Packung prüfen | zu prüfen |
| 17.22 | **Eingabe Aptamil Eiweiß+ wie im Excel** (g Pulver je 100 ml Milch): 1 entspricht 0,82 g Eiweiß/100 ml der App. Als zusätzliche Einheit denkbar | Vorschlag |
| 17.23 | ~~Basislösung FG~~ **bestätigt 18.11.2026:** je Liter 57 ml Glukose 70 % (39,9 g) und 200 ml Aminosäurenlösung 10 % (20 g), das entspricht 8a. Die Lösung ist Standard ab Lebenstag 3 (12.2). Allein bei 100 ml/kg/d ergibt sie GIR 2,8; der Hypoglykämie-Alarm (8.3) ist dann sachlich richtig | erledigt |
| 17.24 | ~~Chlorid der Hauslösungen~~ **entschieden 18.11.2026:** wird nicht in die Bilanz gerechnet (keine große Relevanz, würde die Anzeige überladen). Die Werte bleiben hinterlegt | erledigt |
| 17.25 | ~~Weitere Lösungen der Stations-Tabelle~~ **erledigt 18.11.2026** (Regeln 8a.6, 8a.7) | erledigt |
| 17.26 | ~~Stand der Stations-Tabelle~~ **bestätigt 18.11.2026:** entspricht ungefähr dem heutigen Stand der Apotheke, in den letzten Jahren unverändert | erledigt |
| 17.27 | **Reihenfolge Tag/Gewicht:** Wird das neue Gewicht eingetippt, bevor der Lebenstag weitergestellt ist, landet es im Verlauf beim alten Tag (Wachstumsrate fehlt dann). Mit eingetragenem Geburtsdatum tritt das nicht auf | bekannt, Lösung offen |
| 17.28 | ~~Natrium aus Natrium-Glycerophosphat~~ **erledigt 28.12.2026** (Regel 10.5b) | erledigt |
| 17.29 | **Vitamin D 500 IE fest:** ESPGHAN 2022 nennt 400–700 IE/kg/d, höchstens 1000 IE/Tag. 500 IE liegen unter rund 715 g Gewicht darüber | offen |
| 17.30 | ~~Laufzeit der Lipide~~ **entschieden 28.12.2026: 16 Stunden** (Regel 4.10a). Das Verordnungsblatt der Stations-Tabelle rechnet ebenfalls mit 16 h; nur das Blatt „Eingabemaske“ nennt noch 20 h mit 4 h Pause | erledigt |
| 17.31 | ~~Vitamine in der Fettspritze~~ **entschieden 28.12.2026:** VitIntra zählt zur Fettrate wie auf dem Verordnungsblatt, Soluvit nicht (Regel 4.10b). Ob Soluvit ein eigenes Volumen hat, lässt sich dem Plan nicht entnehmen: Die Eingabemaske zählt es mit (18,2 ml), das Verordnungsblatt nicht (16,72 ml); mit Soluvit wären es 1,14 statt 1,05 ml/h | erledigt |
| 17.32 | **Vitamin-A-Zufuhr:** Die Stations-Tabelle rechnet mit 350 IE Vitamin A je ml, 1 ml/kg/d sind also 350 IE/kg/d. Für Frühgeborene werden parenteral meist 700–1500 IE/kg/d genannt (ESPGHAN 2018, Wert noch an der Quelle zu prüfen). Menge mit der Apotheke klären | offen |

---

## 18. Quellenlage dieser Sitzung (02.10.2026)

*Seit 01.11.2026 geführt in [QUELLEN.md](./QUELLEN.md); dieser Abschnitt bleibt als Stand vom 02.10.2026.*

Volltexte der Leitlinien waren nicht abrufbar (Zugriff gesperrt). Die genannten Werte stammen aus
Zusammenfassungen und Auszügen und sollten einmal gegen die Originale geprüft werden:

- Embleton ND et al. *Enteral Nutrition in Preterm Infants (2022): ESPGHAN Position Paper.*
  J Pediatr Gastroenterol Nutr 2023;76:248–268. [DOI 10.1097/MPG.0000000000003642](https://doi.org/10.1097/MPG.0000000000003642)
- Jochum F et al. *ESPGHAN/ESPEN/ESPR/CSPEN guidelines on pediatric parenteral nutrition: Fluid and electrolytes.*
  Clin Nutr 2018 (PMID 30064846).
- van Goudoever JB et al. *… guidelines on pediatric parenteral nutrition: Amino acids.*
  Clin Nutr 2018 (PMID 30100107).

## 19. Entscheidungsprotokoll

| Datum | Entscheidung |
|---|---|
| 14.08.2026 | TFI-Grenzen 180 / 200 / 300 / 400 |
| 28.09.2026 | Flüssigkeitsziele ELBW und VLBW 10 ml/kg/d unter ESPGHAN, Plateau ab Tag 5 |
| 01.10.2026 | Korrekturen aus der Patientensimulation: GIR-0-Warnung, 1000-g-Grenze im Natrium-Block, Fazit mit kritischen Befunden, Perzentile nach korrigiertem Alter, FM85 nur bei Muttermilch |
| 23.10.2026 | Sterofundin ISO als Sekundärinfusion; NaCl-Natrium je 100 ml korrigiert (war zehnfach zu hoch) |
| 23.10.2026 | PN-Osmolarität und Glukosekonzentration nur aus dem PN-Beutel; Eigenosmolarität der Sekundärlösung; Ursachenzeile bei zu kleinem PN-Volumen (Regeln 9a.6–9a.8) |
| 20.10.2026 | FM85 nach Packungsangabe gerechnet (35,5 g Eiweiß und 435 kcal je 100 g); damit entfällt die dauerhaft kritische Eiweißmeldung im Standardverlauf |
| 20.10.2026 | P:AA-Warnung entfällt (Wert bleibt sichtbar). Alle sichtbaren Beschriftungen auf Deutsch: „In Akte kopieren“, „Auf einen Blick“, „Startwerte“, „Energiedefizit-Index“, „Wachstumsrate“, „PDF-Export“, „Zurücksetzen“ |
| 20.10.2026 | Meldungen gestaffelt: eine Hierarchie, kritisch immer sichtbar, Warnungen begrenzt, Hinweise und Erinnerungen eingeklappt; Fazit-Karte und Einzellisten entfallen |
| 20.10.2026 | Versionswächter gegen veralteten Rechenkern (Anlass: neue Oberfläche mit alter `calculator.js` zeigte „undefined“ und ignorierte g/kg/d stumm) |
| 20.10.2026 | Eiweiß-Zusatz wahlweise in g/100 ml (Hauptform) oder g/kg/d |
| 20.10.2026 | Zubereitung zeigt die Eiweißlösung (1 g = 1 ml) in ml; Milchzeile eindeutig als „Nahrung“ benannt. Anlass: 3,3 ml Nahrung je Mahlzeit wurden als Eiweißmenge gelesen |
| 02.10.2026 | Ca:P entfällt. Beatmungs-CRITICAL bleibt. Kalium: Warnung bei hoher Zufuhr, kaliumfreie Tage 1–2. Vitamin-D-/Proprems-Grenze (3 ml absolut) bleibt. Nur mit realem Gewicht rechnen. Hypoglykämie ist CRITICAL. SGA-Erkennung ja, Phototherapie nein. Geschlecht zurückgestellt. FM85-Empfehlungen nur bei < 1800 g. Energie-Obergrenze des enteralen Ziels erst ab Tag 4 |
| 23.10.2026 | Auswahl „Keine parenterale Ernährung“ leert und sperrt die PN-Felder (Regel 9a.9), Version 3.6.4 |
| 23.10.2026 | „Keine parenterale Ernährung“ lässt die Lipide unberührt (Rückmeldung: manche Kinder erhalten Lipide ohne PN-Lösung), Version 3.6.5 |
| 23.10.2026 | NPC/P-Warnungen (unter 20, über 40) nur noch bei laufender PN; Muttermilch allein meldet kein „Verfettungsrisiko“ mehr (Regel 10.3, Version 3.6.6) |
| 23.10.2026 | „Verfettungsrisiko“ (NPC/P über 40) nur noch bei Lipiden i. v.; „Energie zu knapp“ (unter 20) bei laufender PN (Regel 10.3, Version 3.6.7) |
| 23.10.2026 | „Verfettungsrisiko“ (NPC/P über 40) entfällt nach Literaturrecherche; Wert bleibt sichtbar, „zu knapp“ bei PN bleibt (Regel 10.3, Version 3.6.8) |
| 23.10.2026 | Lipid-Anteil an NPC auf Gesamtenergie bezogen, Regel 25–50 % nur bei vollständiger PN (enteral unter 25 ml/kg/d), laut Leitlinie 2018; Version 3.6.10 (Regel 10.5) |
| 23.10.2026 | Triglyzerid-Kontrollhinweis bei Lipiden i. v. über 3 g/kg/d bzw. bei Geburtsgewicht bis 1000 g ab 2 g/kg/d ohne eingetragenen Wert (Regel 10.6, Version 3.6.11) |
| 31.10.2026 | Enterales Volumen: Umrechnung (Tagesmenge, Menge je Mahlzeit, Rechengewicht) unter dem Eingabefeld; Lipide ohne frei verfügbares Volumen werden nicht gerechnet (Regeln 10.7, 10.8, Version 3.6.12) |
| 31.10.2026 | Mengenfelder mit Einheiten-Auswahl (ml/Tag, ml/h, ml je Mahlzeit), gemeinsames Rechengewicht für Umrechnung und Sekundärinfusion (Regel 10.9, Version 3.6.13) |
| 31.10.2026 | FM85 und Eiweiß-Zusatz als Dosis je Mahlzeit eingebbar (ml 50-%-Lösung, g Pulver, ml Eiweißlösung), Zubereitung mit ml Lösung, Energie je 100 ml und Eiweiß-Spielraum (Regel 10.10, Version 3.6.14)  |
| 01.11.2026 | Packungsbeilage FM85 ausgewertet: Standard 1 g auf 25 ml (= 4 %) bestätigt, Konzentration der 50-%-Lösung weiter offen (Punkt 17.15) |
| 01.11.2026 | Stations-Excel (Blatt Nahrung) ausgewertet, Abweichungen und Rechenfehler als offene Punkte 17.16 bis 17.22 festgehalten |
| 01.11.2026 | Aus dem Stations-Excel nur Neocate übernommen, alles andere bleibt offen (Regel 10.11, Version 3.6.15) |
| 01.11.2026 | Keine Anreicherungs-Empfehlung mehr, wenn die Energie bei rein enteraler Ernährung an der Obergrenze liegt (Regel 10.12, Version 3.6.16) |
| 01.11.2026 | Energieobergrenze ab Tag 4 von 135 auf 140 kcal/kg/d angehoben (ESPGHAN 2022: 115–140), Muttermilch-Eiweiß 1,13 g/100 ml beibehalten, Beleg fehlt (Regel 5.1, Punkt 17.18, Version 3.6.17). Tests O2, AN1–AN6 mit Begründung angepasst |
| 01.11.2026 | Quellenverzeichnis QUELLEN.md angelegt. Befunde: Schwelle 150 kcal/kg (15.1) steht nicht in Embleton 2001, Gewichtsverlust-Prozentwerte (13.1) ohne Quelle, J-Perinatol-Zitat (Regel 4) unvollständig; ESPGHAN-Volltexte nicht abrufbar, Leitlinienzahlen deshalb ungeprüft |
| 01.11.2026 | Haken „Nur enteral (keine Infusion)“ (Gesamtflüssigkeit folgt der enteralen Menge, Lipide und Infusionen auf 0) und Dezimalwerte bei den Mengenfeldern (Regel 10.13, Version 3.6.18) |
| 02.11.2026 | Beatmungs-CRITICAL und TFI-Hinweise prüfen die tatsächliche Gesamtmenge (Summe der Teile), Beschriftung „Gesamtflüssigkeit (TFI, inkl. enteral)“ und Anzeige der Aufteilung (Regel 4.7, Version 3.6.19). Test AK6 mit Begründung angepasst |
| 02.11.2026 | Eingabe „Infusion gesamt“, die Gesamtflüssigkeit wird aus Infusion + enteral berechnet (Regel 4.8, Version 3.6.20). Tests AK6, AL/AM-Fixtures, AO2, AO3, AP7 mit Begründung angepasst |
| 02.11.2026 | Eingabeart „Laufraten einzeln“ für die Infusion neben der Summe (Regel 4.9, Version 3.6.21) |
| 02.11.2026 | Lipide wahlweise als Laufrate in ml/h, Gesamtflüssigkeit groß angezeigt, Startwerte und Simulationspatienten aus der Oberfläche entfernt (Regeln 4.10, 4.11, Version 3.6.22). Tests M2, M3, M5, AF5, AK10, AL11, AO6, AQ7, AQ8, AR7, AR8 auf den neuen Zustand umgestellt |
| 17.11.2026 | Kritische Prüfung mit Szenarien. **Hauslösungen nach der Stations-Verordnungstabelle 09/2023 korrigiert** (Abschnitt 8a; vorher 30–53 % zu niedrig). Vortagsgewicht optional und auf Plausibilität geprüft, Verlauf je Kind, Knopf „Neues Kind“, Nahrungspause bleibt nach dem Neuladen, Ergebnisse nach Eingabefehler als nicht aktuell gekennzeichnet, Doku-Text korrigiert, Lipidziel i. v. nur bei laufender Infusion, Zusammenfassung nennt die Abweichungen, FM85-Hinweis zieht Aminosäuren i. v. ab (Regeln 7.7, 8a, 11.14c, 13.8–13.10, 14.6–14.9, 16a.13, Version 3.6.23). Tests F1, M4, M5 mit Begründung angepasst, neu AT1–AT19. Neue offene Punkte 17.23–17.27 |
| 17.11.2026 | Entscheidungen des Neonatologen: Eiweiß- und Energieziel bei Reifgeborenen nicht bewerten (5.1a, 6.1a), FM85 frühestens ab 100 ml/kg/d, Erinnerung „ab 50“ entfällt (11.12), FG-Mix ab Tag 3 mit Wechsel-Erinnerung und Phosphat-/Kalium-Hinweis (12.2). Version 3.6.24, Tests AU1–AU4, AT14 auf ein Frühgeborenes umgestellt |
| 18.11.2026 | Stations-Tabelle als aktuell bestätigt; Basislösung FG ist Standard ab Lebenstag 3 (12.2); Chlorid der Hauslösungen bleibt außen vor (17.24); NG-Mix und vier weitere Sekundärlösungen aufgenommen (8a.6, 8a.7); Eingabefelder starten leer (8a.8). Version 3.6.25, Tests AV1–AV4, AQ5/AQ8/AU4 mit Begründung angepasst |
| 18.11.2026 | Leitgedanke: Die App soll überschaubar bleiben. Chlorid-Meldungen gestrichen (9.8), Karte „7-Tage-Trend“ entfernt (14.10), keine zusätzliche Natrium-Meldung; Rezeptur der Basislösung FG bestätigt (17.23). Beschriftung des Zugangs: „Zentral (ZVK, ESK, NVK)“ statt „ZVK/PDK“. Tabelle aller Werte zugeklappt (14.11). Version 3.6.26, Tests AW1–AW4 |
| 18.11.2026 | Energiedefizit-Index aus der Oberfläche entfernt (14.12), Version 3.6.27. Tests M4, M5, P4 mit Begründung angepasst, neu AX1 |
| 18.11.2026 | Bereich „Anthropometrie & Labor“ entfernt (13.11), Natrium-Trend-Hinweis entfällt (9.3, 15.2), Triglyzerid-Hinweis ohne Feldbezug (10.6), im Verlauf nur noch Gewichte. Version 3.6.28, Tests AY1–AY3 |
| 18.11.2026 | Triglyzerid-Kontrollhinweis gestrichen (10.6). Version 3.6.29. Tests AI1, AI3, AT15, AY3 mit Begründung angepasst |
| 17.12.2026 | Glukose in g/kg/d statt mg/kg/min (Eingabe, Anzeige, Meldungen, Doku); Ergebnistabelle getrennt nach i. v. und gesamt (Regel 8.6). Version 3.6.30. Tests AZ1–AZ4; S4, T2, AT5 und die Oberflächentests mit dem Feld „input-gir“ auf g/kg/d umgestellt |
| 27.12.2026 | Lipide laufen über 16 Stunden; Laufrate und Umrechnung vorher fälschlich mit 24 h (Regel 4.10a). Version 3.6.31, Tests BA1–BA4; AR1, AR3, AS1–AS4 mit Begründung angepasst |
| 27.12.2026 | Calcium und Phosphat in mmol/kg/d statt mg/kg/d (10.5a), Grenze 3 ml je Mahlzeit für Vitamin D und Proprems bestätigt und im Text genannt (12.1). Neue offene Punkte 17.28, 17.29. Version 3.6.32, Tests BB1–BB4; Oberflächentests umgestellt, im Test-Datensatz „heavy“ waren Ca/P seit v3.6.30 versehentlich auskommentiert (behoben) |
| 28.12.2026 | Natrium aus Natrium-Glycerophosphat zählt bei manueller Eingabe mit, 2 mmol je mmol Phosphat (10.5b). Neue offene Punkte 17.30 (Lipid-Laufzeit 16 oder 20 h) und 17.31 (Vitamine in der Fettspritze). Version 3.6.33, Tests BC1–BC4 |
| 28.12.2026 | Lipid-Laufzeit 16 Stunden bestätigt; das Verordnungsblatt der Station rechnet ebenso, nur die Eingabemaske nennt 20 h (17.30) |
| 28.12.2026 | Fettlösliche Vitamine zählen zur Laufrate der Fettspritze, Soluvit wird vernachlässigt (4.10b, 17.31); neuer offener Punkt 17.32. Version 3.6.34, Tests BD1–BD5 |
| 28.12.2026 | Prüfung der veröffentlichten Fassung: VitIntra-Haken bleibt nach dem Neuladen, „Nur enteral“ ohne Vitaminvolumen, klare Meldung bei fehlender Rechenbibliothek, Doku-Text ohne Chlorid. Version 3.6.35, Tests BE1–BE5 |
| 28.12.2026 | **Zielwerte nach Ernährungsweg:** Eiweiß (6.1) und Energie (5.1) getrennt für überwiegend Infusion und überwiegend enteral, Eiweiß an Tag 1 ab 1,5 g/kg/d, Lipidziel bei Reifgeborenen nicht bewertet (7.8). Version 3.6.36, Tests BF1–BF9; Y6 mit Begründung angepasst |
