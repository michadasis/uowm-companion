import { describe, expect, it } from 'vitest';

import { expandTitle } from '../src/schedules/expandTitles.js';

// A few courses of Midwifery's, Mineral Resources' & ECE's programmes.
const courses = [
  'ΤΕΚΜΗΡΙΩΜΕΝΗ ΛΗΨΗ ΚΛΙΝΙΚΗΣ ΑΠΟΦΑΣΗΣ',
  'ΜΑΙΕΥΤΙΚΗ ΦΡΟΝΤΙΔΑ ΛΟΧΕΙΑΣ',
  'ΜΑΙΕΥΤΙΚΗ ΦΡΟΝΤΙΔΑ ΤΟΚΕΤΟΥ',
  'ΜΑΙΕΥΤΙΚΗ Ι – ΦΥΣΙΟΛΟΓΙΑ ΚΥΗΣΗΣ',
  'ΜΑΙΕΥΤΙΚΗ ΙΙ - ΠΑΘΟΛΟΓΙΑ ΚΥΗΣΗΣ',
  'ΜΑΙΕΥΤΙΚΗ - ΓΥΝΑΙΚΟΛΟΓΙΑ',
  'ΦΑΡΜΑΚΟΛΟΓΙΑ ΣΤΗ Μ/Γ',
  'ΚΛΙΝΙΚΕΣ ΔΕΞΙΟΤΗΤΕΣ ΓΥΝΑΙΚΟΛΟΓΙΚΗΣ ΦΡΟΝΤΙΔΑΣ',
  'ΓΕΝΕΤΙΚΕΣ & ΚΥΤΤΑΡΙΚΕΣ ΕΠΙΠΤΩΣΕΙΣ ΤΗΣ ΡΥΠΑΝΣΗΣ',
  'Τεχνική Μηχανική – Αντοχή Υλικών',
  'Αγγλικά για Μηχανικούς Ορυκτών Πόρων',
  'Γεωλογία',
  'Γεωλογία Ταμιευτήρων Υδρογονανθράκων',
  'ΣΥΣΤΗΜΑΤΑ ΑΥΤΟΜΑΤΟΥ ΕΛΕΓΧΟΥ Ι',
  'ΣΥΣΤΗΜΑΤΑ ΑΥΤΟΜΑΤΟΥ ΕΛΕΓΧΟΥ ΙΙ',
  'Εισαγωγή Στα Συστήματα Ηλεκτρικής Ενέργειας',
  'Ηλεκτρικά Κυκλώματα ΙΙ',
];

describe('expandTitle', () => {
  it('writes out abbreviations word by word', () => {
    expect(expandTitle('ΤΕΚΜ. ΛΗΨ. ΚΛΙΝ. ΑΠΟΦ.', courses)).toBe(
      'ΤΕΚΜΗΡΙΩΜΕΝΗ ΛΗΨΗ ΚΛΙΝΙΚΗΣ ΑΠΟΦΑΣΗΣ',
    );
    expect(expandTitle('ΤΕΧΝ. ΜΗΧ. - ΑΝΤ. ΥΛΙΚ (Θ)', courses)).toBe(
      'Τεχνική Μηχανική – Αντοχή Υλικών (Θ)',
    );
    expect(expandTitle('Ηλ. Κυκλώματα ΙΙ (Θ)', courses)).toBe('Ηλεκτρικά Κυκλώματα ΙΙ (Θ)');
  });

  it('writes out initials & acronyms, roman numerals kept apart', () => {
    expect(expandTitle('Μ Φ Λ', courses)).toBe('ΜΑΙΕΥΤΙΚΗ ΦΡΟΝΤΙΔΑ ΛΟΧΕΙΑΣ');
    expect(expandTitle('Μ.Φ.Τ.', courses)).toBe('ΜΑΙΕΥΤΙΚΗ ΦΡΟΝΤΙΔΑ ΤΟΚΕΤΟΥ');
    expect(expandTitle('Γ.K.Ε.Ρ.', courses)).toBe('ΓΕΝΕΤΙΚΕΣ & ΚΥΤΤΑΡΙΚΕΣ ΕΠΙΠΤΩΣΕΙΣ ΤΗΣ ΡΥΠΑΝΣΗΣ');
    expect(expandTitle('ΣΑΕ ΙΙ (Ε)', courses)).toBe('ΣΥΣΤΗΜΑΤΑ ΑΥΤΟΜΑΤΟΥ ΕΛΕΓΧΟΥ ΙΙ (Ε)');
    expect(expandTitle('Εισαγωγή στα ΣΗΕ (Θ/Ε)', courses)).toBe(
      'Εισαγωγή στα Συστήματα Ηλεκτρικής Ενέργειας (Θ/Ε)',
    );
    expect(expandTitle('Αγγλικά για ΜΟΠ (Θ)', courses)).toBe(
      'Αγγλικά για Μηχανικούς Ορυκτών Πόρων (Θ)',
    );
  });

  it('takes a title naming only a course’s first words, when one course starts so', () => {
    expect(expandTitle('ΦΑΡΜΑΚΟΛ', courses)).toBe('ΦΑΡΜΑΚΟΛΟΓΙΑ ΣΤΗ Μ/Γ');
    expect(expandTitle('ΜΑΙΕΥΤ Ι', courses)).toBe('ΜΑΙΕΥΤΙΚΗ Ι – ΦΥΣΙΟΛΟΓΙΑ ΚΥΗΣΗΣ');
  });

  it('gives an old shortened name over to the new one, a group’s letter kept', () => {
    expect(expandTitle('Γ.Ν.Φ./ ΚΛ.ΔΕΞ. ΓΥΝ.ΦΡ Α', courses)).toBe(
      'ΚΛΙΝΙΚΕΣ ΔΕΞΙΟΤΗΤΕΣ ΓΥΝΑΙΚΟΛΟΓΙΚΗΣ ΦΡΟΝΤΙΔΑΣ Α',
    );
  });

  it('leaves a title in full, & one no single course fits, as written', () => {
    expect(expandTitle('Γεωλογία (Θ)', courses)).toBe('Γεωλογία (Θ)');
    expect(expandTitle('Ν. ΦΡ. ΝΕ', courses)).toBe('Ν. ΦΡ. ΝΕ');
    // "ΜΑΙΕΥΤ" alone could be three courses.
    expect(expandTitle('ΜΑΙΕΥΤ', courses)).toBe('ΜΑΙΕΥΤ');
  });
});
