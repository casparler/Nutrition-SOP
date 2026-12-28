/** Neonatologie Nutrition Calculator - V11 Master Logic
 * ESPGHAN 2018 & NICU Master Protocol 2026
 * Safety Core Engine - Solution Configurator, Tiered Alerting, Lipid Escalation
 * ALL arithmetic via Decimal.js — no IEEE 754 floats in clinical paths.
 */

/**
 * Dedizierte Exception-Klasse für Eingabe-Validierungsfehler.
 * Wird vor der Berechnung geworfen, wenn physikalisch/klinisch
 * unmögliche Werte erkannt werden (Safety-First-Prinzip).
 */
class ValidationError extends Error {
    constructor(message, field) {
        super(message);
        this.name = 'ValidationError';
        this.field = field;
    }
}

class NutritionCalculator {
    constructor() {
        // v3.5.1: Build-Kennung. index.html prüft sie gegen ihre eigene Erwartung, damit
        // eine neue Oberfläche nie stumm mit einem alten Rechenkern läuft (Symptom:
        // „undefined“ in der Zubereitung, neue Eingabefelder ohne Wirkung).
        // Bei JEDER Änderung an calculator.js oder index.html hochzählen — an drei
        // Stellen: hier, `EXPECTED_CALC_VERSION` und die ?v= der Skript-Tags in index.html.
        this.VERSION = '3.6.36';
        this.LIMITS = {
            // TFI: Gestufte Grenzen (v3.1).
            //   hint  180 → gelber Hinweis (hohe Zufuhr, Bilanz beachten)
            //   warn  200 → Warnung (nur bei polyurer Phase / hohem renalem Verlust plausibel)
            //   max   400 → harter Fat-Finger-Stopp (ValidationError)
            // Begründung: Frühgeborene in der polyuren Phase erhalten regelhaft
            // 200–300 ml/kg/d. Ein harter Stopp bei 200 blockierte reale Klinik.
            TFI: { min: 40, hint: 180, warn: 200, max: 400, unit: 'ml/kg/d' },
            GIR: { min: 3, max: 12, unit: 'mg/kg/min' },
            PROTEIN: { max: 4.5, unit: 'g/kg/d' },
            LIPIDS: { max: 4.0, unit: 'g/kg/d' },
            OSM_PERIPHERAL: 900
        };
        // --- v3.6.11: Triglyzerid-Kontrollhinweis (Entscheidung Neonatologe 23.10.2026, Regelwerk 17.14) ---
        // Triglyzeride werden auf der Station kaum bestimmt. Der Hinweis erscheint nur ohne eingetragenen Wert, wenn Lipide i. v.
        // mehr als 3 g/kg/d laufen (Steigerung bis 3 g/kg/d fördert das Wachstum, Frost 2023) oder bei ELBW ab 2 g/kg/d
        // (niedriges Geburtsgewicht und Lipiddosis sind Risikofaktoren, Suh 2025; Zufallswert genügt, Bader 2021).
        this.LIPID_TG_HINT = { dose: 3, doseElbw: 2 };
        // --- FM85 (Nestlé) — Zusammensetzung je 1 % (= 1 g Pulver auf 100 ml Muttermilch) ---
        // Quelle: Packungsangabe je 100 g Pulver, vom Neonatologen übermittelt am 20.10.2026:
        //   Energie 435 kcal, Eiweiß 35,5 g, Fett 18,1 g, Kohlenhydrate 32,4 g,
        //   Natrium 918 mg, Calcium 1890 mg, Phosphor 1095 mg.
        // Je 1 % ist das der Wert durch 100. Vorher stand hier ein auf die Herstellertabelle
        // „4 g auf 100 ml = 3,0 g Eiweiß, 85 kcal“ kalibriertes Modell (0,4675 g Eiweiß,
        // 3,5 kcal je 1 %). Das nahm aber eine eiweißärmere Muttermilch (1,13 g) als der
        // Hersteller an und rechnete das Eiweiß um rund 30 % zu hoch — EBM + FM85 4 % bei
        // 160 ml/kg/d erschien mit 4,8 g/kg dauerhaft kritisch, richtig sind 4,1 g/kg.
        this.FM85_PER_PERCENT = { kcal: 4.35, protein: 0.355, fat: 0.181, carbs: 0.324, naMg: 9.18, caMg: 18.9, pMg: 10.95 };
        // --- Kalium (v3.5) ---
        // Hausregel: kaliumfreie Phase an Lebenstag 1–2 (Risiko nicht-oligurische
        // Hyperkaliämie bei ELBW/VLBW, ESPGHAN 2018 Fluid & Electrolytes: Zufuhr
        // erst nach gesicherter Diurese). Obergrenzen wachsender Kinder laut
        // ESPGHAN 2018: < 1500 g 2–5 mmol/kg/d, > 1500 g und Reife 1–3 mmol/kg/d.
        this.POTASSIUM = { freeUntilDay: 2, maxBelow1500: 5, max: 3 };
        // --- Anreicherung (v3.5) ---
        // Die ESPGHAN-Position 2022 zur enteralen Ernährung gilt für Frühgeborene
        // mit Geburtsgewicht < 1800 g. Nur dort sprechen die Hinweise zur
        // FM85-Fortifizierung eine Empfehlung aus.
        this.FORTIFIER = { maxBirthWeight: 1800 };
        // --- SGA (v3.5): Geburtsgewicht unter der 10. bzw. 3. Perzentile (Fenton) ---
        this.SGA = { percentile: 10, severePercentile: 3 };
        // --- Eiweißlösung (v3.5): Hausstandard 1 g Eiweiß = 1 ml Lösung ---
        this.PROTEIN_SOLUTION = { gPerMl: 1 };
        // v3.6.14: Beba FM85 50 % Lösung der Station = 0,5 g Pulver je ml (50 g auf 100 ml). Gegenprobe aus der Verordnung:
        // 0,24 ml je 12-ml-Mahlzeit = 0,12 g = 1 % FM85. Nicht an der Packung/Apotheke geprüft (REGELWERK 17.15).
        this.FM85_SOLUTION = { gPerMl: 0.5 };
        this.APTAMIL_PROTEIN_FRACTION = 0.821;   // g Eiweiß je g Aptamil Eiweiß+ Pulver
        // --- Enterale Zielvolumina (Vollnahrung) nach Reifegrad, v3.1 ---
        // Quellen: ESPGHAN CoN 2022 (Enteral Nutrition in Preterm Infants) —
        //   stabile wachsende Frühgeborene benötigen 150–180 ml/kg/d;
        //   Einzelfälle bis 200 ml/kg/d möglich und sicher.
        // Reifgeborene: 130–160 ml/kg/d (physiologischer Bedarf ab Tag 5–7).
        this.ENTERAL_TARGETS = {
            elbw:    { min: 160, max: 180, label: 'ELBW / < 1000 g' },
            vlbw:    { min: 160, max: 180, label: 'VLBW / < 32 SSW' },
            latePre: { min: 150, max: 170, label: 'Spätes Frühgeborenes 32–36 SSW' },
            term:    { min: 130, max: 160, label: 'Reifgeborenes ≥ 37 SSW' }
        };
        // Aufbau-Fahrplan (Orientierungskorridor, KEINE Vorgabe).
        // start = Tag 1 (trophische Ernährung), step = Steigerung pro Tag.
        // Quelle: DGPM/GNPI S2k enterale Ernährung; SIFT-Trial 2019
        // (30 ml/kg/d nicht NEC-ungünstiger als 18, aber langsamerer Aufbau
        //  bei ELBW etabliert).
        this.ENTERAL_RAMP = {
            elbw: { start: 10, step: 15 },
            vlbw: { start: 15, step: 20 },
            other: { start: 20, step: 25 }
        };
        this.CALORIES = { GLUCOSE: 4.0, LIPIDS_STANDARD: 9.0, LIPIDS_SMOFLIPID: 10.0, PROTEIN: 4.0 };
        // v3.6.33: Phosphat in der manuellen Mischinfusion ist Natrium-Glycerophosphat (1 mmol/ml Phosphat, 2 mmol/ml Natrium;
        // Stations-Verordnungstabelle 09/2023, bestätigt vom Neonatologen am 28.12.2026).
        this.NA_PER_MMOL_GLYCEROPHOSPHATE = 2;
        this.MOLAR_MASS = { CALCIUM: 40.08, PHOSPHORUS: 30.97 };
        // --- Flüssigkeits-Zielspannen nach Gewichtsklasse und Lebenstag (v3.4) ---
        // Basis: ESPGHAN/ESPEN/ESPR/CSPEN 2018, Fluid and electrolytes.
        // Bewusste Hausabweichung: für ELBW und VLBW jeweils 10 ml/kg/d unter
        // der Leitlinientabelle. Begründung (Freigabe Neonatologe 28.09.2026):
        //   - Bell & Acarregui (Cochrane): restriktive Zufuhr senkt PDA und NEC.
        //   - Die ESPGHAN-Tabelle unterstellt einen insensiblen Verlust, der bei
        //     heutiger Inkubatorfeuchte nicht mehr auftritt: bei 90 % relativer
        //     Feuchte 28,8 ml/kg/d gegenüber 47,7 ml/kg/d bei 70 %
        //     (J Perinatol 2025).
        // Der Zweig > 1500 g entspricht unverändert ESPGHAN.
        // Ab Tag 5 gilt ein Plateau; die frühere Rampe lief gegen den Cap.
        this.TFI_TARGETS = {
            elbw:  { 1: [70, 90], 2: [90, 110], 3: [110, 130], 4: [130, 150], plateau: [150, 170] },
            vlbw:  { 1: [60, 80], 2: [90, 100], 3: [100, 120], 4: [120, 140], plateau: [150, 170] },
            other: { 1: [60, 80], 2: [80, 100], 3: [100, 120], 4: [120, 140], plateau: [140, 160] }
        };
        // Physiologischer Gewichtsverlauf der ersten Lebenswoche (v3.4).
        // Rund 3 % pro Tag, kumulativ 7–15 %; Rückkehr zum Geburtsgewicht
        // regelhaft bis Tag 14. Dient nur der Plausibilitätsprüfung.
        this.WEIGHT_COURSE = {
            minLossPercentByDay3: 2,
            maxLossPercent: 15,
            regainByDay: 14,
            // v3.6.23: Mehr als 15 % Unterschied zwischen dem Gewicht von gestern und heute ist an einem Tag
            // nicht möglich (physiologisch rund 3 % pro Tag). Dann stammt das Vortagsgewicht von einem anderen
            // Kind oder ist ein Tippfehler; die Wachstumsrate wird nicht berechnet (REGELWERK 13.9).
            maxDailyChangePercent: 15
        };
        // v3.6.31 (Neonatologe, 27.12.2026): Lipide laufen auf Station immer über 16 Stunden, nicht über 24.
        // Laufrate (ml/h) = Tagesvolumen ÷ 16. Die Tagesmenge (ml/d, g/kg/d) hängt nicht von der Laufzeit ab.
        this.LIPID_INFUSION_HOURS = 16;
        this.LIPID_TARGETS = {
            1: { min: 1.0, max: 2.0 },
            2: { min: 1.5, max: 3.0 },
            3: { min: 2.0, max: 3.5 },
            4: { min: 2.0, max: 4.0 }
        };
    }

    /** Decimal-first rounding — .toFixed() only at UI layer */
    _d(v) {
        return new Decimal(v || 0);
    }

    // v3.6.30: Glukose wird in der Oberfläche und in Meldungen in g/kg/d angegeben (1 mg/kg/min = 1,44 g/kg/d);
    // intern und für die Grenzwerte bleibt die GIR in mg/kg/min.
    _gKgD(mgKgMin, decimals = 1) {
        return this._round(Number(mgKgMin) * 1.44, decimals);
    }

    _round(num, decimals = 2) {
        return this._d(num).toDecimalPlaces(decimals).toNumber();
    }

    /**
     * Type-safe numeric parser (Ticket R-02).
     * Vereinheitlicht parse + validate: leere/null/undefined → defaultValue,
     * non-numerische Strings → ValidationError, Bereichsüberschreitung → ValidationError.
     * Garantiert, dass nie "NaN" oder undefined in die klinischen Berechnungen fließt.
     *
     * @param {*} raw          Rohwert aus input (string|number|null|undefined|'')
     * @param {string} field   Feldname für Fehlermeldung
     * @param {object} opts    { min?:number, max?:number, defaultValue?:number,
     *                           integer?:boolean, minMsg?:string, maxMsg?:string }
     * @returns {number}       Geparster Wert (Number, garantiert finit)
     * @throws  {ValidationError}
     */
    _safeParseNum(raw, field, opts = {}) {
        const { min, max, defaultValue = 0, integer = false, minMsg, maxMsg } = opts;
        // Leerwerte → default (keine Validierung — sichere Annahme)
        if (raw === '' || raw === null || raw === undefined) return defaultValue;
        const v = integer ? parseInt(raw, 10) : parseFloat(raw);
        if (isNaN(v) || !isFinite(v)) {
            throw new ValidationError(
                `${field}: "${raw}" ist keine gültige Zahl.`,
                field
            );
        }
        if (min !== undefined && v < min) {
            throw new ValidationError(minMsg || `${field} ${v} unterschreitet das Minimum (${min}).`, field);
        }
        if (max !== undefined && v > max) {
            throw new ValidationError(maxMsg || `${field} ${v} überschreitet das Maximum (${max}).`, field);
        }
        return v;
    }

    /**
     * Nährstoffdichte der aktuell gewählten enteralen Nahrung inkl. Fortifizierung.
     * Fallback-Tabelle spiegelt products.js (window.NeoProducts kann fehlen, z.B. im Test).
     * @returns {{proteinPer100:number, kcalPer100:number, label:string}}
     */
    _enteralDensity(input) {
        const fm85 = Math.max(0, parseFloat(input.fm85Percent) || 0);
        const id = input.selectedEnteralProduct || 'ebm';
        const FALLBACK = {
            ebm:        { protein: 1.13, kcal: 71, name: 'EBM' },
            bebaFG1:    { protein: 2.90, kcal: 80, name: 'Beba FG 1' },
            bebaFG2:    { protein: 2.05, kcal: 73, name: 'Beba FG 2' },
            aptamilPre: { protein: 1.30, kcal: 66, name: 'Aptamil Pre' },
            hippPre:    { protein: 1.25, kcal: 66, name: 'Hipp Pre' },
            neocate:    { protein: 1.8, kcal: 67, name: 'Neocate' }
        };
        let base = FALLBACK[id] || FALLBACK.ebm;
        if (typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.enteralProducts) {
            const p = window.NeoProducts.enteralProducts.find(x => x.id === id);
            if (p && p.per100ml) base = { protein: p.per100ml.protein, kcal: p.per100ml.kcal, name: p.name };
        }
        // FM85 wird nur der Muttermilch zugesetzt (1 % ≙ 0,355 g Eiweiß, siehe FM85_PER_PERCENT
        // und 3,5 kcal pro 100 ml — identisch zur Fortifizierungslogik in Step 7).
        const fortified = (id === 'ebm' && fm85 > 0);
        return {
            proteinPer100: fortified ? base.protein + fm85 * this.FM85_PER_PERCENT.protein : base.protein,
            kcalPer100:    fortified ? base.kcal + fm85 * this.FM85_PER_PERCENT.kcal : base.kcal,
            label:         fortified ? `${base.name} + FM85 ${fm85} %` : base.name
        };
    }

    getTargets(input) {
        const bw = parseFloat(input.birthWeight) || 1000;
        const age = Math.max(1, parseInt(input.postnatalAge) || 1);
        const ventilation = input.ventilationStatus || 'spontaneous';
        const ssw = parseInt(input.ssw) || 28;
        const effectiveDay = Math.min(age, 14);

        // --- TFI targets by weight class (v3.4) ---
        // Master-Protokoll: ELBW-Klassengrenze inklusiv bei 1000g (bw <= 1000)
        // Werte aus this.TFI_TARGETS. Ab Tag 5 gilt ein Plateau statt der
        // frueheren Endlos-Rampe (120 + (Tag-3) x 20), die gegen den
        // Beatmungs-Cap lief und ab Tag 6 die Spanne 180-180 lieferte.
        const tfiKey = bw <= 1000 ? 'elbw' : (bw <= 1500 ? 'vlbw' : 'other');
        const tfiRow = this.TFI_TARGETS[tfiKey];
        const tfiBand = tfiRow[effectiveDay] || tfiRow.plateau;
        let tfiMin = tfiBand[0];
        let tfiMax = tfiBand[1];

        const tfiCap = ventilation === 'invasive' ? 140 : 180;
        tfiMin = Math.min(tfiMin, tfiCap);
        tfiMax = Math.min(tfiMax, tfiCap);

        // --- Protein targets ---
        let proteinMin, proteinMax;
        // v3.4: Grenze inklusiv (bw <= 1000), analog zur TFI-Klassifikation.
        // Vorher `bw < 1000`: ein Kind mit exakt 1000 g galt fuer die
        // Fluessigkeit als ELBW, fuers Eiweiss aber als VLBW. Das widersprach
        // der sakrosankten Invariante 2.
        if (bw <= 1000) { proteinMin = 3.5; proteinMax = 4.0; }
        else if (bw <= 1500) { proteinMin = 3.0; proteinMax = 3.5; }
        else if (ssw >= 37) { proteinMin = 2.5; proteinMax = 3.0; }
        else { proteinMin = 3.0; proteinMax = 3.5; }

        // --- Energy targets ---
        let energyMin, energyMax, energyDay;
        if (effectiveDay === 1) { energyMin = 45; energyMax = 60; energyDay = 1; }
        else if (effectiveDay === 2) { energyMin = 60; energyMax = 80; energyDay = 2; }
        else if (effectiveDay === 3) { energyMin = 80; energyMax = 100; energyDay = 3; }
        else { energyMin = 110; energyMax = 140; energyDay = '4+'; }

        // --- Lipid targets ---
        const lipidDayKey = Math.min(effectiveDay, 4);
        const lipidTarget = this.LIPID_TARGETS[lipidDayKey];

        // --- Enterale Zielvolumina (Vollnahrung), v3.1 ---
        // Reifegrad-Klassifikation: Geburtsgewicht UND Gestationsalter,
        // jeweils die unreifere Einstufung gewinnt (Safety-First).
        let entKey;
        if (bw <= 1000) entKey = 'elbw';
        else if (bw <= 1500 || ssw < 32) entKey = 'vlbw';
        else if (ssw < 37) entKey = 'latePre';
        else entKey = 'term';
        const entBase = this.ENTERAL_TARGETS[entKey];

        // --- Deckelung des Zielvolumens (v3.2) ---
        // Drei unabhängige Obergrenzen, die kleinste gewinnt:
        //   1. Beatmungs-Cap (begrenzt die Gesamtflüssigkeit)
        //   2. Protein-Obergrenze: bei Vollnahrung deckt die Nahrung das Protein
        //      allein — das Volumen darf LIMITS.PROTEIN.max nicht überschreiten.
        //   3. Energie-Obergrenze: analog für das Energie-Tagesziel.
        // Ohne diese Kopplung widerspricht sich die App: Sie fordert eine
        // Volumensteigerung und warnt gleichzeitig vor Überernährung
        // (z.B. EBM + FM85 4 % bei 175 ml/kg/d → 5,25 g Protein/kg/d).
        const dens = this._enteralDensity(input);
        const floor5 = v => Math.max(0, Math.floor(v / 5) * 5);
        const volAtProteinMax = dens.proteinPer100 > 0
            ? floor5(this.LIMITS.PROTEIN.max * 100 / dens.proteinPer100) : Infinity;
        // v3.5: Der Energiedeckel gilt erst ab Tag 4. An Tag 1–3 ist die
        // Tages-Energieobergrenze (60/80/100 kcal) eine PN-Phasen-Grenze und hat
        // mit dem Vollnahrungsziel nichts zu tun — sie lieferte „Ziel 80–80“ an
        // Tag 1 und „110–110“ an Tag 2 und die Meldung „Überernährung“ bei Kindern
        // mit 10 ml/kg Muttermilch.
        const volAtEnergyMax = (dens.kcalPer100 > 0 && effectiveDay >= 4)
            ? floor5(energyMax * 100 / dens.kcalPer100) : Infinity;

        let entMax = Math.min(entBase.max, tfiCap, volAtProteinMax, volAtEnergyMax);
        // Zielkorridor bleibt 20 ml/kg/d breit, Untergrenze nie unter 120.
        let entMin = Math.min(entBase.min, Math.max(120, entMax - 20));
        if (entMin > entMax) entMin = entMax;

        let limitedBy = null;
        if (entMax === tfiCap && tfiCap < entBase.max) limitedBy = 'ventilation';
        else if (entMax === volAtProteinMax && volAtProteinMax < entBase.max) limitedBy = 'protein';
        else if (entMax === volAtEnergyMax && volAtEnergyMax < entBase.max) limitedBy = 'energy';

        const enteralTarget = {
            min: entMin,
            max: entMax,
            label: entBase.label,
            key: entKey,
            capped: limitedBy !== null,
            limitedBy,
            cap: tfiCap,
            product: dens.label,
            // Transparenz für den Teaching-Layer
            volAtProteinMax: isFinite(volAtProteinMax) ? volAtProteinMax : null,
            volAtEnergyMax: isFinite(volAtEnergyMax) ? volAtEnergyMax : null,
            unlimited: { min: entBase.min, max: entBase.max }
        };

        // --- Aufbau-Korridor für den aktuellen Lebenstag ---
        // NICHT gedeckelt auf effectiveDay 14 — der Aufbau läuft real weiter.
        const rampKey = entKey === 'elbw' ? 'elbw' : (entKey === 'vlbw' ? 'vlbw' : 'other');
        const ramp = this.ENTERAL_RAMP[rampKey];
        const rampRaw = ramp.start + (age - 1) * ramp.step;
        const enteralRamp = {
            expected: Math.max(0, Math.min(enteralTarget.max, rampRaw)),
            step: ramp.step,
            start: ramp.start,
            // Tag, an dem der Korridor rechnerisch die Vollnahrungs-Untergrenze erreicht
            dayToFullFeeds: Math.max(1, Math.ceil((enteralTarget.min - ramp.start) / ramp.step) + 1)
        };

        return {
            tfi: { min: tfiMin, max: tfiMax, cap: tfiCap },
            protein: { min: proteinMin, max: proteinMax },
            lipids: { min: 1.0, max: 4.0 },
            energy: { min: energyMin, max: energyMax },
            energyDay,
            effectiveDay,
            lipidTarget,
            enteralTarget,
            enteralRamp
        };
    }

    /**
     * v3.6.36: Eiweiß- und Energieziel nach Ernährungsweg (Entscheidung des Neonatologen 28.12.2026).
     * getTargets() liefert weiter die Grundwerte je Gewichtsklasse; hier werden sie für das konkrete Kind ersetzt.
     * „Überwiegend enteral“ = die Nahrung macht mindestens die Hälfte der Gesamtflüssigkeit aus.
     *   Eiweiß   Tag 1: 1,5–3,5 · überwiegend Infusion: 2,5–3,5 · überwiegend enteral unter 1800 g: 3,5–4,0
     *   Energie  ab Tag 4: überwiegend Infusion 90–120, überwiegend enteral 115–140 (Tag 1–3 unverändert)
     * acceptMax: Wert über dem Ziel, der noch nicht bemängelt wird. Enteral bis 4,5 (ESPGHAN 2022); bei Infusion gilt
     * die Obergrenze 3,5 für die Aminosäuren i. v., das Eiweiß der Nahrung kommt dazu (Gesamt höchstens 4,5).
     */
    _applyRouteTargets(targets, { day, birthWeightG, enteralMlKg, totalMlKg, enteralProteinGKg = 0 }) {
        const route = totalMlKg > 0 && enteralMlKg / totalMlKg >= 0.5 ? 'enteral' : 'parenteral';
        const limit = this.LIMITS.PROTEIN.max;
        let protein = targets.protein;
        const mitNahrung = { acceptMax: Math.min(limit, new Decimal(3.5).plus(enteralProteinGKg).toDecimalPlaces(2).toNumber()), note: 'Aminosäuren i. v. höchstens 3,5' };
        if (day <= 1) protein = { min: 1.5, max: 3.5, ...mitNahrung };
        else if (route === 'parenteral') protein = { min: 2.5, max: 3.5, ...mitNahrung };
        else if (birthWeightG < 1800) protein = { min: 3.5, max: 4.0, acceptMax: limit, note: 'bis 4,5' };
        const energy = day < 4 ? targets.energy
            : (route === 'enteral' ? { min: 115, max: 140 } : { min: 90, max: 120 });
        return { ...targets, protein, energy, nutritionRoute: route };
    }

    /**
     * PREDICTIVE — Energy Gap Index (v2.1, Modell B: nur Hinweis)
     * Berechnet das kumulative Kalorien-Defizit der letzten N Tage aus dem
     * history-Objekt. Schwellwert > 150 kcal/kg/d → Warning.
     *
     * History-Format (per Tag-Key "1","2",…):
     *   { _kcal-kg: 95, _kcal-min: 110 }   // tatsächliche vs. minimale Zufuhr
     *
     * Quellen: Embleton et al. 2001 — kumulatives Defizit > 200 kcal/kg
     *          korreliert mit Wachstumsversagen; 150 als konservativer Trigger.
     */
    _analyzeEnergyGap(history, postnatalAge, lookbackDays = 7) {
        if (!history || typeof history !== 'object') return null;
        const curDay = parseInt(postnatalAge) || 1;
        const start = Math.max(1, curDay - (lookbackDays - 1));
        let cumulativeDeficit = 0;
        let daysCounted = 0;
        for (let d = start; d <= curDay; d++) {
            const dd = history[String(d)];
            if (!dd) continue;
            const actual = parseFloat(dd['_kcal-kg']);
            const targetMin = parseFloat(dd['_kcal-min']);
            if (!isFinite(actual) || !isFinite(targetMin)) continue;
            daysCounted++;
            const gap = targetMin - actual;
            if (gap > 0) cumulativeDeficit += gap;
        }
        cumulativeDeficit = Math.round(cumulativeDeficit * 10) / 10;
        return {
            cumulativeDeficit,
            daysAnalyzed: daysCounted,
            threshold: 150,
            critical: cumulativeDeficit > 150 && daysCounted >= 3
        };
    }

    /**
     * ENERGY-GAP ACCUMULATOR (v3.0, Modell B: diagnostischer Index)
     * Summiert das kumulative Kalorien-Defizit über ALLE im history-Objekt
     * dokumentierten Tage (nicht nur die letzten 7) — als „Energy-Gap-Index".
     *
     * Klinischer Hintergrund: Das frühe kumulative Energiedefizit der ersten
     * Lebenswochen korreliert linear mit postnataler Wachstumsrestriktion
     * (Embleton 2001). Ab ~150 kcal/kg kumulativ steigt das PEW-Risiko deutlich.
     *
     * History-Format (per Tag-Key "1","2",…):
     *   { '_kcal-kg': 95, '_kcal-min': 110 }   // Ist- vs. Mindest-Zufuhr
     *
     * @returns {object|null} {
     *   cumulativeDeficit, daysAnalyzed, dailyAverageGap, worstDay,
     *   index, severity ('ok'|'watch'|'high'), threshold
     * }
     */
    calculateEnergyGapIndex(history) {
        if (!history || typeof history !== 'object') return null;
        const days = Object.keys(history)
            .map(k => parseInt(k))
            .filter(n => Number.isFinite(n))
            .sort((a, b) => a - b);
        let cumulativeDeficit = 0;
        let daysAnalyzed = 0;
        let worstDay = null;
        let worstGap = 0;
        for (const d of days) {
            const dd = history[String(d)];
            if (!dd) continue;
            const actual = parseFloat(dd['_kcal-kg']);
            const targetMin = parseFloat(dd['_kcal-min']);
            if (!isFinite(actual) || !isFinite(targetMin)) continue;
            daysAnalyzed++;
            const gap = targetMin - actual;
            if (gap > 0) {
                cumulativeDeficit += gap;
                if (gap > worstGap) { worstGap = gap; worstDay = d; }
            }
        }
        if (daysAnalyzed === 0) return null;
        cumulativeDeficit = Math.round(cumulativeDeficit * 10) / 10;
        const dailyAverageGap = Math.round((cumulativeDeficit / daysAnalyzed) * 10) / 10;
        const threshold = 150;
        let severity;
        if (cumulativeDeficit > threshold) severity = 'high';
        else if (cumulativeDeficit >= 75) severity = 'watch';
        else severity = 'ok';
        return {
            cumulativeDeficit,
            daysAnalyzed,
            dailyAverageGap,
            worstDay,
            worstGap: Math.round(worstGap * 10) / 10,
            index: cumulativeDeficit,
            threshold,
            severity
        };
    }

    /**
     * SMART DEFAULTS (v3.0) — schlägt klinisch sinnvolle Startwerte für
     * Flüssigkeit (TFI) und Aminosäuren (Protein) sowie Lipide anhand des
     * Ernährungstages vor. Der Arzt muss nur bestätigen statt frei zu tippen.
     *
     * Quelle der Werte ist ausschließlich getTargets() (= Master-Protokoll /
     * ESPGHAN 2018). Es werden KEINE eigenen Schwellwerte erfunden — die
     * Defaults sind die Mittelwerte der jeweiligen Zielspannen (TFI: untere
     * Grenze, da konservativer Aufbau bevorzugt; Protein/Lipide: Mittelwert).
     *
     * @returns {object} { tfi, protein, lipids, day, rationale }
     */
    getSmartDefaults(input) {
        const t = this.getTargets(input);
        const mid = (a, b) => Math.round(((a + b) / 2) * 10) / 10;
        // TFI: konservativer Aufbau → untere Zielgrenze (gedeckelt durch Cap).
        const tfi = Math.min(t.tfi.min, t.tfi.cap);
        // Protein/AS + Lipide: Mittelwert der Zielspanne.
        const protein = mid(t.protein.min, t.protein.max);
        const lipids = mid(t.lipidTarget.min, t.lipidTarget.max);
        return {
            day: t.effectiveDay,
            tfi,
            protein,
            lipids,
            rationale: `Tag ${t.effectiveDay}: TFI ${t.tfi.min}–${t.tfi.max} (Start ${tfi}) ml/kg/d · ` +
                       `Protein ${t.protein.min}–${t.protein.max} (Ø ${protein}) g/kg/d · ` +
                       `Lipide ${t.lipidTarget.min}–${t.lipidTarget.max} (Ø ${lipids}) g/kg/d — ` +
                       `Grundlage: hausinterner Standard und ESPGHAN 2018.`
        };
    }

    /**
     * PREDICTIVE — Sodium Intake Trend (v2.1, Modell B: nur Hinweis)
     * Erkennt eine signifikante Steigerung der Na-Zufuhr in den letzten 48h.
     * Wichtig: bezieht sich auf ZUFUHR (mmol/kg/d), nicht auf Serum-Na — die
     * App hat keinen Lab-Input für Serum-Na. Ein starker Anstieg ist aber
     * ein valider Risiko-Trigger („Serum-Na kontrollieren").
     *
     * Trigger (v2.1, lt. EXECUTION-Spec): Steigerung Δ > 5 mmol/kg/d
     *          zwischen aktueller Zufuhr und der von vor 48 h (Tag-2-Vorher).
     *          Modell-B-Wording: „Hinweis, kein Stop-Signal".
     */
    _analyzeSodiumTrend(history, postnatalAge, currentNaIntake) {
        if (!history || typeof history !== 'object') return null;
        const curDay = parseInt(postnatalAge) || 1;
        const dayMinus2 = String(curDay - 2);
        const prevData = history[dayMinus2];
        if (!prevData) return null;
        const prevNa = parseFloat(prevData['input-sodium']);
        if (!isFinite(prevNa)) return null;
        const delta = currentNaIntake - prevNa;
        return {
            currentIntake: Math.round(currentNaIntake * 100) / 100,
            previousIntake: Math.round(prevNa * 100) / 100,
            delta: Math.round(delta * 100) / 100,
            lookbackDays: 2,
            threshold: 5,
            rising: delta > 5
        };
    }

    /**
     * NICU Phase-Klassifikation (Master-Protokoll):
     *   Phase A — Tag 1–7   (Transition, IWL-dominiert, Elektrolyt-Shift)
     *   Phase B — Tag 8–28  (Aufbau, Wachstum, FM85-Eskalation)
     *   Phase C — Tag 29+   (Konsolidierung, ggf. Eiweiß-Supplement)
     */
    _phaseOfCare(postnatalAge) {
        const d = parseInt(postnatalAge) || 1;
        if (d <= 7) return { id: 'A', label: 'Phase A (Tag 1–7, Transition)' };
        if (d <= 28) return { id: 'B', label: 'Phase B (Tag 8–28, Aufbau)' };
        return { id: 'C', label: 'Phase C (Tag 29+, Konsolidierung)' };
    }

    /**
     * NARRATIVE CLINICAL ASSESSMENT (v2.0 — Chief Physician Review)
     * Erzeugt eine kompakte klinische Beurteilung aus dem berechneten Ergebnis.
     * KEIN Zahlen-Dump — sondern Headline + Bullets, die der Oberarzt in der Visite
     * vorliest. Status: 'critical' (rot) | 'attention' (gelb) | 'stable' (grün).
     *
     * Quellen: ESPGHAN 2018 + NICU_NUTRITION_MASTER_PROTOCOL_V2.
     */
    /**
     * v3.6.16: Energie an oder über der Obergrenze des Zielbereichs (nur ab Lebenstag 4; davor ist die Tagesgrenze eine
     * PN-Phasen-Grenze, vgl. getTargets). Dann gibt die App keine Empfehlung zu mehr Anreicherung (FM85, Fortifizierung) ab.
     * Nur bei rein enteraler Ernährung: Läuft noch PN (parenterale Energie > 0), zählt deren Energie mit und sinkt beim
     * Ausschleichen, dann bleibt es bei den bisherigen Empfehlungen.
     */
    _energyAtLimit(kcalPerKg, targets, postnatalAge, parenteralKcalPerKg = 0) {
        const age = Math.max(1, parseInt(postnatalAge, 10) || 1);
        if (Number(parenteralKcalPerKg) > 0) return false;
        return age >= 4 && !!(targets && targets.energy) && Number(kcalPerKg) >= targets.energy.max;
    }

    generateClinicalAssessment(res, input) {
        const r = res.results;
        const c = res.comparisons;
        const phase = this._phaseOfCare(input.postnatalAge);
        const criticals = (res.warnings || []).filter(w => w.startsWith('CRITICAL'));
        const attentions = (res.warnings || []).filter(w => !w.startsWith('CRITICAL'));

        // --- Status-Klassifikation ---
        let status, headline;
        if (criticals.length > 0 || !res.isSafe) {
            status = 'critical';
            headline = criticals.length > 0
                ? `Kritische Befunde (${criticals.length}) — sofortige Re-Evaluation`
                : 'Sicherheits-Limit überschritten — Plan anpassen';
        } else if (attentions.length > 0 ||
                   ['protein', 'energy', 'lipids', 'tfi'].some(k => c[k] && c[k].status !== 'green' && c[k].status !== 'neutral')) {
            status = 'attention';
            headline = 'Aufmerksamkeit erforderlich — gezielte Anpassungen empfohlen';
        } else {
            status = 'stable';
            headline = `${phase.label.split(' (')[0]}: Zufuhr stabil — Targets im Ziel`;
        }

        // --- Narrative Bullets (max. 5, priorisiert nach Schweregrad) ---
        const bullets = [];
        const push = (kind, text) => { if (bullets.length < 5) bullets.push({ kind, text }); };

        // 1) Kritische Befunde zuerst
        criticals.slice(0, 2).forEach(w => push('critical', w.replace(/^CRITICAL:\s*/, '')));

        // 2) Target-Bewertungen (Energie, Protein, Lipide, TFI)
        const targetBullet = (key, label, unit) => {
            const cm = c[key];
            if (!cm || !cm.target || cm.status === 'neutral') return;
            const v = cm.value;
            const t = cm.target;
            if (cm.status === 'green' && v > t.max) {
                push('positive', `${label} ${v} ${unit} → vertretbar (Ziel ${t.min}–${t.max}; ${t.note}).`);
            } else if (cm.status === 'green') {
                push('positive', `${label} ${v} ${unit} → im Ziel (${t.min}–${t.max}).`);
            } else if (v < t.min) {
                push('warning', `${label}-Target unterschritten: ${v} ${unit} (Ziel ${t.min}–${t.max}).`);
            } else if (v > t.max) {
                push('warning', `${label}-Target überschritten: ${v} ${unit} (Ziel ${t.min}–${t.max}).`);
            }
        };
        // Reihenfolge: Protein und Energie sind klinisch wichtigste Treiber
        targetBullet('protein', 'Protein', 'g/kg/d');
        targetBullet('energy', 'Energie', 'kcal/kg/d');
        targetBullet('lipids', 'Lipide', 'g/kg/d');

        // 4) Wachstum (Phase B/C)
        if (phase.id !== 'A' && typeof r.weightVelocity === 'number') {
            if (r.weightVelocity < 0) {
                push('warning', `Gewichtsverlust ${r.weightVelocity} g/kg/d — Trend evaluieren.`);
            } else if (r.weightVelocity >= 15 && r.weightVelocity <= 25) {
                push('positive', `Wachstumsrate ${r.weightVelocity} g/kg/d → physiologisch.`);
            } else if (r.weightVelocity < 15 && phase.id === 'C') {
                push('warning', `Wachstumsstagnation (${r.weightVelocity} g/kg/d)` + (this._energyAtLimit(r.kcalPerKg, res.targets, input.postnatalAge, r.kcalParenteralKg)
                    ? ` — Energie liegt bereits an der Obergrenze (${r.kcalPerKg} kcal/kg/d), keine weitere Anreicherung.`
                    : ' — Fortifizierung prüfen.'));
            }
        }

        // 5) NPC/Protein (energetische Effizienz)
        // v3.6.6/3.6.8: Nur „zu knapp“ (< 20) und nur bei laufender PN. Eine Obergrenze (früher „Verfettungsrisiko“ > 40)
        // gibt es nicht mehr: kein belegter Schwellenwert, reine Muttermilch liegt bei 50–60 kcal/g, siehe REGELWERK 10.3.
        if (bullets.length < 5 && r.npcPerProtein > 0 && r.npcPerProtein < 20 && r.kcalParenteralKg > 0) {
            push('warning', `NPC/Protein ${r.npcPerProtein} kcal/g — Energie zu knapp.`);
        }

        // Wenn nach allem KEIN Bullet, dann positives Default
        if (bullets.length === 0) {
            push('positive', 'Alle ESPGHAN-Targets im Zielbereich, keine CRITICAL-Flags.');
        }

        // --- Predictive Hints (v2.1, Modell B: diagnostische Hinweise, kein Stop) ---
        // Aus der Trend-Analyse (res.predictive) abgeleitet. Bewusst SEPARAT von den
        // bullets (5er-Cap), damit Kern-Safety-Bullets nie verdrängt werden.
        const predictiveHints = [];
        const pred = res.predictive || {};
        if (pred.energyGap && pred.energyGap.critical) {
            predictiveHints.push({
                kind: 'hint',
                text: `Kumulatives Energiedefizit ${pred.energyGap.cumulativeDeficit} kcal/kg über ` +
                      `${pred.energyGap.daysAnalyzed} d (> ${pred.energyGap.threshold} kcal/kg) — ` +
                      `PEW-/Wachstumsrisiko, Energiezufuhr-Trend prüfen.`
            });
        }
        if (pred.sodiumTrend && pred.sodiumTrend.rising) {
            predictiveHints.push({
                kind: 'hint',
                text: `Na-Zufuhr-Anstieg +${pred.sodiumTrend.delta} mmol/kg/d in 48 h ` +
                      `(> ${pred.sodiumTrend.threshold}) — Serum-Natrium kontrollieren.`
            });
        }

        // --- Summary (1–2 Sätze für die "Visite") ---
        let summary;
        if (status === 'critical') {
            summary = `${phase.label}: ${criticals.length} kritische(r) Befund(e). Plan vor nächster Infusionsbestellung überarbeiten.`;
        } else if (status === 'attention') {
            // v3.6.23: Die Abweichungen werden beim Namen genannt. Vorher stand hier „2 Optimierungspunkte — siehe Befunde“,
            // während die Befundliste leer sein konnte (die Aufzählung dazu wird in der Oberfläche nicht mehr gezeigt).
            const NAMEN = { protein: 'Eiweiß', energy: 'Energie', lipids: 'Lipide i. v.', tfi: 'Gesamtflüssigkeit' };
            const abweichungen = ['tfi', 'protein', 'energy', 'lipids']
                .filter(k => c[k] && c[k].target && c[k].status !== 'green' && c[k].status !== 'neutral')
                .map(k => `${NAMEN[k]} ${c[k].value < c[k].target.min ? 'unter' : 'über'} Ziel (${c[k].value}, Ziel ${c[k].target.min}–${c[k].target.max})`);
            const teile = [];
            if (abweichungen.length) teile.push(abweichungen.join('; '));
            if (attentions.length) teile.push(`${attentions.length} Meldung${attentions.length === 1 ? '' : 'en'} in den Befunden`);
            summary = `${phase.label}: ${teile.join(' · ')}.`;
        } else {
            summary = `${phase.label}: Stabile Zufuhr, Plan kann fortgeführt werden.`;
        }

        return {
            status,
            headline,
            summary,
            bullets,
            predictiveHints,
            phase: phase.id,
            phaseLabel: phase.label,
            criticalCount: criticals.length,
            attentionCount: attentions.length
        };
    }

    /**
     * ONE-CLICK CHARTING (v2.0 — Copy for Documentation)
     * Erzeugt einen für die elektronische Patientenakte (EPR) optimierten String,
     * den der Arzt direkt einfügen kann. Format ist kompakt, einzeilig-pro-Domäne,
     * arztverständlich (deutsch, klinische Abkürzungen).
     */
    generateDocumentationString(res, input) {
        const r = res.results;
        const phase = this._phaseOfCare(input.postnatalAge);
        const day = parseInt(input.postnatalAge) || 1;
        const cw = parseFloat(input.currentWeight) || parseFloat(input.birthWeight) || 0;
        const bw = parseFloat(input.birthWeight) || 0;
        const ssw = parseInt(input.ssw) || 0;

        // Korrigiertes GA: ssw + (day-1)/7 (vereinfacht)
        const corrW = ssw + Math.floor((day - 1) / 7);
        const corrD = (day - 1) % 7;
        const corrGA = `${corrW}+${corrD}`;

        // Produkt-Namen aufschlüsseln
        const num = (v, dp = 1) => {
            if (v === null || v === undefined) return '–';
            const n = Number(v);
            if (!isFinite(n)) return '–';
            return n.toFixed(dp);
        };

        const fm85 = parseFloat(input.fm85Percent) || 0;
        const ep = input.selectedEnteralProduct || 'ebm';
        const enteralName = { ebm: 'EBM', bebaFG1: 'Beba FG 1', bebaFG2: 'Beba FG 2',
                              aptamilPre: 'Aptamil Pre', hippPre: 'Hipp Pre', neocate: 'Neocate' }[ep] || ep;
        // v3.6.23: FM85 nur nennen, wenn es auch gerechnet wurde (bei Formelnahrung wird es ignoriert)
        const prep = r.preparation || {};
        const fm85Wirksam = Number(prep.fm85Percent) > 0 ? Number(prep.fm85Percent) : 0;
        const enteralLabel = fm85Wirksam > 0 ? `${enteralName} + FM85 ${fm85Wirksam}%` : enteralName;

        const lipidProd = input.selectedLipidProduct === 'smoflipid20' ? 'SMOFlipid 20%' : 'Standard 20%';
        const sol = input.selectedSolution && input.selectedSolution !== 'none'
            ? ({
                fgMix75: 'FG-Mix 7,5%', ngMix75: 'NG-Mix 7,5%', basisFG: 'Basislösung FG',
                basis100: 'Basis 100', basis120: 'Basis 120', basis150: 'Basis 150',
                basisPeripher: 'Basis peripher'
              }[input.selectedSolution] || input.selectedSolution)
            : 'manuell';
        // v3.6.26: „zentral“ statt „ZVK“, der Zugang kann auch ein Einschwemm- oder Nabelvenenkatheter sein
        const access = input.access === 'central' ? 'zentral' : 'peripher';

        const lines = [];
        lines.push(`Ernährung Tag ${day} (${cw} g, korr. ${corrGA} SSW, ${phase.label}):`);
        lines.push(`- TFI ${num(input.tfi, 0)} ml/kg/d (Gesamtflüssigkeit inkl. enteral, Ziel ${res.targets.tfi.min}–${res.targets.tfi.max})`);

        if (r.enteralDaily > 0 || parseFloat(input.enteralVolume) > 0) {
            const portion = r.singlePortion ? `, ${input.mealFrequency || 8}× ${num(r.singlePortion)} ml` : '';
            const entGoal = r.enteralTarget ? `, Ziel ${r.enteralTarget.min}–${r.enteralTarget.max}` : '';
            lines.push(`- Enteral ${num(input.enteralVolume, 0)} ml/kg/d (${enteralLabel}${portion}${entGoal})`);
        }
        if (r.feedingPaused) {
            lines.push(`- Enteral: Nahrungspause (${r.feedingPauseReason})`);
        }
        // v3.6.23: Anreicherung mit Menge je Mahlzeit dokumentieren (fehlte bisher ganz)
        const anr = [];
        if (fm85Wirksam > 0) {
            anr.push(`FM85 ${num(fm85Wirksam, 1)} % (${num(prep.fm85GramsPerMeal, 2)} g Pulver je Mahlzeit)`);
        }
        if (Number(prep.proteinAddPer100ml) > 0) {
            anr.push(`Eiweiß-Zusatz ${num(prep.proteinAddPer100ml, 2)} g/100 ml (${num(prep.proteinAddGramsPerMeal, 2)} g Eiweiß je Mahlzeit)`);
        }
        if (anr.length) lines.push(`- Anreicherung: ${anr.join(', ')}`);
        // v3.1: Enterale Supplemente separat dokumentieren
        const supp = [];
        if (parseFloat(input.liquigenMlKg) > 0) {
            supp.push(`Liquigen ${num(input.liquigenMlKg, 1)} ml/kg/d (${num(r.liquigenKcalKg, 0)} kcal/kg/d)`);
        }
        if (parseFloat(input.aptamilProteinGKg) > 0) {
            supp.push(`Aptamil Eiweiß+ ${num(input.aptamilProteinGKg, 1)} g/kg/d (${num(r.aptamilProteinNetGKg, 2)} g Protein/kg/d)`);
        }
        if (supp.length) lines.push(`- Supplemente: ${supp.join(', ')}`);

        // v3.6.23: „AS“ nennt die Aminosäuren aus der Infusion (vorher stand hier das Gesamteiweiß inkl. enteral).
        // Läuft Volumen ohne eingetragenen Inhalt (keine Glukose, keine Aminosäuren), wird das so benannt statt „PN … GIR 0,0“.
        if (r.pnDaily > 0) {
            const pnHatInhalt = Number(r.effectiveAS_GKg) > 0 || Number(r.glucoseConc) > 0;
            if (pnHatInhalt) {
                lines.push(`- PN ${num(r.pnDaily, 0)} ml/d (${sol}, ${access}) → Glukose i. v. ${num(r.glucoseIvGKg)} g/kg/d (GIR ${num(r.effectiveGIR)} mg/kg/min), AS ${num(r.effectiveAS_GKg, 2)} g/kg/d`);
            } else {
                lines.push(`- Infusion ${num(r.pnDaily, 0)} ml/d ohne eingetragenen Inhalt (keine Glukose, keine Aminosäuren)`);
            }
        }
        if (r.lipidsPNKg > 0) {
            lines.push(`- Lipide i. v. ${num(r.lipidsPNKg, 1)} g/kg/d (${lipidProd}, ${num(r.lipidVolDaily, 1)} ml/d${r.lipidVitaminDaily > 0 ? ` + VitIntra ${num(r.lipidVitaminDaily, 1)} ml/d` : ''}, ${num(r.rates.lipid, 2)} ml/h über ${this.LIPID_INFUSION_HOURS} h)`);
        }
        // v3.6.23: Eiweiß immer ausweisen, getrennt nach Infusion und enteral (fehlte bei voll enteral ernährten Kindern)
        const eiweissEnteral = Math.max(0, Number(r.proteinTotalGPerKg) - Number(r.effectiveAS_GKg || 0));
        lines.push(`- Eiweiß gesamt ${num(r.proteinTotalGPerKg, 2)} g/kg/d (Infusion ${num(r.effectiveAS_GKg, 2)} / enteral ${num(eiweissEnteral, 2)}${ssw >= 37 ? '' : `; Ziel ${res.targets.protein.min}–${res.targets.protein.max}`})`);

        const caP = r.caPRatio > 0 ? `Ca:P ${num(r.caPRatio, 2)}:1` : 'Ca:P –';
        const paa = r.paaRatio > 0 ? `P:AA ${num(r.paaRatio, 2)} mmol/g` : 'P:AA –';
        lines.push(`- Energie ${num(r.kcalPerKg, 0)} kcal/kg/d (PN ${num(r.kcalParenteralKg, 0)} / Enteral ${num(r.kcalEnteralKg, 0)}) | ${caP} | ${paa}`);

        // v3.6.35: ohne Chlorid und SID. Bei manueller Eingabe ist das Chlorid unbekannt und stand als „Cl 0.0“ in der Akte.
        if (r.effectiveNa > 0 || r.effectiveK > 0) {
            lines.push(`- Elektrolyte: Na ${num(r.totalNaMmolKg ?? r.effectiveNa, 1)} gesamt (PN ${num(r.effectiveNa, 1)}) | K ${num(r.effectiveK, 1)} mmol/kg/d`);
        }

        if (typeof r.weightVelocity === 'number') {
            lines.push(`- Wachstumsrate ${num(r.weightVelocity, 1)} g/kg/d${bw && cw ? ` (BW ${bw} g → akt. ${cw} g)` : ''}`);
        }

        // Beurteilung — narrative Synthese
        const ass = res.assessment;
        if (ass) {
            lines.push('');
            lines.push(`Beurteilung: ${ass.headline}.`);
            if (ass.bullets && ass.bullets.length) {
                ass.bullets.slice(0, 3).forEach(b => lines.push(`  • ${b.text}`));
            }
        }

        return lines.join('\n');
    }

    /**
     * Growth Velocity: g/kg/d
     * Formula: ((weight_today - weight_yesterday) / weight_today) * 1000
     */
    calculateGrowthVelocity(currentWeightG, previousWeightG) {
        if (!previousWeightG || previousWeightG <= 0 || !currentWeightG || currentWeightG <= 0) {
            return null;
        }
        const curr = this._d(currentWeightG);
        const prev = this._d(previousWeightG);
        return curr.minus(prev).div(curr).times(1000).toDecimalPlaces(1).toNumber();
    }

    /**
     * v3.6 — Meldungen strukturiert für die Oberfläche.
     * Aus den Warn-/Erinnerungstexten werden Stufe, Bereich, kurzer Titel und Detail
     * abgeleitet. Die Texte selbst bleiben unverändert in `warnings` und `reminders`
     * (Tests, EPR-Doku); hier wird nur sortiert und gegliedert. Es geht nichts verloren:
     * `text` enthält immer den vollständigen Wortlaut.
     *
     * Stufen (Alarm-Hierarchie, höchste zuerst):
     *   critical  — „CRITICAL:“   sofort handeln, nie eingeklappt
     *   warning   — „Warnung:“    zeitnah prüfen
     *   info      — „Hinweis:“ und alles Übrige; Orientierung, eingeklappt
     *   reminder  — „💡“         Erinnerungen, eingeklappt
     */
    _buildAlerts(warnings, reminders) {
        const DOMAINS = [
            { id: 'growth',      label: 'Wachstum',          re: /SGA|Gewichtsverlust|Geburtsgewicht|Wachstumsrate|Perzentile|Wachstum/ },
            { id: 'pn',          label: 'Glukose & PN',      re: /GIR|Glukose|Hypoglyk|Osmolarit|Ausfällung|Lipid-Volumen|Ca\+P/ },
            { id: 'electrolytes',label: 'Elektrolyte',       re: /Natrium|Na-Zufuhr|Na-Kontrolle|Kalium|Na:Cl|SID|Hypernatri|Calcium|Phosphat|P:AA|Osteopenie/ },
            { id: 'enteral',     label: 'Enteral',           re: /Enteral|enteral|Nahrungspause|Aufbau-Korridor|FM85|Anreicherung|Eiweiß-Zusatz|Zielkorridor/ },
            { id: 'fluid',       label: 'Flüssigkeit',       re: /TFI|Flüssigkeit|Beatmung|Sekundärinfusion|Gesamtvolumen/ },
            { id: 'macro',       label: 'Eiweiß & Energie',  re: /Protein|Eiweiß|Energie|NPC|Lipid|Triglyz|Harnstoff|Verfettung/ }
        ];
        const LEVEL_RANK = { critical: 0, warning: 1, info: 2, reminder: 3 };
        // Eindeutige Leitbegriffe im gesamten Text gewinnen (z. B. Hypernatriämie →
        // Elektrolyte, auch wenn der Titel „TFI < 100“ lautet). Sonst entscheidet der
        // Titel; erst dann der Volltext. Ohne diese Reihenfolge landete „TFI 220 ist
        // sehr hoch“ wegen des Wortes „Serum-Natrium“ im Detail bei den Elektrolyten.
        // v3.6.23: Lipid- und Triglyzerid-Meldungen gehören zu „Eiweiß & Energie“. Vorher landete der Triglyzerid-Hinweis
        // wegen „Geburtsgewicht bis 1000 g“ bei Wachstum und der Lipid-Anteil wegen „(parenteral + enteral)“ bei Enteral.
        const STRONG = [{ id: 'electrolytes', re: /Hypernatri|Hyperkali|Hypokali/ },
                        { id: 'macro', re: /Triglyz|Lipid-Anteil|Lipide i\. v\./ }];
        const domainOf = (text, title) => {
            const strong = STRONG.find(x => x.re.test(text));
            if (strong) return DOMAINS.find(d => d.id === strong.id);
            return DOMAINS.find(d => d.re.test(title)) || DOMAINS.find(d => d.re.test(text)) || { id: 'other', label: 'Sonstiges' };
        };
        const domainRank = id => { const i = DOMAINS.findIndex(d => d.id === id); return i < 0 ? DOMAINS.length : i; };

        // Titel = Text bis zum ersten Gedankenstrich oder Satzende; Rest = Detail.
        const split = text => {
            const cuts = [];
            const dash = text.search(/ [—–] /);
            if (dash > 0) cuts.push({ at: dash, skip: 3 });
            const sent = text.search(/[.!?](\s+(?=[A-ZÄÖÜ(])|$)/);
            if (sent > 0) cuts.push({ at: sent + 1, skip: 1 });
            if (!cuts.length) return { title: text, detail: '' };
            const c = cuts.reduce((a, b) => (a.at <= b.at ? a : b));
            return {
                title: text.slice(0, c.at).replace(/[.!]$/, '').trim(),
                detail: text.slice(c.at + (c.skip === 3 ? 3 : 0)).trim()
            };
        };

        const items = (warnings || []).map(w => {
            const level = w.startsWith('CRITICAL') ? 'critical' : (w.startsWith('Warnung') ? 'warning' : 'info');
            const text = w.replace(/^(CRITICAL|Warnung|Hinweis):\s*/, '');
            const sp = split(text);
            const d = domainOf(text, sp.title);
            return { level, domain: d.id, domainLabel: d.label, ...sp, text };
        });
        const rem = (reminders || []).map(r => {
            const text = r.replace(/^[^\p{L}\p{N}]+/u, '').trim();
            const sp = split(text);
            const d = domainOf(text, sp.title);
            return { level: 'reminder', domain: d.id, domainLabel: d.label, ...sp, text };
        });
        const byPriority = (a, b) => (LEVEL_RANK[a.level] - LEVEL_RANK[b.level]) || (domainRank(a.domain) - domainRank(b.domain));
        items.sort(byPriority);
        rem.sort(byPriority);
        const counts = { critical: 0, warning: 0, info: 0, reminder: rem.length };
        items.forEach(i => { counts[i.level]++; });
        return { items, reminders: rem, counts };
    }

    /**
     * v3.6.13: Rechengewicht in g. Bis einschließlich Lebenstag 10 das größere von Geburts- und aktuellem Gewicht,
     * danach das aktuelle (REGELWERK 17.3). Fehlt das aktuelle Gewicht, gilt das Geburtsgewicht. Gibt 0 zurück, wenn kein
     * Geburtsgewicht vorliegt. Einzige Stelle dieser Regel: calculate() und die Oberfläche (Mengen-Umrechnung) nutzen sie gemeinsam.
     */
    getCalculationWeightG(birthWeight, currentWeight, postnatalAge) {
        const b = parseFloat(birthWeight);
        if (!(b > 0)) return 0;
        const c = parseFloat(currentWeight);
        const cur = c > 0 ? c : b;
        const day = parseInt(postnatalAge, 10);
        return Number.isNaN(day) || day <= 10 ? Math.max(b, cur) : cur;
    }

    /**
     * v3.6.14: FM85-Konzentration (%) aus der Verordnung. Einheiten: 'pct' (Prozent = g Pulver je 100 ml), 'solml' (ml der
     * 50-%-Lösung je Mahlzeit), 'g' (g Pulver je Mahlzeit). mealVolumeMl ist das Nahrungsvolumen je Mahlzeit. null, wenn nicht
     * umrechenbar. Die Grenze 6 % (Validierung in calculate()) gilt danach für den umgerechneten Wert.
     */
    fm85PercentFromDose(value, unit, mealVolumeMl) {
        const v = Number(value);
        if (value === '' || value === null || value === undefined || !Number.isFinite(v)) return null;
        if (unit === 'pct') return new Decimal(v).toDecimalPlaces(2).toNumber();
        const m = Number(mealVolumeMl);
        if (!(m > 0)) return null;
        let grams;
        if (unit === 'solml') grams = new Decimal(v).times(this.FM85_SOLUTION.gPerMl);
        else if (unit === 'g') grams = new Decimal(v);
        else return null;
        return grams.div(m).times(100).toDecimalPlaces(2).toNumber();
    }

    /**
     * v3.6.14: Eiweiß-Zusatz (g Eiweiß je 100 ml) aus der Verordnung. Einheiten: 'per100' (g/100 ml), 'powdermeal' (g Aptamil-
     * Eiweiß+-Pulver je Mahlzeit, 82,1 % Eiweiß), 'solmeal' (ml Eiweißlösung je Mahlzeit, 1 ml = 1 g Eiweiß).
     */
    proteinAddPer100mlFromDose(value, unit, mealVolumeMl) {
        const v = Number(value);
        if (value === '' || value === null || value === undefined || !Number.isFinite(v)) return null;
        if (unit === 'per100') return new Decimal(v).toDecimalPlaces(2).toNumber();
        const m = Number(mealVolumeMl);
        if (!(m > 0)) return null;
        let grams;
        if (unit === 'powdermeal') grams = new Decimal(v).times(this.APTAMIL_PROTEIN_FRACTION);
        else if (unit === 'solmeal') grams = new Decimal(v).times(this.PROTEIN_SOLUTION.gPerMl);
        else return null;
        return grams.div(m).times(100).toDecimalPlaces(2).toNumber();
    }

    /**
     * v3.6.13: Rechnet eine Mengenangabe in ml/kg/d um. Einheiten: 'kgd' (ml/kg/d), 'd' (ml/Tag), 'h' (ml/h),
     * 'meal' (ml je Mahlzeit, mit ctx.mealsPerDay). ctx.weightG ist das Rechengewicht in g. Liefert eine Zahl (3 Nachkommastellen)
     * oder null, wenn nicht umgerechnet werden kann (kein Gewicht, keine Mahlzeitenzahl, keine gültige Zahl).
     * Die Harte-Grenzen-Prüfung in calculate() gilt danach für den umgerechneten Wert (Tippfehlerschutz bleibt erhalten).
     */
    volumeToMlKg(value, unit, ctx = {}) {
        const v = Number(value);
        if (value === '' || value === null || value === undefined || !Number.isFinite(v)) return null;
        if (unit === 'kgd') return new Decimal(v).toDecimalPlaces(3).toNumber();
        const w = Number(ctx.weightG);
        if (!(w > 0)) return null;
        const kg = new Decimal(w).div(1000);
        let perDay;
        if (unit === 'd') perDay = new Decimal(v);
        else if (unit === 'h') perDay = new Decimal(v).times(24);
        else if (unit === 'meal') {
            const m = Number(ctx.mealsPerDay);
            if (!(m > 0)) return null;
            perDay = new Decimal(v).times(m);
        } else return null;
        return perDay.div(kg).toDecimalPlaces(3).toNumber();
    }

    calculate(input) {
        const D = (v) => this._d(v);

        // --- Step 0: Hard Input Validation (Safety-First, vor jeder Berechnung) ---
        // Klinisch/physikalisch unmögliche Werte führen zum sofortigen Abbruch.
        // SIEHE AGENTS.md — dieser Layer ist SAKROSANKT und darf nie entfernt werden.

        // v3.5 (Entscheidung Neonatologe 02.10.2026): Es wird nur mit realem Gewicht
        // gerechnet. Fehlt das Geburtsgewicht — oder ab Lebenstag 2 das aktuelle
        // Gewicht — wird nicht still ein Ersatzwert (1000 g) angenommen, sondern
        // abgebrochen.
        const fehlt = v => v === '' || v === null || v === undefined;
        if (fehlt(input.birthWeight)) {
            throw new ValidationError('Geburtsgewicht fehlt — ohne reales Gewicht wird nicht gerechnet.', 'birthWeight');
        }
        if ((parseInt(input.postnatalAge, 10) || 1) >= 2 && fehlt(input.currentWeight)) {
            throw new ValidationError('Aktuelles Gewicht fehlt — ab Lebenstag 2 wird nur mit gemessenem Gewicht gerechnet.', 'currentWeight');
        }
        const validate = (raw, field, { min, max, minMsg, maxMsg, allowEmpty = true }) => {
            // Leere Strings/null/undefined als "nicht gesetzt" tolerieren (Default-Werte greifen unten)
            if (allowEmpty && (raw === '' || raw === null || raw === undefined)) return;
            const v = parseFloat(raw);
            // Non-numeric (z.B. "abc") → hart abbrechen
            if (raw !== '' && raw !== null && raw !== undefined && isNaN(v)) {
                throw new ValidationError(
                    `${field}: "${raw}" ist keine gültige Zahl.`,
                    field
                );
            }
            if (!isNaN(v) && min !== undefined && v < min) {
                throw new ValidationError(minMsg || `${field} ${v} unterschreitet das Minimum (${min}).`, field);
            }
            if (!isNaN(v) && max !== undefined && v > max) {
                throw new ValidationError(maxMsg || `${field} ${v} überschreitet das Maximum (${max}).`, field);
            }
        };

        // Gewicht & Alter
        validate(input.birthWeight, 'birthWeight', {
            min: 200.0001, max: 8000,
            minMsg: `Geburtsgewicht ${input.birthWeight}g ist klinisch unmöglich (muss > 200g sein).`,
            maxMsg: `Geburtsgewicht ${input.birthWeight}g überschreitet realistisches Maximum (8000g).`
        });
        validate(input.currentWeight, 'currentWeight', {
            min: 0, max: 10000,
            maxMsg: `Aktuelles Gewicht ${input.currentWeight}g überschreitet realistisches Maximum (10000g).`
        });
        validate(input.postnatalAge, 'postnatalAge', {
            min: 0, max: 365,
            maxMsg: `Postnatales Alter ${input.postnatalAge} Tage überschreitet 1 Jahr — Tool nicht validiert.`
        });
        validate(input.ssw, 'ssw', {
            min: 22, max: 44,
            minMsg: `SSW ${input.ssw} < 22 — außerhalb klinisch validierter Grenze.`,
            maxMsg: `SSW ${input.ssw} > 44 — unplausibel.`
        });

        // Flüssigkeit & Glucose
        // v3.1: Hard-Limit von 200 auf 400 ml/kg/d angehoben. Begründung:
        // Frühgeborene in der polyuren Phase (Tag 2–5, extreme Unreife,
        // Hyperglykämie-assoziierte osmotische Diurese) erhalten regelhaft
        // 200–300 ml/kg/d. Der bisherige harte Stopp bei 200 blockierte die
        // Berechnung in genau diesen Situationen. Abgestufte Signalisierung
        // erfolgt jetzt über Warnungen (Hinweis ab 180, Warnung ab 200)
        // statt über einen Berechnungs-Abbruch.
        validate(input.tfi, 'tfi', {
            min: 0, max: this.LIMITS.TFI.max,
            maxMsg: `TFI ${input.tfi} ml/kg/d überschreitet das absolute Maximum (${this.LIMITS.TFI.max} ml/kg/d) — Tippfehler?`
        });
        validate(input.gir, 'gir', {
            min: 0, max: 25,
            maxMsg: `Glukose ${this._gKgD(input.gir)} g/kg/d (GIR ${input.gir} mg/kg/min) überschreitet das realistische Maximum (36 g/kg/d = 25 mg/kg/min) — Tippfehler?`
        });

        // Makronährstoffe — Hard-Limit deutlich über klinischem Max für Fat-Finger-Schutz
        validate(input.protein, 'protein', {
            min: 0, max: 6,
            maxMsg: `Protein ${input.protein} g/kg/d überschreitet jedes klinische Maximum (Tippfehler?).`
        });
        validate(input.lipids, 'lipids', {
            min: 0, max: 6,
            maxMsg: `Lipide ${input.lipids} g/kg/d überschreiten jedes klinische Maximum (Tippfehler?).`
        });

        // Mineralien
        validate(input.calcium, 'calcium', {
            min: 0, max: 200,
            maxMsg: `Calcium ${this._round(input.calcium / this.MOLAR_MASS.CALCIUM, 2)} mmol/kg/d (${this._round(input.calcium, 0)} mg/kg/d) überschreitet realistisches Maximum (5 mmol/kg/d = 200 mg/kg/d) — Tippfehler oder Angabe in mg?`
        });
        validate(input.phosphate, 'phosphate', {
            min: 0, max: 150,
            maxMsg: `Phosphat ${this._round(input.phosphate / this.MOLAR_MASS.PHOSPHORUS, 2)} mmol/kg/d (${this._round(input.phosphate, 0)} mg/kg/d) überschreitet realistisches Maximum (4.8 mmol/kg/d = 150 mg/kg/d) — Tippfehler oder Angabe in mg?`
        });
        validate(input.sodium, 'sodium', { min: 0, max: 15 });
        validate(input.potassium, 'potassium', { min: 0, max: 10 });

        // Enterale Konfiguration
        validate(input.enteralVolume, 'enteralVolume', { min: 0, max: 250 });
        validate(input.fm85Percent, 'fm85Percent', {
            min: 0, max: 6,
            maxMsg: `FM85 ${input.fm85Percent}% überschreitet maximale Dosierung (6%).`
        });
        validate(input.mealFrequency, 'mealFrequency', {
            min: 1, max: 24,
            minMsg: `Mahlzeiten-Frequenz muss ≥ 1 sein.`
        });
        // --- v3.1: Enterale Supplemente ---
        validate(input.liquigenMlKg, 'liquigenMlKg', {
            min: 0, max: 20,
            maxMsg: `Liquigen ${input.liquigenMlKg} ml/kg/d überschreitet realistisches Maximum (20) — Tippfehler?`
        });
        validate(input.proteinAddPer100ml, 'proteinAddPer100ml', {
            min: 0, max: 3,
            maxMsg: `Eiweiss-Zusatz ${input.proteinAddPer100ml} g/100 ml überschreitet realistisches Maximum (3) — Tippfehler?`
        });
        validate(input.proteinAddGKg, 'proteinAddGKg', {
            min: 0, max: 5,
            maxMsg: `Eiweiß-Zusatz ${input.proteinAddGKg} g/kg/d überschreitet realistisches Maximum (5) — Tippfehler?`
        });
        validate(input.aptamilProteinGKg, 'aptamilProteinGKg', {
            min: 0, max: 5,
            maxMsg: `Aptamil Eiweiß+ ${input.aptamilProteinGKg} g/kg/d überschreitet realistisches Maximum (5) — Tippfehler?`
        });

        // Labor
        validate(input.triglycerides, 'triglycerides', { min: 0, max: 2000 });
        validate(input.urea, 'urea', { min: 0, max: 100 });

        // --- R-02: Hard-Limits für bisher ungeprüfte Volumen-/Elektrolyt-Felder ---
        // Schutz vor Tippfehlern (z.B. "20" statt "2.0" ml NaCl).
        validate(input.carrierVolume, 'carrierVolume', {
            min: 0, max: 100,
            maxMsg: `Trägerlösung-Volumen ${input.carrierVolume} ml/kg/d überschreitet realistisches Maximum (100).`
        });
        validate(input.microVolume, 'microVolume', {
            min: 0, max: 50,
            maxMsg: `Mikronährstoff-Volumen ${input.microVolume} ml/d überschreitet realistisches Maximum (50).`
        });
        // v3.6.34: Anteil des Mikronährstoff-Volumens, der in der Fettspritze läuft (fettlösliche Vitamine)
        validate(input.lipidVitaminMlKg, 'lipidVitaminMlKg', {
            min: 0, max: 10,
            maxMsg: `Vitaminvolumen in der Fettspritze ${input.lipidVitaminMlKg} ml/kg/d überschreitet realistisches Maximum (10).`
        });
        validate(input.naclMl, 'naclMl', {
            min: 0, max: 50,
            maxMsg: `NaCl-Zusatz ${input.naclMl} mmol/kg/d überschreitet realistisches Maximum (50) — Tippfehler?`
        });
        validate(input.kclMl, 'kclMl', {
            min: 0, max: 20,
            maxMsg: `KCl-Zusatz ${input.kclMl} mmol/kg/d überschreitet realistisches Maximum (20) — Tippfehler?`
        });
        validate(input.secondaryRateKg, 'secondaryRateKg', {
            min: 0, max: 200,
            maxMsg: `Sekundärinfusion ${input.secondaryRateKg} ml/kg/d überschreitet realistisches Maximum (200).`
        });
        validate(input.hiddenSodiumMmolKg, 'hiddenSodiumMmolKg', {
            min: 0, max: 20,
            maxMsg: `Hidden Sodium ${input.hiddenSodiumMmolKg} mmol/kg/d überschreitet realistisches Maximum (20).`
        });
        validate(input.length, 'length', {
            min: 0, max: 100,
            maxMsg: `Körperlänge ${input.length} cm überschreitet realistisches Maximum (100).`
        });
        validate(input.head, 'head', {
            min: 0, max: 60,
            maxMsg: `Kopfumfang ${input.head} cm überschreitet realistisches Maximum (60).`
        });
        validate(input.previousWeight, 'previousWeight', {
            min: 0, max: 10000,
            maxMsg: `Vortags-Gewicht ${input.previousWeight}g überschreitet realistisches Maximum (10000g).`
        });

        // --- Parse all inputs as Decimal (R-02: über _safeParseNum, garantiert finite numbers) ---
        const sp = (raw, field, opts) => this._safeParseNum(raw, field, opts);

        const birthWeightG = D(sp(input.birthWeight, 'birthWeight', { defaultValue: 1000 }));
        const currentWeightG = D(sp(input.currentWeight, 'currentWeight', { defaultValue: birthWeightG.toNumber() }));
        const postnatalAge = Math.max(1, sp(input.postnatalAge, 'postnatalAge', { defaultValue: 1, integer: true }));
        const ssw = sp(input.ssw, 'ssw', { defaultValue: 28, integer: true });
        // v3.6.24 (Entscheidung des Neonatologen 17.11.2026): Bei Reifgeborenen (ab 37+0 SSW) werden Eiweiß- und
        // Energieziel nicht bewertet. Die Sicherheitsgrenzen (CRITICAL) gelten unverändert.
        const reifgeboren = Number(ssw) >= 37;
        const tfi = D(sp(input.tfi, 'tfi', { defaultValue: 0 }));
        const enteralVolKg = D(sp(input.enteralVolume, 'enteralVolume', { defaultValue: 0 }));
        // v3.4: nicht mehr ganzzahlig — Anreicherung in 0,5-%-Schritten moeglich
        const fm85Eingabe = sp(input.fm85Percent, 'fm85Percent', { defaultValue: 0 });
        // v3.5: FM85 wird nur der Muttermilch zugesetzt. Bei Formelnahrung blieb
        // ein vom Vortag stehendes FM85-Feld sonst in der Zubereitungs-Kachel
        // stehen und wurde am Bett abgewogen, obwohl die Rechnung es ignoriert.
        const fm85Ignoriert = fm85Eingabe > 0 && (input.selectedEnteralProduct || 'ebm') !== 'ebm';
        const fm85Percent = fm85Ignoriert ? 0 : fm85Eingabe;
        const carrierVolKg = D(sp(input.carrierVolume, 'carrierVolume', { defaultValue: 0 }));
        const urea = input.urea !== null && input.urea !== undefined && input.urea !== ''
            ? sp(input.urea, 'urea', { defaultValue: null })
            : null;
        const triglycerides = input.triglycerides !== null && input.triglycerides !== undefined && input.triglycerides !== ''
            ? sp(input.triglycerides, 'triglycerides', { defaultValue: null })
            : null;
        const gir = D(sp(input.gir, 'gir', { defaultValue: 0 }));
        const proteinPNKg = D(sp(input.protein, 'protein', { defaultValue: 0 }));
        const lipidsEntered = D(sp(input.lipids, 'lipids', { defaultValue: 0 }));
        let lipidsPNKg = lipidsEntered;   // v3.6.12: wird auf 0 gesetzt, wenn die Gesamtflüssigkeit kein Volumen dafür frei lässt
        const calciumMgKg = D(sp(input.calcium, 'calcium', { defaultValue: 0 }));
        const phosphateMgKg = D(sp(input.phosphate, 'phosphate', { defaultValue: 0 }));
        const sodiumMmolKg = D(sp(input.sodium, 'sodium', { defaultValue: 0 }));
        const potassiumMmolKg = D(sp(input.potassium, 'potassium', { defaultValue: 0 }));
        const access = input.access || 'peripheral';
        const ventilationStatus = input.ventilationStatus || 'spontaneous';
        const selectedSolution = input.selectedSolution || 'none';
        const selectedEnteralProduct = input.selectedEnteralProduct || 'ebm';
        const selectedLipidProduct = input.selectedLipidProduct || 'standardLipid';
        const mealFrequency = sp(input.mealFrequency, 'mealFrequency', { defaultValue: 8, integer: true });
        const naclMl = D(sp(input.naclMl, 'naclMl', { defaultValue: 0 }));
        const kclMl = D(sp(input.kclMl, 'kclMl', { defaultValue: 0 }));
        const secondarySolution = input.secondarySolution || 'none';
        const secondaryRateKg = D(sp(input.secondaryRateKg, 'secondaryRateKg', { defaultValue: 0 }));
        const hiddenSodiumMmolKg = D(sp(input.hiddenSodiumMmolKg, 'hiddenSodiumMmolKg', { defaultValue: 0 }));
        // v3.1: Enterale Supplemente (Volumen ist im enteralen Volumen enthalten)
        const liquigenMlKg = D(sp(input.liquigenMlKg, 'liquigenMlKg', { defaultValue: 0 }));
        // v3.4: Anreicherung wird als Zielkonzentration im Endprodukt eingegeben
        // (g Eiweiss pro 100 ml). Die Pulvermenge ergibt sich daraus; die direkte
        // Eingabe in g Pulver/kg/d bleibt als Fallback erhalten.
        const proteinAddPer100ml = D(sp(input.proteinAddPer100ml, 'proteinAddPer100ml', { defaultValue: 0 }));
        const APTAMIL_PROTEIN_FRACTION = D('0.821');   // 82,1 g Eiweiss je 100 g Pulver
        let aptamilProteinGKg = D(sp(input.aptamilProteinGKg, 'aptamilProteinGKg', { defaultValue: 0 }));
        // v3.5: Zweite Eingabeform — g Eiweiß je kg und Tag. Vorrang: g/100 ml,
        // dann g/kg/d, dann die direkte Pulvereingabe. Die Station steigert in der
        // Regel bis 2 g/100 ml, deshalb bleibt g/100 ml die Hauptform.
        const proteinAddGKg = D(sp(input.proteinAddGKg, 'proteinAddGKg', { defaultValue: 0 }));
        if (proteinAddPer100ml.gt(0)) {
            aptamilProteinGKg = enteralVolKg.times(proteinAddPer100ml).div(100)
                                            .div(APTAMIL_PROTEIN_FRACTION).toDecimalPlaces(3);
        } else if (proteinAddGKg.gt(0)) {
            aptamilProteinGKg = proteinAddGKg.div(APTAMIL_PROTEIN_FRACTION).toDecimalPlaces(3);
        }
        // v3.2: Bewusste Nahrungspause (NPO). Unterdrückt den Steigerungs-Hinweis
        // und die Ziel-Ampel — der Rechner darf ein bewusst nüchternes Kind
        // (NEC-Verdacht, Instabilität, peri-OP) nicht zum Füttern drängen.
        const feedingPaused = input.feedingPaused === true || input.feedingPaused === 'true';
        const FEED_PAUSE_REASONS = {
            nec: 'NEC-Verdacht / Abdomen auffällig',
            unstable: 'Hämodynamisch instabil',
            periop: 'Peri-operativ',
            other: 'Sonstiger Grund'
        };
        const feedingPauseReason = feedingPaused
            ? (FEED_PAUSE_REASONS[input.feedingPauseReason] || FEED_PAUSE_REASONS.other)
            : null;

        // --- Step 0: Growth Percentile ---
        // v3.5: Die Perzentile bezieht sich auf das KORRIGIERTE Gestationsalter
        // (SSW bei Geburt + vollendete Lebenswochen). Vorher wurde das Alter bei
        // Geburt genommen: ein 26-Wochen-Kind mit 1250 g an Tag 28 erschien als
        // „> 97.“, obwohl es bei 30 Wochen im Bereich 10.–50. liegt.
        const correctedGA = ssw + (postnatalAge - 1) / 7;
        let weightPercentile = 'N/A';
        if (typeof GrowthCalculator !== 'undefined') {
            try {
                weightPercentile = GrowthCalculator.getPercentile('WEIGHT', correctedGA, currentWeightG.toNumber());
            } catch (e) { /* ignore */ }
        }

        // v3.5: SGA-Erkennung. Geburtsgewicht gegen die Fenton-Kurve beim Gestationsalter
        // bei Geburt (Tabelle männlich, wie bei den übrigen Perzentilen; die weibliche
        // Tabelle liegt rund 5 % niedriger).
        let birthWeightPercentile = null;
        let sga = null;
        if (typeof GrowthCalculator !== 'undefined') {
            try {
                const zBirth = GrowthCalculator.calculateZScore('weight', 'male', ssw, birthWeightG.toNumber());
                if (zBirth !== null && isFinite(zBirth)) {
                    birthWeightPercentile = Math.round(GrowthCalculator.zToPercentile(zBirth) * 10) / 10;
                    sga = birthWeightPercentile < this.SGA.severePercentile ? 'severe'
                        : (birthWeightPercentile < this.SGA.percentile ? 'sga' : 'none');
                }
            } catch (e) { /* ignore */ }
        }

        let lengthZScore = null;
        let headZScore = null;
        if (typeof GrowthCalculator !== 'undefined') {
            try {
                const lengthCm = parseFloat(input.length) || null;
                const headCm = parseFloat(input.head) || null;
                if (lengthCm) {
                    lengthZScore = GrowthCalculator.calculateZScore('length', 'male', correctedGA, lengthCm);
                    if (lengthZScore !== null) lengthZScore = Math.round(lengthZScore * 100) / 100;
                }
                if (headCm) {
                    headZScore = GrowthCalculator.calculateZScore('head', 'male', correctedGA, headCm);
                    if (headZScore !== null) headZScore = Math.round(headZScore * 100) / 100;
                }
            } catch (e) { /* ignore */ }
        }

        // --- Step 0b: Growth Velocity ---
        let weightVelocity = 'Initial';
        const previousWeight = input.previousWeight != null ? parseFloat(input.previousWeight) : null;
        let previousWeightImplausible = null;
        if (previousWeight && previousWeight > 0) {
            const tagesAenderungPct = Math.abs(currentWeightG.toNumber() - previousWeight) / previousWeight * 100;
            if (currentWeightG.gt(0) && tagesAenderungPct > this.WEIGHT_COURSE.maxDailyChangePercent) {
                previousWeightImplausible = { previous: previousWeight, current: currentWeightG.toNumber(), percent: Math.round(tagesAenderungPct) };
            } else {
                const gv = this.calculateGrowthVelocity(currentWeightG.toNumber(), previousWeight);
                if (gv !== null) {
                    weightVelocity = gv;
                }
            }
        } else if (input.weightVelocity !== undefined && input.weightVelocity !== 'Initial') {
            weightVelocity = input.weightVelocity;
        }

        // --- Step 1: Weight Logic ---
        const calculationWeightG = D(this.getCalculationWeightG(birthWeightG.toNumber(), currentWeightG.toNumber(), postnatalAge));
        const weightKg = calculationWeightG.div(1000);

        // --- Step 2: Targets ---
        let targets = this.getTargets(input);   // Eiweiß/Energie nach Ernährungsweg folgen in Step 6 (_applyRouteTargets)

        // --- Step 3b: Secondary Infusion ---
        let secondaryGlucoseGKg = D(0);
        let secondaryNaMmolKg = D(0);
        let secondaryClMmolKg = D(0);
        let secondaryOsmolarity = 0;    // v3.6.3: Osmolarität der Sekundärlösung selbst (Faustformel wie PN)
        let secondaryName = '';
        let secondaryKMmolKg = D(0);    // v3.6.3: Sterofundin enthält Kalium und Calcium
        let secondaryCaMmolKg = D(0);
        const secondaryDaily = weightKg.times(secondaryRateKg).toDecimalPlaces(1);

        if (secondarySolution !== 'none' && secondaryRateKg.gt(0) && typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.secondarySolutions) {
            const secSol = window.NeoProducts.secondarySolutions.find(s => s.id === secondarySolution);
            if (secSol && secSol.per100ml) {
                // Calculate contributions per kg using Decimal.js
                const glucosePer100 = D(secSol.per100ml.glucose_g);
                const naPer100 = D(secSol.per100ml.sodium_mmol);
                const clPer100 = D(secSol.per100ml.chloride_mmol);
                const kPer100 = D(secSol.per100ml.potassium_mmol || 0);
                const caPer100 = D(secSol.per100ml.calcium_mmol || 0);

                secondaryName = secSol.name;
                // Glukose [g/l] × 5 + (Na + K) [mmol/l] × 2 — gleiche Faustformel wie bei der PN
                secondaryOsmolarity = glucosePer100.times(10).times(5).plus(naPer100.plus(kPer100).times(10).times(2)).toDecimalPlaces(0).toNumber();
                secondaryKMmolKg = secondaryRateKg.times(kPer100).div(100).toDecimalPlaces(3);
                secondaryCaMmolKg = secondaryRateKg.times(caPer100).div(100).toDecimalPlaces(3);
                secondaryGlucoseGKg = secondaryRateKg.times(glucosePer100).div(100).toDecimalPlaces(3);
                secondaryNaMmolKg = secondaryRateKg.times(naPer100).div(100).toDecimalPlaces(2);
                secondaryClMmolKg = secondaryRateKg.times(clPer100).div(100).toDecimalPlaces(2);
            }
        }

        // --- Step 4: Volumes ---
        // R-04: Lipid volume = lipids (g/kg) * weightKg / lipidConcentration (g/ml)
        // Both SMOFlipid 20% and Standard 20% = 20g fat per 100ml = 0.2 g/ml
        let lipidFatPer100ml = D(20);
        if (typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.lipidProducts) {
            const lp = window.NeoProducts.lipidProducts.find(p => p.id === selectedLipidProduct);
            if (lp && lp.fatPer100ml) lipidFatPer100ml = D(lp.fatPer100ml);
        }
        // lipidVolDaily (ml) = lipids_g_kg * weightKg / (fatPer100ml / 100)
        // = lipids_g_kg * weightKg * 100 / fatPer100ml
        let lipidVolDaily = lipidsPNKg.times(weightKg).times(100).div(lipidFatPer100ml).toDecimalPlaces(1);

        const microVolKg = D(parseFloat(input.microVolume) || 0);
        const totalDailyFluid = weightKg.times(tfi).toDecimalPlaces(1);
        const enteralDaily = weightKg.times(enteralVolKg).toDecimalPlaces(1);
        const carrierDaily = weightKg.times(carrierVolKg).toDecimalPlaces(1);
        const microDaily = weightKg.times(microVolKg).toDecimalPlaces(1);
        // R-07: Secondary infusion subtracts from available PN capacity
        const pnDailyGrossRaw = totalDailyFluid.minus(enteralDaily).minus(carrierDaily).minus(secondaryDaily).minus(microDaily);
        const pnVolumeOverflow = pnDailyGrossRaw.lt(0);
        // v3.6.18: Tatsächliche Gesamtmenge. Die Gesamtflüssigkeit (TFI) ist die Summe aus Infusion und Teilen; die Teile
        // (enteral, Spülflüssigkeit, Sekundärinfusion, Mikro) stecken darin. Übersteigt ihre Summe den eingetragenen Wert,
        // prüfen Beatmungs-CRITICAL und TFI-Hinweise mit der Summe, damit eine zu knapp eingetragene Gesamtflüssigkeit
        // die Beatmungsgrenze nicht verdeckt.
        const partsKg = enteralVolKg.plus(carrierVolKg).plus(secondaryRateKg).plus(microVolKg).toDecimalPlaces(3);
        const tfiEffective = Decimal.max(tfi, partsKg);
        const tfiFromParts = partsKg.gt(tfi);
        const pnDailyGross = Decimal.max(0, pnDailyGrossRaw).toDecimalPlaces(1);
        // R-04: PN-Netto = Gross PN minus lipid volume
        const pnDaily = Decimal.max(0, pnDailyGross.minus(lipidVolDaily)).toDecimalPlaces(1);
        const lipidExceedsPN = lipidVolDaily.gt(pnDailyGross) && pnDailyGross.gt(0);
        // v3.6.12: Lässt die Gesamtflüssigkeit gar kein Volumen für die Lipide frei (Gesamtflüssigkeit = Milch + Sekundärinfusion + ...),
        // können sie nicht laufen. Sie zählen dann weder zur Energie noch zu den Summen (gleiches Prinzip wie die übrigen PN-Felder
        // ohne PN-Volumen, BLIND-1). Vorher wurde ein stehengebliebener Standardwert (1 g/kg/d) still als 9 kcal/kg/d mitgerechnet.
        const lipidsNoRoom = lipidsEntered.gt(0) && pnDailyGross.lte(0);
        const lipidNoRoomMlKg = lipidsEntered.times(100).div(lipidFatPer100ml).toDecimalPlaces(1);
        if (lipidsNoRoom) {
            lipidsPNKg = D(0);
            lipidVolDaily = D(0);
        }
        // v3.6.34: Fettspritze = Lipide + fettlösliche Vitamine (wie auf dem Verordnungsblatt der Station). Nur für die Laufrate:
        // Das Vitaminvolumen steckt bereits in microVolume und wird bei Gesamtflüssigkeit und PN-Rest nicht noch einmal gezählt.
        const lipidVitaminDaily = lipidVolDaily.gt(0)
            ? weightKg.times(D(parseFloat(input.lipidVitaminMlKg) || 0)) : D(0);
        const lipidSyringeDaily = lipidVolDaily.plus(lipidVitaminDaily);

        // --- Step 3: Solution Configurator ---
        // BLIND-1 Guard: When PN volume = 0, manual PN inputs must not contribute
        const hasPNVolume = pnDaily.gt(0);

        let effectiveAS = hasPNVolume ? proteinPNKg : D(0);
        let effectiveGlucose = D(0);
        let effectiveNa = hasPNVolume ? sodiumMmolKg.plus(naclMl) : naclMl;
        let effectiveK = hasPNVolume ? potassiumMmolKg.plus(kclMl) : kclMl;
        let effectiveCa_mmol = hasPNVolume ? calciumMgKg.div(this.MOLAR_MASS.CALCIUM) : D(0);
        let effectiveP_mmol = hasPNVolume ? phosphateMgKg.div(this.MOLAR_MASS.PHOSPHORUS) : D(0);
        let effectiveGIR = hasPNVolume ? gir : D(0);
        let solutionMicro = null;
        let useSolution = false;

        if (selectedSolution !== 'none' && typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.parenteralSolutions) {
            const solution = window.NeoProducts.parenteralSolutions.find(s => s.id === selectedSolution);
            if (solution && solution.targetVolume && solution.perKgAtTarget) {
                useSolution = true;
                const targetVol = D(solution.targetVolume);
                const scaleFactor = weightKg.gt(0) && targetVol.gt(0)
                    ? pnDaily.div(targetVol.times(weightKg))
                    : D(0);

                effectiveAS = D(solution.perKgAtTarget.aminoAcids).times(scaleFactor).toDecimalPlaces(2);
                effectiveGlucose = D(solution.perKgAtTarget.glucose).times(scaleFactor).toDecimalPlaces(2);
                effectiveNa = D(solution.perKgAtTarget.sodium).times(scaleFactor).plus(naclMl).toDecimalPlaces(2);
                effectiveK = D(solution.perKgAtTarget.potassium).times(scaleFactor).plus(kclMl).toDecimalPlaces(2);
                effectiveCa_mmol = D(solution.perKgAtTarget.calcium).times(scaleFactor).toDecimalPlaces(4);
                effectiveP_mmol = D(solution.perKgAtTarget.phosphate).times(scaleFactor).toDecimalPlaces(4);

                if (solution.micronutrients) {
                    solutionMicro = solution.micronutrients;
                }
            }
        }

        if (!useSolution) {
            // GIR-based glucose: (GIR * 1440) / 1000 = g/kg/d
            effectiveGlucose = hasPNVolume ? gir.times(1440).div(1000).toDecimalPlaces(2) : D(0);
        }

        // Add secondary glucose to total glucose (for GIR calculation and energy)
        const totalGlucoseGKg = effectiveGlucose.plus(secondaryGlucoseGKg).toDecimalPlaces(2);

        // --- Step 5: GIR and Glucose ---
        if (useSolution) {
            // Reverse-calc GIR from solution glucose (PN only, not secondary)
            effectiveGIR = effectiveGlucose.times(1000).div(1440).toDecimalPlaces(2);
        }
        // For manual mode, effectiveGIR is already set via hasPNVolume guard above
        
        // Recalculate effective GIR including secondary glucose
        const totalGIR = totalGlucoseGKg.times(1000).div(1440).toDecimalPlaces(2);

        // v3.6.3: Konzentration und Osmolarität beschreiben den PN-BEUTEL. Glukose, Natrium und Kalium
        // einer Sekundärinfusion (eigene Leitung) gehören nicht hinein; sie wurden bisher durch das
        // kleine Rest-Volumen der PN geteilt (Sterofundin 1 ml/h ohne PN: Osmolarität 71 000 mOsm/l).
        const pnGlucoseG = effectiveGlucose.times(weightKg).toDecimalPlaces(2);
        const glucoseConc = pnDaily.gt(0)
            ? pnGlucoseG.div(pnDaily).times(100).toDecimalPlaces(1)
            : D(0);

        // --- Step 6: Lipid Energy ---
        // SMOFlipid 20%: consistently 20g fat/100ml, 10 kcal/g
        let kcalPerGFat = D(this.CALORIES.LIPIDS_STANDARD);
        if (typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.lipidProducts) {
            const lipidProduct = window.NeoProducts.lipidProducts.find(p => p.id === selectedLipidProduct);
            if (lipidProduct && lipidProduct.kcalPerGFat) {
                kcalPerGFat = D(lipidProduct.kcalPerGFat);
            }
        }
        if (selectedLipidProduct === 'smoflipid20') {
            kcalPerGFat = D(this.CALORIES.LIPIDS_SMOFLIPID);
        }

        // --- Step 7: Enteral Nutrition ---
        let enteralProteinGKg = D(0);
        let enteralKcalKg = D(0);
        let enteralFatGKg = D(0);
        let enteralCarbsGKg = D(0);
        let enteralNaMmolKg = D(0);

        let baseProteinPer100 = D('1.13');
        let baseKcalPer100 = D(71);

        if (typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.enteralProducts) {
            const enteralProduct = window.NeoProducts.enteralProducts.find(p => p.id === selectedEnteralProduct);
            if (enteralProduct && enteralProduct.per100ml) {
                baseProteinPer100 = D(enteralProduct.per100ml.protein);
                baseKcalPer100 = D(enteralProduct.per100ml.kcal);
                const baseFatPer100 = D(enteralProduct.per100ml.fat || 0);
                const baseCarbsPer100 = D(enteralProduct.per100ml.carbs || 0);
                const baseNaMgPer100 = D(enteralProduct.per100ml.sodium_mg || 0);
            }
        }

        if (selectedEnteralProduct === 'ebm' && enteralVolKg.gt(0) && fm85Percent > 0) {
            // FM85 fortification — full nutrient model
            const F = this.FM85_PER_PERCENT;
            const fortifiedProtein = D('1.13').plus(D(fm85Percent).times(F.protein));
            enteralProteinGKg = enteralVolKg.times(fortifiedProtein).div(100).toDecimalPlaces(3);
            const fortifiedKcal = D(71).plus(D(fm85Percent).times(F.kcal));
            enteralKcalKg = enteralVolKg.times(fortifiedKcal).div(100).toDecimalPlaces(2);
            const fortifiedFat = D('4.03').plus(D(fm85Percent).times(F.fat));
            enteralFatGKg = enteralVolKg.times(fortifiedFat).div(100).toDecimalPlaces(3);
            const fortifiedCarbs = D('7.0').plus(D(fm85Percent).times(F.carbs));
            enteralCarbsGKg = enteralVolKg.times(fortifiedCarbs).div(100).toDecimalPlaces(3);
            const fortifiedNaMg = D(7).plus(D(fm85Percent).times(F.naMg));
            enteralNaMmolKg = enteralVolKg.times(fortifiedNaMg).div(100).div(23).toDecimalPlaces(3);
        } else {
            enteralProteinGKg = enteralVolKg.times(baseProteinPer100).div(100).toDecimalPlaces(3);
            enteralKcalKg = enteralVolKg.times(baseKcalPer100).div(100).toDecimalPlaces(2);

            if (typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.enteralProducts) {
                const ep2 = window.NeoProducts.enteralProducts.find(p => p.id === selectedEnteralProduct);
                if (ep2 && ep2.per100ml) {
                    enteralFatGKg = enteralVolKg.times(D(ep2.per100ml.fat || 0)).div(100).toDecimalPlaces(3);
                    enteralCarbsGKg = enteralVolKg.times(D(ep2.per100ml.carbs || 0)).div(100).toDecimalPlaces(3);
                    enteralNaMmolKg = enteralVolKg.times(D(ep2.per100ml.sodium_mg || 0)).div(100).div(23).toDecimalPlaces(3);
                }
            }
        }

        // --- AUDIT: Enteral Ca/P contribution (Osteopenie-Prävention) ---
        let enteralCaMgKg = D(0);
        let enteralPMgKg = D(0);
        if (typeof window !== 'undefined' && window.NeoProducts && window.NeoProducts.enteralProducts) {
            const ep = window.NeoProducts.enteralProducts.find(p => p.id === selectedEnteralProduct);
            if (ep && ep.per100ml) {
                let basePMg = D(ep.per100ml.phosphorus_mg || 0);
                let baseCaMg = D(ep.per100ml.calcium_mg || (selectedEnteralProduct === 'ebm' ? 28 : 0));
                if (selectedEnteralProduct === 'ebm' && fm85Percent > 0) {
                    baseCaMg = baseCaMg.plus(D(fm85Percent).times(this.FM85_PER_PERCENT.caMg));
                    basePMg = basePMg.plus(D(fm85Percent).times(this.FM85_PER_PERCENT.pMg));
                }
                enteralPMgKg = enteralVolKg.times(basePMg).div(100).toDecimalPlaces(2);
                enteralCaMgKg = enteralVolKg.times(baseCaMg).div(100).toDecimalPlaces(2);
            }
        }

        // --- Step 7b: Enterale Supplemente (v3.1) ---
        // Liquigen (MCT 50 %): 100 ml = 450 kcal, 50 g Fett, 0 g Protein,
        //   0 g KH, 5 mg Na. Wird der Nahrung zugemischt → kein zusätzliches TFI.
        // Aptamil Eiweiß+: 100 g Pulver = 338 kcal, 82,1 g Protein,
        //   776 mg Na, 1226 mg Ca, 524 mg P.
        const liquigenKcalKg = liquigenMlKg.times('4.5').toDecimalPlaces(2);
        const liquigenFatGKg = liquigenMlKg.times('0.5').toDecimalPlaces(3);
        const liquigenNaMmolKg = liquigenMlKg.times('0.05').div(23).toDecimalPlaces(4);

        const aptamilKcalKg = aptamilProteinGKg.times('3.38').toDecimalPlaces(2);
        const aptamilProteinNetGKg = aptamilProteinGKg.times('0.821').toDecimalPlaces(3);
        const aptamilNaMmolKg = aptamilProteinGKg.times('7.76').div(23).toDecimalPlaces(4);
        const aptamilCaMgKg = aptamilProteinGKg.times('12.26').toDecimalPlaces(2);
        const aptamilPMgKg = aptamilProteinGKg.times('5.24').toDecimalPlaces(2);

        const supplementKcalKg = liquigenKcalKg.plus(aptamilKcalKg).toDecimalPlaces(2);

        // In die enteralen Summen einrechnen
        enteralProteinGKg = enteralProteinGKg.plus(aptamilProteinNetGKg).toDecimalPlaces(3);
        enteralKcalKg = enteralKcalKg.plus(supplementKcalKg).toDecimalPlaces(2);
        enteralFatGKg = enteralFatGKg.plus(liquigenFatGKg).toDecimalPlaces(3);
        enteralNaMmolKg = enteralNaMmolKg.plus(liquigenNaMmolKg).plus(aptamilNaMmolKg).toDecimalPlaces(3);
        enteralCaMgKg = enteralCaMgKg.plus(aptamilCaMgKg).toDecimalPlaces(2);
        enteralPMgKg = enteralPMgKg.plus(aptamilPMgKg).toDecimalPlaces(2);

        // Effective Ca/P in mg/kg/d AND mmol/kg/d (PN only)
        const effectiveCaMg = effectiveCa_mmol.times(this.MOLAR_MASS.CALCIUM).toDecimalPlaces(1);
        const effectivePMg = effectiveP_mmol.times(this.MOLAR_MASS.PHOSPHORUS).toDecimalPlaces(1);
        const effectiveCaMmol = effectiveCa_mmol.toDecimalPlaces(3);
        const effectivePMmol = effectiveP_mmol.toDecimalPlaces(3);

        // Total Ca/P (PN + Enteral) for metabolic bone disease assessment
        // v3.6.3: Calcium aus einer Sekundärinfusion (Sterofundin) zählt zur Gesamtzufuhr, nicht zur
        // PN-Konzentration (Ausfällungsprüfung bezieht sich nur auf den PN-Beutel).
        const secondaryCaMg = secondaryCaMmolKg.times(this.MOLAR_MASS.CALCIUM);
        const totalCaMgKg = effectiveCaMg.plus(enteralCaMgKg).plus(secondaryCaMg).toDecimalPlaces(1);
        const totalPMgKg = effectivePMg.plus(enteralPMgKg).toDecimalPlaces(1);
        const totalCaMmolKg = totalCaMgKg.div(this.MOLAR_MASS.CALCIUM).toDecimalPlaces(3);
        const totalPMmolKg = totalPMgKg.div(this.MOLAR_MASS.PHOSPHORUS).toDecimalPlaces(3);

        // PN-Beutel-Werte vor Zusatz der Sekundärinfusion festhalten (Osmolarität, Schritt 10)
        const pnNaMmolKg = effectiveNa;
        const pnKMmolKg = effectiveK;

        // Add secondary Na + Cl to electrolyte balance
        effectiveNa = effectiveNa.plus(secondaryNaMmolKg).plus(hiddenSodiumMmolKg).toDecimalPlaces(2);
        // v3.6.3: Kalium aus einer Sekundärinfusion wird wie Natrium zur Elektrolytbilanz gerechnet
        // und löst damit auch die Kaliumregeln aus (kaliumfreie Tage 1–2, Obergrenze).
        effectiveK = effectiveK.plus(secondaryKMmolKg).toDecimalPlaces(2);
        const effectiveCl = naclMl.plus(kclMl).plus(secondaryClMmolKg).toDecimalPlaces(2);

        // v3.2: Gesamt-Natrium = parenteral + enteral.
        // `effectiveNa` bleibt bewusst der reine PN-Wert (bestehende Osmolaritäts-
        // und Lösungs-Logik hängt daran). Für klinische Bewertung, Warnungen und
        // den Sodium-Trend gilt der Gesamtwert — ein Kind auf Vollnahrung bezieht
        // sein Natrium sonst unsichtbar über die (fortifizierte) Milch.
        const totalNaMmolKg = effectiveNa.plus(enteralNaMmolKg).toDecimalPlaces(2);

        // --- AUDIT: SID-light (Strong Ion Difference) ---
        // SID = (Na + K) - Cl [mmol/kg/d] — proxy for metabolic acid-base
        const sidLight = effectiveNa.plus(effectiveK).minus(effectiveCl).toDecimalPlaces(2);

        // --- Step 8: Totals ---
        const proteinTotalGKg = effectiveAS.plus(enteralProteinGKg).toDecimalPlaces(2);
        // v3.6.36: Eiweiß- und Energieziel nach Ernährungsweg (nicht bei Reifgeborenen, dort wird nicht bewertet)
        if (!reifgeboren) {
            targets = this._applyRouteTargets(targets, {
                day: postnatalAge,
                birthWeightG: birthWeightG.toNumber(),
                enteralMlKg: enteralVolKg.toNumber(),
                totalMlKg: tfiEffective.toNumber(),
                enteralProteinGKg: enteralProteinGKg.toNumber()
            });
        }

        // Total glucose intake: PN glucose + enteral carbs (approximated as glucose equivalent)
        const totalGlucoseIntakeGKg = totalGlucoseGKg.plus(enteralCarbsGKg).toDecimalPlaces(2);
        const totalGIRIncEnteral = totalGlucoseIntakeGKg.times(1000).div(1440).toDecimalPlaces(1);

        const totalLipidsGKg = lipidsPNKg.plus(enteralFatGKg).toDecimalPlaces(2);

        // P:AA Ratio: mmol total phosphate / g total protein — target ≥ 1.0
        let paaRatio = D(0);
        if (proteinTotalGKg.gt(0)) {
            paaRatio = totalPMmolKg.div(proteinTotalGKg).toDecimalPlaces(2);
        }

        // Energy from total glucose (PN + secondary)
        const kcalGlucose = totalGlucoseGKg.times(this.CALORIES.GLUCOSE).toDecimalPlaces(1);
        const kcalLipid = lipidsPNKg.times(kcalPerGFat).toDecimalPlaces(1);
        const kcalProteinPN = effectiveAS.times(this.CALORIES.PROTEIN).toDecimalPlaces(1);
        const kcalParenteralKg = kcalGlucose.plus(kcalLipid).plus(kcalProteinPN).toDecimalPlaces(1);
        const kcalEnteralKg = enteralKcalKg.toDecimalPlaces(1);
        const kcalPerKg = kcalParenteralKg.plus(kcalEnteralKg).toDecimalPlaces(1);

        // --- NPC Ratio (Non-Protein Calories) ---
        const npcTotal = kcalGlucose.plus(kcalLipid).toDecimalPlaces(1);
        let npcLipidPercent = D(0);
        let npcGlucosePercent = D(0);
        if (npcTotal.gt(0)) {
            npcLipidPercent = kcalLipid.div(npcTotal).times(100).toDecimalPlaces(1);
            npcGlucosePercent = kcalGlucose.div(npcTotal).times(100).toDecimalPlaces(1);
        }

        // --- NPC/P Ratio (Energy Efficiency) ---
        const enteralProteinKcal = enteralProteinGKg.times(this.CALORIES.PROTEIN);
        const enteralNonProteinKcal = kcalEnteralKg.gt(0) ? Decimal.max(0, kcalEnteralKg.minus(enteralProteinKcal)) : D(0);
        const npcTotalAll = npcTotal.plus(enteralNonProteinKcal).toDecimalPlaces(1);
        let npcPerProtein = D(0);
        if (proteinTotalGKg.gt(0)) {
            npcPerProtein = npcTotalAll.div(proteinTotalGKg).toDecimalPlaces(1);
        }

        // v3.6.9: Fett- und Kohlenhydratanteil an der GESAMTEN Nicht-Eiweiß-Energie (parenteral + enteral).
        // `npcLipidPercent`/`npcGlucosePercent` bleiben die reinen PN-Werte (Verträglichkeit der Infusion).
        const enteralFatKcal = Decimal.min(enteralFatGKg.times(9), enteralNonProteinKcal);
        let npcLipidPercentTotal = D(0);
        let npcGlucosePercentTotal = D(0);
        if (npcTotalAll.gt(0)) {
            npcLipidPercentTotal = kcalLipid.plus(enteralFatKcal).div(npcTotalAll).times(100).toDecimalPlaces(1);
            npcGlucosePercentTotal = D(100).minus(npcLipidPercentTotal).toDecimalPlaces(1);
        }

        // --- Step 9: Ca:P Ratio (molar) — TOTAL (PN + Enteral) ---
        let caPRatio = D(0);
        if (totalPMmolKg.gt(0)) {
            caPRatio = totalCaMmolKg.div(totalPMmolKg).toDecimalPlaces(2);
        }

        // --- Step 10: Osmolarity (+ Breakdown für UI/Klinische Tiefe) ---
        // Beiträge der Hauptkomponenten zur Gesamt-Osmolarität (Glukose, AS, Na, K).
        // Rein deskriptiv — keine Dosierungsempfehlung. Faustformel:
        //   Glukose-Beitrag  = [g/l] × 5
        //   AS-Beitrag       = [g/l] × 10
        //   Na-Beitrag       = [mmol/l] × 2  (NaCl dissoziiert → 2 osmotisch aktive Teilchen)
        //   K-Beitrag        = [mmol/l] × 2
        let osmolarity = D(0);
        let osmolarityBreakdown = {
            glucose: 0, protein: 0, sodium: 0, potassium: 0, total: 0
        };
        if (pnDaily.gt(0)) {
            const pnLiters = pnDaily.div(1000);
            const glucoseGL = pnGlucoseG.div(pnLiters);
            const proteinGL = effectiveAS.times(weightKg).div(pnLiters);
            const naMmolL = pnNaMmolKg.times(weightKg).div(pnLiters);
            const kMmolL = pnKMmolKg.times(weightKg).div(pnLiters);
            const osmGlucose = glucoseGL.times(5);
            const osmProtein = proteinGL.times(10);
            const osmSodium = naMmolL.times(2);
            const osmPotassium = kMmolL.times(2);
            osmolarity = osmGlucose.plus(osmProtein).plus(osmSodium).plus(osmPotassium).toDecimalPlaces(0);
            osmolarityBreakdown = {
                glucose: osmGlucose.toDecimalPlaces(0).toNumber(),
                protein: osmProtein.toDecimalPlaces(0).toNumber(),
                sodium: osmSodium.toDecimalPlaces(0).toNumber(),
                potassium: osmPotassium.toDecimalPlaces(0).toNumber(),
                total: osmolarity.toNumber()
            };
        }

        // v3.5: FM85-Empfehlungen nur für die Population der ESPGHAN-Position (< 1800 g)
        const fortifierIndiziert = birthWeightG.lt(this.FORTIFIER.maxBirthWeight);

        // --- Step 11: Meal Portions & Reminders ---
        const singlePortion = mealFrequency > 0
            ? enteralDaily.div(mealFrequency).toDecimalPlaces(1)
            : D(0);

        // --- v3.4: Zubereitung — was am Bett abgewogen wird ---
        // Rechnet die Zielkonzentration in Pulvermengen um, pro Mahlzeit und
        // pro Tag. FM85: x % entspricht x g auf 100 ml (Hausregel: 4 % = 1 g
        // auf 25 ml). Aptamil Eiweiss+: 82,1 g Eiweiss je 100 g Pulver.
        const fm85GramsPerDay  = enteralDaily.times(fm85Percent).div(100).toDecimalPlaces(2);
        const fm85GramsPerMeal = singlePortion.times(fm85Percent).div(100).toDecimalPlaces(2);
        const proteinPowderPerDay = weightKg.times(aptamilProteinGKg).toDecimalPlaces(2);
        const proteinPowderPerMeal = mealFrequency > 0
            ? proteinPowderPerDay.div(mealFrequency).toDecimalPlaces(2)
            : D(0);
        // v3.5: Eiweißzusatz zusätzlich als Menge Eiweiß und als Volumen der
        // Hauslösung (1 g Eiweiß = 1 ml). Das ist die Menge, die tatsächlich
        // aufgezogen wird — nicht zu verwechseln mit dem Nahrungsvolumen je Mahlzeit.
        const proteinAddGramsPerDay = weightKg.times(aptamilProteinNetGKg).toDecimalPlaces(3);
        const proteinAddGramsPerMeal = mealFrequency > 0
            ? proteinAddGramsPerDay.div(mealFrequency).toDecimalPlaces(3) : D(0);
        const proteinSolutionMlPerDay = proteinAddGramsPerDay.div(this.PROTEIN_SOLUTION.gPerMl).toDecimalPlaces(2);
        const proteinSolutionMlPerMeal = proteinAddGramsPerMeal.div(this.PROTEIN_SOLUTION.gPerMl).toDecimalPlaces(3);
        // Tatsaechliche Zielkonzentration, auch wenn direkt in g Pulver/kg/d
        // eingegeben wurde (Rueckrechnung fuer die Anzeige).
        const effProteinAddPer100ml = proteinAddPer100ml.gt(0)
            ? proteinAddPer100ml
            : (enteralVolKg.gt(0)
                ? aptamilProteinGKg.times(APTAMIL_PROTEIN_FRACTION).times(100).div(enteralVolKg).toDecimalPlaces(2)
                : D(0));
        // Resultierendes Eiweiss je 100 ml im fertig angerichteten Produkt
        const proteinPer100mlFinal = enteralVolKg.gt(0)
            ? enteralProteinGKg.times(100).div(enteralVolKg).toDecimalPlaces(2)
            : D(0);
        // v3.6.14: Was in der Verordnung steht und was die fertige Nahrung enthält
        const fm85SolutionMlPerMeal = fm85GramsPerMeal.div(this.FM85_SOLUTION.gPerMl).toDecimalPlaces(2);
        const fm85SolutionMlPerDay = fm85GramsPerDay.div(this.FM85_SOLUTION.gPerMl).toDecimalPlaces(2);
        const kcalPer100mlFinal = enteralVolKg.gt(0)
            ? kcalEnteralKg.times(100).div(enteralVolKg).toDecimalPlaces(0)
            : D(0);
        // Spielraum bis zur Eiweiß-Obergrenze (Gesamtzufuhr), ausgedrückt als zusätzliche Konzentration und als FM85-Prozent
        const proteinHeadroomGKg = Decimal.max(0, D(this.LIMITS.PROTEIN.max).minus(proteinTotalGKg)).toDecimalPlaces(2);
        const headroomPer100ml = enteralVolKg.gt(0)
            ? proteinHeadroomGKg.times(100).div(enteralVolKg).toDecimalPlaces(2)
            : D(0);
        const headroomFm85Pct = headroomPer100ml.div(this.FM85_PER_PERCENT.protein).toDecimalPlaces(1);

        // --- Convert Decimals to Numbers for comparisons & output ---
        const n = {
            totalDailyFluid: totalDailyFluid.toNumber(),
            calculationWeightG: calculationWeightG.toNumber(),
            pnDailyGross: pnDailyGross.toNumber(),
            pnDaily: pnDaily.toNumber(),
            lipidVolDaily: lipidVolDaily.toNumber(),
            enteralDaily: enteralDaily.toNumber(),
            secondaryDaily: secondaryDaily.toNumber(),
            glucoseConc: glucoseConc.toNumber(),
            effectiveGIR: totalGIR.toDecimalPlaces(1).toNumber(),
            // v3.6.30: Glukose in g/kg/d — i. v. (PN + Sekundärinfusion) und gesamt (i. v. + enterale Kohlenhydrate)
            glucoseIvGKg: totalGlucoseGKg.toDecimalPlaces(1).toNumber(),
            glucoseTotalGKg: totalGlucoseIntakeGKg.toDecimalPlaces(1).toNumber(),
            osmolarity: osmolarity.toNumber(),
            osmolarityBreakdown: osmolarityBreakdown,
            caPRatio: caPRatio.toNumber(),
            proteinTotalGKg: proteinTotalGKg.toNumber(),
            effectiveAS: effectiveAS.toDecimalPlaces(2).toNumber(),
            lipidsPNKg: lipidsPNKg.toDecimalPlaces(1).toNumber(),
            kcalPerKg: kcalPerKg.toNumber(),
            kcalParenteralKg: kcalParenteralKg.toNumber(),
            kcalEnteralKg: kcalEnteralKg.toNumber(),
            effectiveCaMg: effectiveCaMg.toNumber(),
            effectivePMg: effectivePMg.toNumber(),
            effectiveCaMmol: effectiveCaMmol.toNumber(),
            effectivePMmol: effectivePMmol.toNumber(),
            effectiveNa: effectiveNa.toDecimalPlaces(2).toNumber(),
            totalNaMmolKg: totalNaMmolKg.toNumber(),
            effectiveK: effectiveK.toDecimalPlaces(2).toNumber(),
            effectiveCl: effectiveCl.toDecimalPlaces(2).toNumber(),
            singlePortion: singlePortion.toNumber(),
            fm85Percent,
            fm85GramsPerDay: fm85GramsPerDay.toNumber(),
            fm85GramsPerMeal: fm85GramsPerMeal.toNumber(),
            proteinPowderPerDay: proteinPowderPerDay.toNumber(),
            proteinPowderPerMeal: proteinPowderPerMeal.toNumber(),
            proteinAddGramsPerMeal: proteinAddGramsPerMeal.toNumber(),
            proteinAddGramsPerDay: proteinAddGramsPerDay.toNumber(),
            proteinSolutionMlPerMeal: proteinSolutionMlPerMeal.toNumber(),
            proteinSolutionMlPerDay: proteinSolutionMlPerDay.toNumber(),
            proteinAddPer100ml: effProteinAddPer100ml.toNumber(),
            proteinPer100mlFinal: proteinPer100mlFinal.toNumber(),
            fm85SolutionMlPerMeal: fm85SolutionMlPerMeal.toNumber(),
            fm85SolutionMlPerDay: fm85SolutionMlPerDay.toNumber(),
            kcalPer100mlFinal: kcalPer100mlFinal.toNumber(),
            proteinHeadroomGKg: proteinHeadroomGKg.toNumber(),
            headroomPer100ml: headroomPer100ml.toNumber(),
            headroomFm85Pct: headroomFm85Pct.toNumber(),
            enteralVolKg: enteralVolKg.toNumber(),
            sidLight: sidLight.toNumber(),
            naClRatio: effectiveCl.gt(0) ? effectiveNa.div(effectiveCl).toDecimalPlaces(2).toNumber() : 0,
            hiddenSodiumMmolKg: hiddenSodiumMmolKg.toNumber(),
            enteralCaMgKg: enteralCaMgKg.toNumber(),
            enteralPMgKg: enteralPMgKg.toNumber(),
            enteralProteinGKg: enteralProteinGKg.toDecimalPlaces(2).toNumber(),
            enteralFatGKg: enteralFatGKg.toDecimalPlaces(2).toNumber(),
            enteralCarbsGKg: enteralCarbsGKg.toDecimalPlaces(2).toNumber(),
            enteralKcalKg: enteralKcalKg.toDecimalPlaces(1).toNumber(),
            enteralNaMmolKg: enteralNaMmolKg.toDecimalPlaces(2).toNumber(),
            // v3.1 — Supplemente einzeln ausgewiesen (Transparenz für Verordnung)
            liquigenMlKg: liquigenMlKg.toNumber(),
            liquigenKcalKg: liquigenKcalKg.toDecimalPlaces(1).toNumber(),
            liquigenFatGKg: liquigenFatGKg.toDecimalPlaces(2).toNumber(),
            aptamilProteinGKg: aptamilProteinGKg.toNumber(),
            aptamilProteinNetGKg: aptamilProteinNetGKg.toDecimalPlaces(2).toNumber(),
            aptamilKcalKg: aptamilKcalKg.toDecimalPlaces(1).toNumber(),
            supplementKcalKg: supplementKcalKg.toDecimalPlaces(1).toNumber(),
            totalCaMgKg: totalCaMgKg.toNumber(),
            totalPMgKg: totalPMgKg.toNumber(),
            totalGIRIncEnteral: totalGIRIncEnteral.toNumber(),
            totalLipidsGKg: totalLipidsGKg.toDecimalPlaces(2).toNumber(),
            paaRatio: paaRatio.toNumber(),
            npcTotal: npcTotal.toNumber(),
            npcLipidPercent: npcLipidPercent.toNumber(),
            npcGlucosePercent: npcGlucosePercent.toNumber(),
            npcTotalAll: npcTotalAll.toNumber(),
            npcLipidPercentTotal: npcLipidPercentTotal.toNumber(),
            npcGlucosePercentTotal: npcGlucosePercentTotal.toNumber(),
            kcalGlucose: kcalGlucose.toNumber(),
            kcalLipid: kcalLipid.toNumber(),
            microVolDaily: microDaily.toNumber(),
            npcTotalAll: npcTotalAll.toNumber(),
            npcPerProtein: npcPerProtein.toNumber()
        };

        const reminders = [];
        const lipidDayKey = Math.min(Math.max(1, postnatalAge), 4);
        const dayLipidTarget = this.LIPID_TARGETS[lipidDayKey];

        if (n.singlePortion >= 3) {
            // v3.6.32: Grenze im Text genannt; 3 ml je Mahlzeit vom Neonatologen am 27.12.2026 erneut bestätigt
            reminders.push(`💡 Vitamin D (500 IE) und Proprems (Probiotika): indiziert ab 3 ml je Mahlzeit (aktuell ${this._round(n.singlePortion, 1)} ml)`);
        }
        // v3.6.24: FG-Mix ist für die ersten 2 Lebenstage gedacht. Danach Wechsel-Erinnerung (ohne Festlegung auf
        // „Basislösung FG“, siehe REGELWERK 17.23) und unten ein Phosphat-/Kalium-Hinweis.
        if (postnatalAge >= 3 && selectedSolution === 'fgMix75') {
            reminders.push(`💡 Lebenstag ${postnatalAge}: FG-Mix 7,5 % ist für die ersten 2 Lebenstage gedacht – Wechsel auf Basislösung FG empfohlen (enthält Natrium, Kalium und Phosphat)`);
        }
        if (fm85Percent > 0 && n.enteralVolKg < 100) {
            reminders.push('💡 FM85 aktiv bei < 100 ml/kg/d – Verträglichkeit engmaschig kontrollieren');
        }
        // BLIND-4: Only show lipid reminder when PN is actually running
        if (!reifgeboren && n.lipidsPNKg < dayLipidTarget.min && hasPNVolume) {
            reminders.push(`💡 Lipid-Dosis (${n.lipidsPNKg} g/kg) unter Tagesziel (${dayLipidTarget.min}–${dayLipidTarget.max} g/kg/d) – Steigerung prüfen`);
        }
        if (triglycerides !== null && triglycerides > 200 && triglycerides <= 250) {
            reminders.push(`💡 Triglyzeride erhöht (${triglycerides} mg/dl) – Lipid-Reduktion erwägen`);
        }
        // BLIND-3: Only suggest protein supplement if total protein is not already exceeding max
        if (fm85Percent >= 4 && urea !== null && urea < 3 && n.proteinTotalGKg <= this.LIMITS.PROTEIN.max) {
            reminders.push('💡 Empfehlung: +0.5 g/kg/d Protein (Aptamil Eiweiß+)');
        }
        // v3.6.16: keine Anreicherungs-Empfehlungen, wenn die Energie schon an der Obergrenze liegt
        const energieAmLimit = this._energyAtLimit(n.kcalPerKg, targets, postnatalAge, n.kcalParenteralKg);
        // v3.6.24 (Entscheidung des Neonatologen 17.11.2026): FM85 frühestens ab 100 ml/kg/d. Die frühere Erinnerung
        // „empfohlen ab 50 ml/kg/d“ entfällt (sie widersprach dem Hinweis „Start erst ab 100“).
        if (fortifierIndiziert && !energieAmLimit && n.enteralVolKg >= 100 && fm85Percent === 0 && selectedEnteralProduct === 'ebm') {
            reminders.push('💡 FM85 Start-Kriterium erfüllt (≥ 100 ml/kg/d enteral)');
        }
        if (fm85Percent > 0 && n.enteralVolKg >= 100) {
            reminders.push('💡 FM85-Voraussetzung: Stabiles Abdomen, enterale Ernährung > 5–7 Tage toleriert');
        }

        // --- Step 12: Warnings (Tiered Alerting) ---
        const warnings = [];
        // v3.6.3: Gemeinsame Ursache der Konzentrations-Meldungen benennen. Das PN-Volumen ist der
        // Rest aus TFI − enteral − Sekundärinfusion − Träger − Mikro; bleiben nur wenige ml/kg übrig,
        // werden die PN-Inhalte zu absurden Konzentrationen „zusammengedrückt“.
        const pnFreiMlKg = weightKg.gt(0) ? pnDaily.div(weightKg).toDecimalPlaces(0).toNumber() : 0;
        const pnVolumenUrsache = pnFreiMlKg < 50
            ? ` Ursache prüfen: nur ${pnFreiMlKg} ml/kg/d PN-Volumen frei (TFI − enteral − Sekundärinfusion − Träger − Lipide). TFI oder PN-Felder anpassen.`
            : '';

        // CRITICAL (red)
        if (access === 'peripheral' && n.osmolarity > this.LIMITS.OSM_PERIPHERAL) {
            warnings.push(`CRITICAL: Osmolarität ${n.osmolarity} mOsm/l > 900 mOsm/l bei peripherem Zugang!${pnVolumenUrsache}`);
        }
        if (n.effectiveGIR > this.LIMITS.GIR.max) {
            warnings.push(`CRITICAL: Glukose i. v. ${n.glucoseIvGKg} g/kg/d (GIR ${n.effectiveGIR} mg/kg/min) überschreitet Maximum (${this._gKgD(this.LIMITS.GIR.max)} g/kg/d = ${this.LIMITS.GIR.max} mg/kg/min).`);
        }
        if (n.proteinTotalGKg > this.LIMITS.PROTEIN.max) {
            warnings.push(`CRITICAL: Protein gesamt ${n.proteinTotalGKg} g/kg/d überschreitet Maximum (${this.LIMITS.PROTEIN.max}).`);
            // v3.4: Wenn die Anreicherung der Treiber ist, konkret sagen, welche
            // Zielkonzentration beim aktuellen Volumen noch möglich wäre. Über
            // die Eingabe als g/100 ml ist die Grenze sonst leicht zu übersehen.
            if (enteralVolKg.gt(0) && (fm85Percent > 0 || n.proteinAddPer100ml > 0)) {
                // v3.6.23: Für die enterale Zufuhr bleibt nur, was die Infusion übrig lässt. Vorher wurde mit der vollen
                // Obergrenze gerechnet („FM85 höchstens 17,5 % möglich“ bei laufender Aminosäuren-Infusion).
                const enteralErlaubt = Decimal.max(0, D(this.LIMITS.PROTEIN.max).minus(n.effectiveAS));
                const maxGesamtPer100 = enteralErlaubt.times(100).div(enteralVolKg);
                const infusionsAnteil = n.effectiveAS > 0 ? ` Die Infusion liefert ${n.effectiveAS} g/kg/d Aminosäuren, das ist abgezogen.` : '';
                const basisPer100 = D(n.proteinPer100mlFinal).minus(n.proteinAddPer100ml);
                const moeglicherZusatz = Decimal.max(0, maxGesamtPer100.minus(basisPer100)).toDecimalPlaces(2);
                warnings.push(
                    `Hinweis: Treiber ist die Anreicherung — ${n.proteinPer100mlFinal} g Eiweiß/100 ml ` +
                    `bei ${this._round(n.enteralVolKg, 1)} ml/kg/d. Ohne Überschreitung wären bei diesem Volumen höchstens ` +
                    `${moeglicherZusatz.toNumber()} g/100 ml Zusatz möglich (aktuell ${n.proteinAddPer100ml}). ` +
                    `Alternativ das enterale Volumen oder die FM85-Stufe senken.${infusionsAnteil}`
                );
                // v3.5: Ist FM85 der Treiber, nennt der Zusatz allein (0 g/100 ml) keinen
                // Ausweg. Hier die noch mögliche FM85-Stufe beim aktuellen Volumen.
                if (fm85Percent > 0) {
                    const ohneFm85 = D('1.13').plus(n.proteinAddPer100ml);
                    const maxFm85 = Decimal.max(0, maxGesamtPer100.minus(ohneFm85).div(this.FM85_PER_PERCENT.protein));
                    const maxFm85Step = maxFm85.div('0.5').floor().times('0.5').toNumber();
                    warnings.push(
                        `Hinweis: Bei ${this._round(n.enteralVolKg, 1)} ml/kg/d und aktuellem Eiweißzusatz wäre FM85 höchstens ` +
                        `${maxFm85Step} % möglich (aktuell ${fm85Percent} %).`
                    );
                }
            }
        }
        if (n.lipidsPNKg > this.LIMITS.LIPIDS.max) {
            warnings.push(`CRITICAL: Lipide ${n.lipidsPNKg} g/kg/d überschreitet Maximum (${this.LIMITS.LIPIDS.max}).`);
        }
        if (ventilationStatus === 'invasive' && tfiEffective.gt(140)) {
            warnings.push(tfi.gt(140)
                ? 'CRITICAL: TFI > 140 ml/kg/d bei invasiver Beatmung!'
                : `CRITICAL: Gesamtmenge ${this._round(partsKg.toNumber(), 1)} ml/kg/d (Summe aus enteraler Nahrung, Spülflüssigkeit, Sekundärinfusion und Mikro-Zufuhr) > 140 ml/kg/d bei invasiver Beatmung! Eingetragene Gesamtflüssigkeit: ${tfi.toNumber()} ml/kg/d.`);
        }
        if (pnVolumeOverflow) {
            warnings.push(`CRITICAL: TFI überschritten! Die Summe aus enteraler Nahrung, Spülflüssigkeit, Sekundärinfusion und Mikro-Zufuhr (${this._round(partsKg.toNumber(), 1)} ml/kg/d) liegt über der eingetragenen Gesamtflüssigkeit (${tfi.toNumber()} ml/kg/d) — Gesamtflüssigkeit oder Teilmengen anpassen.`);
        }
        if (triglycerides !== null && triglycerides > 250) {
            warnings.push('CRITICAL: Triglyzeride > 250 mg/dl – Hypertriglyceridämie! Lipidzufuhr auf 0,5–1,0 g/kg/d reduzieren (ESPGHAN).');
        }
        // v3.6.29 (Entscheidung des Neonatologen 18.11.2026): Der Triglyzerid-Kontrollhinweis (v3.6.11) entfällt. Triglyzeride
        // werden selten bestimmt, die Oberfläche hat kein Feld mehr, und bei überwiegend dystrophen Kindern ist das nicht die
        // vordringliche Sorge. Die CRITICAL-Prüfung bei eingetragenem Wert > 250 mg/dl oben bleibt im Rechenkern.

        // C-01: Glucose concentration > 12.5% at peripheral access
        if (access === 'peripheral' && n.glucoseConc > 12.5) {
            warnings.push(`CRITICAL: Glukose-Konzentration ${n.glucoseConc}% > 12,5% bei peripherem Zugang!${pnVolumenUrsache}`);
        }
        // v3.6.3: Die Sekundärlösung selbst darf peripher nicht über 900 mOsm/l liegen (z. B. Glucose 20 %).
        if (access === 'peripheral' && secondaryRateKg.gt(0) && secondaryOsmolarity > this.LIMITS.OSM_PERIPHERAL) {
            warnings.push(`CRITICAL: Sekundärinfusion ${secondaryName}: Osmolarität ${secondaryOsmolarity} mOsm/l > 900 mOsm/l bei peripherem Zugang!`);
        }

        // R-04: Lipid volume exceeds available PN capacity
        if (lipidsNoRoom) {
            warnings.push(`Hinweis: Lipide i. v. ${lipidsEntered.toNumber()} g/kg/d eingetragen, aber die Gesamtflüssigkeit lässt kein Volumen dafür frei (Lipide brauchen ${lipidNoRoomMlKg.toNumber()} ml/kg/d) – sie werden nicht gerechnet. Laufen Lipide, die Gesamtflüssigkeit entsprechend erhöhen, sonst das Lipid-Feld auf 0 setzen.`);
        }
        if (lipidExceedsPN) {
            warnings.push(`CRITICAL: Lipid-Volumen (${n.lipidVolDaily} ml) übersteigt parenterale Kapazität (${n.pnDailyGross} ml)!${pnVolumenUrsache}`);
        }

        // BLIND-2/5: GIR below minimum — hypoglycemia risk
        // v3.5: Auch GIR = 0 bei laufendem PN-Volumen (Flüssigkeit ohne Glukose)
        // wird gemeldet. Vorher verlangte die Bedingung `GIR > 0`, so dass gerade
        // der gefährlichste Fall (Glukose vergessen) ohne Warnung blieb. Bewertet
        // wird die Gesamt-Glukosezufuhr inkl. enteraler Kohlenhydrate, damit ein
        // Kind auf Vollnahrung mit kleinem PN-Rest nicht fälschlich warnt.
        const giRGesamt = n.totalGIRIncEnteral;
        if (hasPNVolume && giRGesamt < this.LIMITS.GIR.min) {
            // v3.5 (Entscheidung Neonatologe 02.10.2026): Hypoglykämie-Risiko ist CRITICAL.
            if (n.effectiveGIR <= 0 && giRGesamt <= 0) {
                warnings.push(`CRITICAL: Keine Glukosezufuhr bei laufendem PN-Volumen (${n.pnDaily} ml/d) – Glukose 0 g/kg/d, Hypoglykämie-Risiko! Glukose-Eingabe prüfen.`);
            } else {
                warnings.push(`CRITICAL: Glukose gesamt ${n.glucoseTotalGKg} g/kg/d (GIR ${giRGesamt} mg/kg/min) unter Minimum (${this._gKgD(this.LIMITS.GIR.min)} g/kg/d = ${this.LIMITS.GIR.min} mg/kg/min) – Hypoglykämie-Risiko!`);
            }
        }

        if (aptamilProteinGKg.gt(0) && enteralVolKg.lte(0)) {
            warnings.push('Hinweis: Eiweiß-Zusatz eingestellt, aber keine enterale Nahrung — der Zusatz wird der Nahrung zugemischt und hat ohne Nahrung keine Wirkung auf die Zubereitung.');
        }
        if (fm85Ignoriert) {
            warnings.push(`Hinweis: FM85 ${fm85Eingabe} % wird nur bei Muttermilch (EBM) eingerechnet — bei ${this._enteralDensity({ ...input, fm85Percent: 0 }).label} ohne Wirkung. FM85-Feld auf 0 setzen.`);
        }

        if (sga === 'sga' || sga === 'severe') {
            warnings.push(
                `Hinweis: SGA — Geburtsgewicht ${birthWeightG.toNumber()} g liegt bei ${ssw} SSW unter der ` +
                `${sga === 'severe' ? this.SGA.severePercentile : this.SGA.percentile}. Perzentile (${birthWeightPercentile}.). ` +
                `Erhöhtes Risiko für Hypoglykämie sowie Phosphat- und Kaliumabfall bei hoher Aminosäurezufuhr — ` +
                `Glukose und Elektrolyte engmaschig kontrollieren.`
            );
        }

        // BLIND-6: TFI below target minimum
        if (tfiEffective.gt(0) && tfiEffective.lt(targets.tfi.min)) {
            warnings.push(`Hinweis: TFI ${tfiEffective.toNumber()} ml/kg/d unter Zielbereich (${targets.tfi.min}–${targets.tfi.max}) – restriktive Flüssigkeit.`);
        }

        // BLIND-7: Enteral volume exceeds TFI
        if (enteralVolKg.gt(tfi) && tfi.gt(0)) {
            warnings.push(`Warnung: Enterale Zufuhr (${this._round(n.enteralVolKg, 1)} ml/kg/d) übersteigt TFI (${this._round(tfi.toNumber(), 1)} ml/kg/d) – Volumen prüfen.`);
        }

        // --- v3.1: Gestufte TFI-Signalisierung statt hartem Stopp bei 200 ---
        // Der harte Abbruch liegt jetzt bei 400 ml/kg/d (reiner Fat-Finger-Schutz).
        // Klinisch relevante Zwischenstufen werden als Hinweis/Warnung ausgegeben,
        // damit die polyure Phase des Frühgeborenen abbildbar bleibt.
        const tfiNum = tfiEffective.toNumber();
        const tfiWort = tfiFromParts ? 'Gesamtmenge' : 'TFI';
        if (tfiNum > this.LIMITS.TFI.warn) {
            warnings.push(
                `Warnung: ${tfiWort} ${tfiNum} ml/kg/d ist sehr hoch. Plausibel nur bei polyurer Phase, ` +
                `hohem renalem oder insensiblem Verlust. Ein-/Ausfuhrbilanz, Serum-Natrium und Gewichtsverlauf engmaschig kontrollieren.`
            );
        } else if (tfiNum > this.LIMITS.TFI.hint) {
            warnings.push(
                `Hinweis: ${tfiWort} ${tfiNum} ml/kg/d oberhalb des üblichen Korridors. ` +
                `Bei polyurer Phase adäquat — sonst Volumenbedarf und BPD-/PDA-Risiko prüfen.`
            );
        }

        // --- v3.1: Enteraler Aufbau — Zielvolumen, Korridor, Steigerungs-Empfehlung ---
        // Modell B (Hinweis, kein Stop-Signal): Der Rechner schlägt eine Steigerung
        // vor, wenn das enterale Volumen unter dem Aufbau-Korridor des Lebenstags
        // liegt. Die Entscheidung über die tatsächliche Steigerung trifft immer
        // das Behandlungsteam anhand der Toleranz.
        const et = targets.enteralTarget;
        const er = targets.enteralRamp;
        // v3.6.23: in Meldungen auf eine Nachkommastelle gerundet (vorher „8.333 ml/kg/d“ bei Eingabe je Mahlzeit)
        const entNum = n.enteralVolKg;
        const entTxt = this._round(n.enteralVolKg, 1);
        let enteralPhase;
        if (feedingPaused) enteralPhase = 'paused';
        else if (entNum <= 0) enteralPhase = 'none';
        else if (entNum < 25) enteralPhase = 'trophic';   // trophische Ernährung (ESPGHAN: ≤ 24 ml/kg/d)
        else if (entNum < et.min) enteralPhase = 'advancing';
        else enteralPhase = 'full';

        if (feedingPaused) {
            reminders.push(
                `💡 Nahrungspause aktiv (${feedingPauseReason}) — Aufbau-Empfehlungen ausgesetzt. ` +
                `Bei Wiederbeginn: Indikation und Startvolumen neu festlegen.`
            );
        }

        if (!feedingPaused && enteralPhase !== 'full' && er.expected > 0) {
            const gap = this._round(er.expected - entNum, 0);
            if (gap >= 10) {
                const stepNow = Math.min(er.step, gap);
                warnings.push(
                    `Hinweis: Enteral ${entTxt} ml/kg/d liegt ${gap} ml/kg/d unter dem Aufbau-Korridor ` +
                    `für Lebenstag ${postnatalAge} (~${er.expected} ml/kg/d, Ziel ${et.min}–${et.max} ml/kg/d). ` +
                    `Steigerung um ${stepNow} ml/kg/d erwägen — nur bei guter Toleranz ` +
                    `(weiches Abdomen, unauffällige Reste, kein NEC-Verdacht, stabile Kreislaufsituation).`
                );
            }
        }
        if (enteralPhase === 'full') {
            if (n.pnDaily > 0) {
                reminders.push(
                    `💡 Enterales Ziel erreicht (${entTxt} ml/kg/d ≥ ${et.min}) — Beendigung der parenteralen Ernährung prüfen.`
                );
            }
            if (entNum > et.max) {
                // v3.6.16: Liegt die Energie schon an der Obergrenze, gibt es keine Empfehlung zu mehr Anreicherung
                const empfehlung = this._energyAtLimit(n.kcalPerKg, targets, postnatalAge, n.kcalParenteralKg)
                    ? `Die Energie liegt bereits an der Obergrenze (${n.kcalPerKg} kcal/kg/d, Ziel ${targets.energy.min}–${targets.energy.max}) — keine weitere Anreicherung.`
                    : 'Bei unzureichendem Wachstum vertretbar — vorrangig Anreicherung statt Volumen steigern.';
                warnings.push(
                    `Hinweis: Enteral ${entTxt} ml/kg/d oberhalb des Zielkorridors (${et.min}–${et.max} ml/kg/d, ${et.label}). ` + empfehlung
                );
            }
        }
        // Begrenzungs-Hinweis nur, wenn enteral überhaupt läuft (sonst reines Rauschen
        // in den ersten Lebenstagen).
        if (et.capped && entNum > 0 && !feedingPaused) {
            const why = {
                ventilation: `Beatmungs-Cap ${et.cap} ml/kg/d — Energiedichte über Fortifizierung/Liquigen erhöhen`,
                protein: `Protein-Obergrenze ${this.LIMITS.PROTEIN.max} g/kg/d bei ${et.product} — höheres Volumen führt zu Proteinüberschuss`,
                energy: `Energie-Tagesziel bei ${et.product} — höheres Volumen führt zu Überernährung`
            }[et.limitedBy];
            reminders.push(
                `💡 Enterales Ziel auf ${et.min}–${et.max} ml/kg/d begrenzt (statt ${et.unlimited.min}–${et.unlimited.max}): ${why}.`
            );
        }

        // Hinweis (amber) — BUN-Trigger
        if (urea !== null && urea < 3.0 && n.enteralVolKg >= 100) {
            warnings.push('Hinweis: Harnstoff < 3 mmol/l bei Vollernährung – Eiweiß-Supplementierung prüfen.');
        }
        if (urea !== null && urea > 8) {
            warnings.push('Hinweis: Hoher Harnstoff (> 8 mmol/l) – Proteinzufuhr prüfen oder Energiebedarf erhöhen (Katabolie?).');
        }

        if (fm85Percent > 0 && n.enteralVolKg < 100 && selectedEnteralProduct === 'ebm') {
            warnings.push('Hinweis: FM85 Start i.d.R. erst ab 100 ml/kg/d enteralem Volumen empfohlen.');
        }

        // v3.6.24: FG-Mix über Tag 2 hinaus — Aminosäuren ohne Phosphat und Kalium
        if (postnatalAge >= 3 && selectedSolution === 'fgMix75' && hasPNVolume) {
            warnings.push(`Hinweis: FG-Mix 7,5 % an Lebenstag ${postnatalAge} – die Lösung enthält Aminosäuren, aber kein Phosphat und kein Kalium. Serum-Phosphat und Kalium kontrollieren (Hypophosphatämie-Risiko), Wechsel auf Basislösung FG.`);
        }

        // C-02: Protein deficiency below target at day 4+ for ELBW
        if (!reifgeboren && postnatalAge >= 4 && n.proteinTotalGKg < targets.protein.min) {
            warnings.push(`Hinweis: Protein ${n.proteinTotalGKg} g/kg/d unter Zielbereich (${targets.protein.min}–${targets.protein.max}) – Steigerung prüfen.`);
        }

        // C-03: Energy deficiency below target at day 4+
        if (!reifgeboren && postnatalAge >= 4 && n.kcalPerKg < targets.energy.min) {
            warnings.push(`Hinweis: Energie ${n.kcalPerKg} kcal/kg/d unter Zielbereich (${targets.energy.min}–${targets.energy.max}) – Zufuhr steigern.`);
        }

        // Energy excess above target
        if (!reifgeboren && postnatalAge >= 4 && n.kcalPerKg > targets.energy.max) {
            warnings.push(`Hinweis: Energie ${n.kcalPerKg} kcal/kg/d über Zielbereich (${targets.energy.min}–${targets.energy.max}) – Überernährung prüfen.`);
        }

        // v3.5 (Entscheidung Neonatologe 02.10.2026): Keine Ca:P-Bewertung mehr.
        // Calcium und Phosphat werden dienstags im Urin bestimmt und die
        // Phosphat-Substitution daran angepasst. Das Verhältnis wird weiter
        // berechnet und angezeigt, löst aber weder Warnung noch Fazit aus.

        // CRYSTAL GUARD: Ca-P solubility check in PN solution
        // Reference: Simplified solubility curve for Level-1 NICU
        if (pnDaily.gt(0) && (effectiveCa_mmol.gt(0) || effectiveP_mmol.gt(0))) {
            const pnLitersForCrystal = pnDaily.div(1000);
            const caConcMmolL = effectiveCa_mmol.times(weightKg).div(pnLitersForCrystal).toDecimalPlaces(1);
            const pConcMmolL = effectiveP_mmol.times(weightKg).div(pnLitersForCrystal).toDecimalPlaces(1);
            const caPSumMmolL = caConcMmolL.plus(pConcMmolL).toDecimalPlaces(1);
            
            // Threshold depends on volume density (simplified logic)
            const threshold = 72; 
            if (caPSumMmolL.gt(threshold)) {
                warnings.push(`CRITICAL: Ausfällungsrisiko! Calcium/Phosphat-Konzentration (${caPSumMmolL.toNumber()} mmol/l) zu hoch für dieses Volumen (Limit ${threshold} mmol/l).${pnVolumenUrsache}`);
            } else if (caPSumMmolL.gt(55)) {
                warnings.push(`Warnung: Ca+P Konzentration ${caPSumMmolL.toNumber()} mmol/l nähert sich der Löslichkeitsgrenze.`);
            }
        }

        // NPC-Ratio Guard (v3.6.10): ESPGHAN/ESPEN/ESPR/CSPEN 2018 (Lipide) empfiehlt 25–50 % der Nicht-Eiweiß-Energie als Lipid
        // für VOLLSTÄNDIG parenteral ernährte Patienten. Daher nur bis zur trophischen Ernährung (< 25 ml/kg/d, wie enteralPhase);
        // sobald relevant enteral gefüttert wird, gibt es keine Anteilsregel (Milch liefert selbst etwa die Hälfte als Fett).
        // Bezugsgröße ist die gesamte Nicht-Eiweiß-Energie (parenteral + enteral).
        if (n.npcTotal > 0 && hasPNVolume && n.enteralVolKg < 25) {
            // v3.6.36: Reifgeborene mit reiner Glukose-Infusion (keine Aminosäuren) sind nicht „vollständig parenteral ernährt“
            if (n.npcLipidPercentTotal < 25 && !(reifgeboren && Number(n.effectiveAS) === 0)) {
                warnings.push(`Warnung: Lipid-Anteil an NPC gesamt (parenteral + enteral) nur ${n.npcLipidPercentTotal}% (Ziel 25–50% bei vollständiger PN) – Risiko für Mangel an essentiellen Fettsäuren, Lipide steigern.`);
            } else if (n.npcLipidPercentTotal > 50) {
                warnings.push(`Warnung: Lipid-Anteil an NPC gesamt (parenteral + enteral) ${n.npcLipidPercentTotal}% > 50% (Ziel 25–50% bei vollständiger PN) – Glucose-Anteil erhöhen.`);
            }
        }

        // ENERGY EFFICIENCY: NPC/P Ratio (ESPGHAN 2018)
        // Zielbereich: 20–30 kcal pro 1g Protein
        // v3.6.6/3.6.8: nur „< 20“ und nur bei laufender PN (Energie i. v. > 0); keine Obergrenze mehr, siehe oben.
        if (n.npcPerProtein > 0 && n.proteinTotalGKg > 0.5) {
            if (n.npcPerProtein < 20 && n.kcalParenteralKg > 0) {
                warnings.push(`Warnung: Energie-Ungleichgewicht: Protein wird energetisch verwertet (NPC/P ${n.npcPerProtein} < 20 kcal/g).`);
            }
        }

        // v3.5 (Entscheidung Neonatologe 20.10.2026): Keine P:AA-Bewertung mehr.
        // Phosphat wird über Urin und Labor gesteuert; alle Hauslösungen liegen bei
        // 0,5–0,77 mmol/g und lösten die Warnung ständig aus. Der Wert wird weiter
        // berechnet und angezeigt, löst aber weder Warnung noch Fazit aus.

        // v3.6.26 (Entscheidung des Neonatologen 18.11.2026): Zu Chlorid gibt es keine Meldungen mehr (früher
        // „SID-light negativ“ als CRITICAL und „Na:Cl Ratio < 1, Chlorid-Überhang“ als Warnung). Der Säure-Basen-Status
        // wird über die fast tägliche BGA beurteilt; die Werte (Cl, SID) werden weiter berechnet und in der Tabelle gezeigt.

        // --- v3.5: Kalium ---
        // (a) kaliumfreie Phase an Lebenstag 1–2, (b) Obergrenze nach Gewichtsklasse.
        // Bewertet wird die parenterale Kaliumzufuhr (inkl. KCl-Zusatz).
        if (postnatalAge <= this.POTASSIUM.freeUntilDay && n.effectiveK > 0) {
            warnings.push(
                `Warnung: Kalium ${n.effectiveK} mmol/kg/d an Lebenstag ${postnatalAge} — in den ersten ` +
                `${this.POTASSIUM.freeUntilDay} Lebenstagen kaliumfrei (Risiko nicht-oligurische Hyperkaliämie, ` +
                `v. a. ELBW/VLBW). Kalium erst nach gesicherter Diurese und Serum-Kalium.`
            );
        }
        const kMax = birthWeightG.lt(1500) ? this.POTASSIUM.maxBelow1500 : this.POTASSIUM.max;
        if (n.effectiveK > kMax) {
            warnings.push(
                `Warnung: Kalium ${n.effectiveK} mmol/kg/d über der Obergrenze (${kMax} mmol/kg/d, ` +
                `${birthWeightG.lt(1500) ? '< 1500 g' : '≥ 1500 g'}; ESPGHAN 2018). Serum-Kalium kontrollieren.`
            );
        }

        // --- AUDIT: IWL / Hypernatriämie-Risiko (Phase A) ---
        // Master-Protokoll: ELBW-Klassengrenze inklusiv bei 1000g (v3.5: vorher lt(1000))
        if (birthWeightG.lte(1000) && postnatalAge <= 7) {
            if (tfiEffective.lt(100) && postnatalAge >= 2) {
                warnings.push('Hinweis: ELBW Tag 2–7 mit TFI < 100 ml/kg/d — IWL-bedingte Hypernatriämie-Gefahr. Na-Kontrolle empfohlen.');
            }
            if (n.totalNaMmolKg > 5) {
                warnings.push(`Warnung: Na-Zufuhr ${n.totalNaMmolKg} mmol/kg/d gesamt bei ELBW Tag 1–7 — Hypernatriämie-Risiko (PN ${n.effectiveNa} + enteral ${n.enteralNaMmolKg}, inkl. Hidden Sodium).`);
            }
        }

        // --- AUDIT: Osteopenie-Prävention (Phase B/C) ---
        if (postnatalAge >= 14 && n.totalCaMgKg < 120 && n.enteralVolKg >= 100) {
            warnings.push(`Hinweis: Calcium gesamt ${this._round(n.totalCaMgKg / this.MOLAR_MASS.CALCIUM, 1)} mmol/kg/d (${n.totalCaMgKg} mg) unter ESPGHAN-Ziel (3.0–3.5 mmol = 120–140 mg) bei enteraler Ernährung — Osteopenie-Risiko.`);
        }
        if (postnatalAge >= 14 && n.totalPMgKg < 60 && n.enteralVolKg >= 100) {
            warnings.push(`Hinweis: Phosphat gesamt ${this._round(n.totalPMgKg / this.MOLAR_MASS.PHOSPHORUS, 1)} mmol/kg/d (${n.totalPMgKg} mg) unter ESPGHAN-Ziel (1.9–2.9 mmol = 60–90 mg) — Osteopenie-Risiko.`);
        }

        // --- AUDIT: Growth Stagnation + Fortifier Logic (Phase C) ---
        if (fortifierIndiziert && !energieAmLimit && postnatalAge >= 28 && n.enteralVolKg >= 140 && fm85Percent < 4 && selectedEnteralProduct === 'ebm') {
            warnings.push('Hinweis: Monat 2+ bei >140 ml/kg/d enteral mit FM85 < 4% — Fortifizierung auf 4% empfohlen.');
        }
        if (postnatalAge >= 28 && weightVelocity !== 'Initial' && weightVelocity < 15 && n.enteralVolKg >= 100) {
            warnings.push(`Hinweis: Wachstumsrate ${weightVelocity} g/kg/d < 15 bei Monat 2+ — Wachstumsstagnation.` + (energieAmLimit
                ? ` Energie liegt bereits an der Obergrenze (${n.kcalPerKg} kcal/kg/d), keine weitere Anreicherung.`
                : ' Fortifizierung prüfen.'));
        }
        if (postnatalAge >= 28 && urea !== null && urea < 3 && n.enteralVolKg >= 100 && fm85Percent >= 4 && n.proteinTotalGKg <= this.LIMITS.PROTEIN.max) {
            warnings.push('Hinweis: BUN < 3 mmol/l trotz FM85 4% in Phase C — Aptamil Eiweiß+ Supplementierung prüfen.');
        }

        // --- v3.4: Gewichtsverlauf als Steuergröße der Flüssigkeitszufuhr ---
        // Der postnatale Gewichtsverlust ist der verlässlichste Hinweis darauf,
        // ob die Zufuhr passt: physiologisch rund 3 % pro Tag, kumulativ 7–15 %,
        // Rückkehr zum Geburtsgewicht regelhaft bis Tag 14. Bleibt der Verlust
        // aus, während die Zufuhr im oberen Zielbereich liegt, spricht das für
        // eine zu liberale Bilanz (Cochrane: PDA- und NEC-Risiko).
        // Nur auswerten, wenn ein aktuelles Gewicht eingegeben wurde — sonst
        // greift der Default currentWeight = birthWeight und erzeugt 0 %.
        const hatAktuellesGewicht = input.currentWeight !== undefined
            && input.currentWeight !== null && input.currentWeight !== ''
            && currentWeightG.gt(0) && birthWeightG.gt(0);
        if (previousWeightImplausible) {
            warnings.push(
                `Warnung: Gewicht gestern (${previousWeightImplausible.previous} g) passt nicht zum aktuellen Gewicht ` +
                `(${previousWeightImplausible.current} g): ${previousWeightImplausible.percent} % Unterschied an einem Tag. ` +
                `Die Wachstumsrate wird nicht berechnet. Vortagsgewicht prüfen; bei einem anderen Kind zuerst „Neues Kind“ wählen.`
            );
        }
        let weightChangePercent = null;
        if (hatAktuellesGewicht) {
            weightChangePercent = currentWeightG.minus(birthWeightG)
                .div(birthWeightG).times(100).toDecimalPlaces(1).toNumber();

            const verlust = -weightChangePercent;   // positiv = Gewichtsverlust
            const WC = this.WEIGHT_COURSE;

            if (postnatalAge >= 3 && postnatalAge <= 7
                && verlust < WC.minLossPercentByDay3 && tfiEffective.gte(targets.tfi.max)) {
                warnings.push(
                    `Hinweis: Gewichtsverlust bisher nur ${this._round(Math.max(0, verlust), 1)} % ` +
                    `an Lebenstag ${postnatalAge} bei TFI ${tfi.toNumber()} ml/kg/d (oberer Zielbereich). ` +
                    `Physiologisch sind 7–15 % über die ersten Tage. Flüssigkeitsbilanz prüfen, ` +
                    `an PDA und interstitielle Überwässerung denken.`
                );
            }
            if (verlust > WC.maxLossPercent) {
                warnings.push(
                    `Warnung: Gewichtsverlust ${this._round(verlust, 1)} % übersteigt die physiologische ` +
                    `Grenze von ${WC.maxLossPercent} %. Serum-Natrium, Ausfuhr und Zufuhr kontrollieren ` +
                    `(Dehydratation, hypernatriämische Entgleisung).`
                );
            }
            if (postnatalAge > WC.regainByDay && weightChangePercent < 0) {
                warnings.push(
                    `Hinweis: Geburtsgewicht an Lebenstag ${postnatalAge} noch nicht wieder erreicht ` +
                    `(${this._round(weightChangePercent, 1)} %). Regelhaft gelingt das bis Tag ${WC.regainByDay}. ` +
                    `Energie- und Proteinzufuhr prüfen.`
                );
            }
        }

        // --- AUDIT: Fat-Finger Guard (3-SD Plausibilitäts-Check) ---
        const plausibilityFlags = [];
        // v3.1: Flag erst ab 300 ml/kg/d — 200–300 ist in der polyuren Phase real
        // und wird über die gestufte Warnung oben abgebildet, nicht über den
        // Fat-Finger-Modal.
        if (tfi.gt(0) && (tfi.lt(30) || tfi.gt(300))) {
            plausibilityFlags.push(`TFI ${tfi.toNumber()} ml/kg/d`);
        }
        if (n.effectiveGIR > 0 && (n.effectiveGIR < 1 || n.effectiveGIR > 18)) {
            plausibilityFlags.push(`Glukose i. v. ${n.glucoseIvGKg} g/kg/d (GIR ${n.effectiveGIR} mg/kg/min)`);
        }
        if (n.proteinTotalGKg > 6) {
            plausibilityFlags.push(`Protein ${n.proteinTotalGKg} g/kg/d`);
        }
        if (n.lipidsPNKg > 5) {
            plausibilityFlags.push(`Lipide ${n.lipidsPNKg} g/kg/d`);
        }
        if (n.totalNaMmolKg > 10) {
            plausibilityFlags.push(`Na ${n.totalNaMmolKg} mmol/kg/d (gesamt)`);
        }
        if (currentWeightG.gt(0) && (currentWeightG.lt(200) || currentWeightG.gt(6000))) {
            plausibilityFlags.push(`Gewicht ${currentWeightG.toNumber()} g`);
        }
        if (n.kcalPerKg > 180) {
            plausibilityFlags.push(`Energie ${n.kcalPerKg} kcal/kg/d`);
        }

        // --- Step 13: Comparisons ---
        const checkStatus = (val, target) => {
            if (!target || target.min === undefined) return 'green';
            const mid = D(target.min).plus(target.max).div(2);
            const range = D(target.max).minus(target.min);
            const tolerance = range.gt(0) ? range.times('0.1') : mid.times('0.1');
            const v = D(val);
            const obergrenze = D(target.acceptMax !== undefined ? target.acceptMax : target.max);   // v3.6.36
            if (v.gte(target.min) && v.lte(obergrenze)) return 'green';
            if (v.gte(D(target.min).minus(tolerance)) && v.lte(obergrenze.plus(tolerance))) return 'yellow';
            return 'red';
        };

        const comparisons = {
            tfi: { value: tfi.toNumber(), target: targets.tfi, status: checkStatus(tfi.toNumber(), targets.tfi) },
            protein: reifgeboren
                ? { value: n.proteinTotalGKg, target: targets.protein, status: 'neutral', notApplicable: true }
                : { value: n.proteinTotalGKg, target: targets.protein, status: checkStatus(n.proteinTotalGKg, targets.protein) },
            // v3.6.23: Das Lipidziel gilt für Lipide über die Vene. Läuft keine Infusion (kein PN-Volumen, keine Lipide),
            // wird es nicht bewertet (vorher: „Lipide-Target unterschritten: 0 g/kg/d“ bei voll enteral ernährten Kindern).
            // v3.6.36: Bei Reifgeborenen wird das Lipidziel wie Eiweiß und Energie nicht bewertet (CRITICAL-Grenze bleibt).
            lipids: (reifgeboren || (!hasPNVolume && n.lipidsPNKg === 0))
                ? { value: n.lipidsPNKg, target: targets.lipidTarget, status: 'neutral', notApplicable: true }
                : { value: n.lipidsPNKg, target: targets.lipidTarget, status: checkStatus(n.lipidsPNKg, targets.lipidTarget) },
            energy: reifgeboren
                ? { value: n.kcalPerKg, target: targets.energy, status: 'neutral', notApplicable: true }
                : { value: n.kcalPerKg, target: targets.energy, status: checkStatus(n.kcalPerKg, targets.energy) },
            // v3.2: Das enterale Volumen wird gegen den Korridor des AKTUELLEN
            // Lebenstags bewertet, nicht gegen das Endziel — sonst leuchtet die
            // Kachel bei jedem Kind in der ersten Lebenswoche rot (Alarm-Fatigue).
            enteral: {
                value: n.enteralVolKg,
                target: targets.enteralTarget,
                expectedToday: targets.enteralRamp.expected,
                status: (() => {
                    if (feedingPaused) return 'neutral';
                    const gap = targets.enteralRamp.expected - n.enteralVolKg;
                    if (gap <= 0) return 'green';
                    // Toleranz skaliert mit der Steigerungsrate: bis zu zwei
                    // versäumte Aufbauschritte sind gelb, erst darüber rot.
                    // Fixe 20 ml/kg/d wären in den ersten Lebenstagen zu streng
                    // (Tag 2 ohne Nahrung wäre sonst rot).
                    if (gap <= 2 * targets.enteralRamp.step) return 'yellow';
                    return 'red';
                })()
            }
        };

        // --- Step 14: Safety Checks ---
        const safetyChecks = {
            gir: n.effectiveGIR <= this.LIMITS.GIR.max,
            osm: access === 'central' || n.osmolarity <= this.LIMITS.OSM_PERIPHERAL,
            glucoseConc: access === 'central' || n.glucoseConc <= 12.5,
            proteinLimit: n.proteinTotalGKg <= this.LIMITS.PROTEIN.max,
            lipidLimit: n.lipidsPNKg <= this.LIMITS.LIPIDS.max
        };

        const hasCriticalWarning = warnings.some(w => w.startsWith('CRITICAL'));
        const allSafetyPass = Object.values(safetyChecks).every(v => v === true);
        const isSafe = !hasCriticalWarning && allSafetyPass;

        // --- Step 15: Recommendations ---
        let lipidEscalation = null;
        if (!reifgeboren && n.lipidsPNKg < dayLipidTarget.min && hasPNVolume) {
            lipidEscalation = `Steigerung auf ${dayLipidTarget.min}–${dayLipidTarget.max} g/kg/d empfohlen (Tag ${lipidDayKey})`;
        }

        const recommendations = {
            tfi: `${targets.tfi.min}–${targets.tfi.max} ml/kg/d`,
            protein: `${targets.protein.min}–${targets.protein.max} g/kg/d`,
            lipids: `${targets.lipidTarget.min}–${targets.lipidTarget.max} g/kg/d`,
            energy: `${targets.energy.min}–${targets.energy.max} kcal/kg/d`,
            // v3.1 — enteraler Aufbau
            enteral: `${targets.enteralTarget.min}–${targets.enteralTarget.max} ml/kg/d (${targets.enteralTarget.label})`,
            enteralAdvance: (!feedingPaused && enteralPhase !== 'full' && targets.enteralRamp.expected > (n.enteralVolKg + 9))
                ? `Steigerung um bis zu ${Math.min(targets.enteralRamp.step, this._round(targets.enteralRamp.expected - n.enteralVolKg, 0))} ml/kg/d erwägen (Korridor Tag ${postnatalAge}: ~${targets.enteralRamp.expected} ml/kg/d) — nur bei guter Toleranz`
                : null,
            lipidEscalation,
            fortification: (fortifierIndiziert && n.enteralVolKg >= 100 && fm85Percent < 4 && selectedEnteralProduct === 'ebm')
                ? 'FM85 Titrationsplan: Steigerung auf 4% empfohlen'
                : null,
            supplement: (urea !== null && urea < 3 && fm85Percent >= 4 && n.proteinTotalGKg <= this.LIMITS.PROTEIN.max)
                ? '+0.5 g/kg/d Protein (Aptamil Eiweiß+)'
                : null
        };

        // --- Step 16: Klinisches Fazit (Top 3 Optimizations) ---
        const fazit = [];
        if (n.proteinTotalGKg > this.LIMITS.PROTEIN.max) {
            fazit.push(`Protein um ${this._round(n.proteinTotalGKg - this.LIMITS.PROTEIN.max, 1)} g/kg reduzieren (aktuell ${n.proteinTotalGKg}, Max ${this.LIMITS.PROTEIN.max} g/kg/d).`);
        }
        if (pnVolumeOverflow) {
            fazit.push('Gesamtvolumen übersteigt TFI – Sekundärinfusionen oder enterales Volumen reduzieren.');
        }
        // v3.5: Übrige kritische Befunde (GIR, Osmolarität, Triglyzeride, Kristallgefahr,
        // SID, Lipid-Volumen, Beatmungs-TFI) gehören ins Fazit. Vorher stand dort bei
        // GIR 12,4 „keine Korrekturen erforderlich“ und bei TG 300 „Energie steigern“.
        // Protein und Volumen-Überlauf sind oben bereits abgedeckt.
        const bereitsImFazit = /^CRITICAL: (Protein gesamt|TFI überschritten)/;
        warnings
            .filter(w => w.startsWith('CRITICAL') && !bereitsImFazit.test(w))
            .forEach(w => { if (fazit.length < 3) fazit.push(w.replace(/^CRITICAL:\s*/, '')); });
        // Bei Hypertriglyceridämie ist „Energie steigern“ über Lipide gegenläufig zur
        // kritischen Empfehlung oben — dann keine zusätzliche Energie-Zeile.
        const tgKritisch = triglycerides !== null && triglycerides > 250;
        if (fazit.length < 3 && !reifgeboren && !tgKritisch && postnatalAge >= 4 && n.kcalPerKg < targets.energy.min) {
            fazit.push(`Energiezufuhr um ${this._round(targets.energy.min - n.kcalPerKg, 0)} kcal/kg/d steigern (Ziel ${targets.energy.min}–${targets.energy.max}).`);
        }
        if (fazit.length < 3 && !reifgeboren && postnatalAge >= 4 && n.proteinTotalGKg < targets.protein.min && n.proteinTotalGKg <= this.LIMITS.PROTEIN.max) {
            fazit.push(`Proteinzufuhr um ${this._round(targets.protein.min - n.proteinTotalGKg, 1)} g/kg/d steigern (Ziel ${targets.protein.min}–${targets.protein.max}).`);
        }
        if (fazit.length < 3 && n.npcPerProtein > 0 && n.npcPerProtein < 20) {
            fazit.push(`NPC/Protein-Ratio zu niedrig (${n.npcPerProtein}) – Glukose- oder Lipidzufuhr steigern für optimale Proteinverwertung.`);
        }
        if (fazit.length < 3 && fortifierIndiziert && !this._energyAtLimit(n.kcalPerKg, targets, postnatalAge, n.kcalParenteralKg) && n.enteralVolKg >= 100 && fm85Percent === 0 && selectedEnteralProduct === 'ebm') {
            fazit.push('FM85-Fortifizierung starten – enterales Volumen ≥ 100 ml/kg/d erreicht.');
        }
        if (fazit.length === 0) {
            fazit.push('Ernährungsplan im ESPGHAN-Zielbereich – keine Korrekturen erforderlich.');
        }

        // --- Return ---
        const finalResult = {
            targets,
            recommendations,
            results: {
                totalDailyFluid: n.totalDailyFluid,
                pnDailyGross: n.pnDailyGross,
                pnDaily: n.pnDaily,
                lipidVolDaily: n.lipidVolDaily,
                enteralDaily: n.enteralDaily,
                glucoseConc: n.glucoseConc,
                effectiveGIR: n.effectiveGIR,
                glucoseIvGKg: n.glucoseIvGKg,
                glucoseTotalGKg: n.glucoseTotalGKg,
                osmolarity: n.osmolarity,
                osmolarityBreakdown: n.osmolarityBreakdown,
                caPRatio: n.caPRatio,
                weightPercentile,
                proteinTotalGPerKg: n.proteinTotalGKg,
                effectiveAS_GKg: n.effectiveAS,
                lipidsPNKg: n.lipidsPNKg,
                kcalPerKg: n.kcalPerKg,
                kcalParenteralKg: n.kcalParenteralKg,
                kcalEnteralKg: n.kcalEnteralKg,
                calciumMgKg: n.effectiveCaMg,
                phosphateMgKg: n.effectivePMg,
                calciumMmolKg: n.effectiveCaMmol,
                phosphateMmolKg: n.effectivePMmol,
                effectiveNa: n.effectiveNa,
                totalNaMmolKg: n.totalNaMmolKg,
                weightChangePercent,
                birthWeightPercentile,
                sga,
                effectiveK: n.effectiveK,
                effectiveCl: n.effectiveCl,
                secondaryDaily: n.secondaryDaily,
                singlePortion: n.singlePortion,
                calculationWeightG: n.calculationWeightG,
                // v3.4 — Zubereitung
                preparation: {
                    mealVolumeMl: n.singlePortion,
                    meals: mealFrequency,
                    dailyVolumeMl: n.enteralDaily,
                    fm85Percent: n.fm85Percent,
                    fm85GramsPerMeal: n.fm85GramsPerMeal,
                    fm85GramsPerDay: n.fm85GramsPerDay,
                    proteinAddPer100ml: n.proteinAddPer100ml,
                    proteinPowderPerMeal: n.proteinPowderPerMeal,
                    proteinPowderPerDay: n.proteinPowderPerDay,
                    proteinAddGramsPerMeal: n.proteinAddGramsPerMeal,
                    proteinAddGramsPerDay: n.proteinAddGramsPerDay,
                    proteinSolutionMlPerMeal: n.proteinSolutionMlPerMeal,
                    proteinSolutionMlPerDay: n.proteinSolutionMlPerDay,
                    proteinPer100mlFinal: n.proteinPer100mlFinal,
                    fm85SolutionMlPerMeal: n.fm85SolutionMlPerMeal,
                    fm85SolutionMlPerDay: n.fm85SolutionMlPerDay,
                    kcalPer100mlFinal: n.kcalPer100mlFinal,
                    proteinHeadroomGKg: n.proteinHeadroomGKg,
                    headroomPer100ml: n.headroomPer100ml,
                    headroomFm85Pct: n.headroomFm85Pct
                },
                // v3.1 — enteraler Aufbau & Supplemente
                enteralVolKg: n.enteralVolKg,
                enteralPhase,
                feedingPaused,
                feedingPauseReason,
                enteralTarget: targets.enteralTarget,
                enteralExpectedToday: targets.enteralRamp.expected,
                enteralGap: feedingPaused ? 0 : this._round(Math.max(0, targets.enteralRamp.expected - n.enteralVolKg), 0),
                liquigenMlKg: n.liquigenMlKg,
                liquigenKcalKg: n.liquigenKcalKg,
                liquigenFatGKg: n.liquigenFatGKg,
                aptamilProteinGKg: n.aptamilProteinGKg,
                aptamilProteinNetGKg: n.aptamilProteinNetGKg,
                aptamilKcalKg: n.aptamilKcalKg,
                supplementKcalKg: n.supplementKcalKg,
                rates: {
                    total: totalDailyFluid.div(24).toDecimalPlaces(1).toNumber(),
                    pn: pnDaily.div(24).toDecimalPlaces(1).toNumber(),
                    enteral: enteralDaily.div(24).toDecimalPlaces(1).toNumber(),
                    // Pumpenrate während der Laufzeit (16 h), zwei Nachkommastellen wegen der kleinen Mengen
                    lipid: lipidSyringeDaily.div(this.LIPID_INFUSION_HOURS).toDecimalPlaces(2).toNumber()
                },
                lipidVitaminDaily: lipidVitaminDaily.toDecimalPlaces(2).toNumber(),
                lipidSyringeDaily: lipidSyringeDaily.toDecimalPlaces(2).toNumber(),
                calculationWeight: calculationWeightG.toNumber(),
                weightVelocity: weightVelocity,
                lengthZScore,
                headZScore,
                solutionMicro,
                sidLight: n.sidLight,
                naClRatio: n.naClRatio,
                hiddenSodiumMmolKg: n.hiddenSodiumMmolKg,
                enteralCaMgKg: n.enteralCaMgKg,
                enteralPMgKg: n.enteralPMgKg,
                totalCaMgKg: n.totalCaMgKg,
                totalPMgKg: n.totalPMgKg,
                enteralProteinGKg: n.enteralProteinGKg,
                enteralFatGKg: n.enteralFatGKg,
                enteralCarbsGKg: n.enteralCarbsGKg,
                enteralNaMmolKg: n.enteralNaMmolKg,
                totalGIR: n.totalGIRIncEnteral,
                totalLipidsGKg: n.totalLipidsGKg,
                paaRatio: n.paaRatio,
                totalPMmolKg: totalPMmolKg.toDecimalPlaces(2).toNumber(),
                npcTotal: n.npcTotal,
                npcLipidPercent: n.npcLipidPercent,
                npcGlucosePercent: n.npcGlucosePercent,
                npcTotalAll: n.npcTotalAll,
                npcLipidPercentTotal: n.npcLipidPercentTotal,
                npcGlucosePercentTotal: n.npcGlucosePercentTotal,
                kcalGlucose: n.kcalGlucose,
                kcalLipid: n.kcalLipid,
                microVolDaily: n.microVolDaily,
                npcTotalAll: n.npcTotalAll,
                npcPerProtein: n.npcPerProtein
            },
            comparisons,
            warnings,
            reminders,
            safetyChecks,
            isSafe,
            plausibilityFlags,
            fazit
        };

        // --- v2.1: Predictive Analytics (Modell B — nur Hinweise) ---
        // History wird optional über input.history übergeben (UI lebt im Frontend).
        finalResult.predictive = {
            energyGap: this._analyzeEnergyGap(input.history, postnatalAge),
            energyGapIndex: this.calculateEnergyGapIndex(input.history),
            sodiumTrend: this._analyzeSodiumTrend(input.history, postnatalAge, n.totalNaMmolKg)
        };

        // --- v3.6: strukturierte Meldungen für die Oberfläche ---
        finalResult.alerts = this._buildAlerts(warnings, reminders);

        // --- v3.0: Smart Defaults (Tages-basierte Startwert-Vorschläge) ---
        finalResult.smartDefaults = this.getSmartDefaults(input);

        // --- v2.0: Chief Physician Review + Copy-for-Documentation ---
        // Assessment muss VOR generateDocumentationString berechnet werden,
        // weil letztere die Beurteilung an den EPR-String anhängt.
        finalResult.assessment = this.generateClinicalAssessment(finalResult, input);
        finalResult.documentation = this.generateDocumentationString(finalResult, input);

        return finalResult;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = NutritionCalculator;
} else {
    window.NutritionCalculator = NutritionCalculator;
}
