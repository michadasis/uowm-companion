import { describe, expect, it } from 'vitest';

import { type Field, prepareRecase } from '../src/greek/letterCase.js';

// The real dictionary, read once: the first lookup takes a second or two.
async function recased(field: Field, ...texts: string[]): Promise<string[]> {
  const recase = await prepareRecase(texts);
  return texts.map((text) => recase(text, field));
}

describe('recasing text written in capitals', () => {
  it('gives titles their accents & lowercase small words', async () => {
    expect(
      await recased(
        'title',
        'ΓΕΝΙΚΑ ΜΑΘΗΜΑΤΙΚΑ',
        'ΕΙΣΑΓΩΓΗ ΣΤΗ ΔΙΟΙΚΗΣΗ ΕΠΙΧΕΙΡΗΣΕΩΝ',
        'ΦΥΣΙΚΗ Ι',
        'ΑΓΓΛΙΚΑ ΓΙΑ ΜΟΠ (Θ)',
        'ΕΙΣΑΓΩΓΗ ΣΤΗΝ ΕΠΙΣΤΗΜΗ ΤΩΝ Η/Υ (ΑΠ)',
        'ΑΡΧΕΣ ΛΗΨΗΣ ΚΑΙ ΕΠΕΞΕΡΓΑΣΙΑΣ ΕΙΚΟΝΑΣ - ΕΤ1',
      ),
    ).toEqual([
      'Γενικά Μαθηματικά',
      'Εισαγωγή στη Διοίκηση Επιχειρήσεων',
      'Φυσική Ι',
      'Αγγλικά για ΜΟΠ (Θ)',
      'Εισαγωγή στην Επιστήμη των Η/Υ (ΑΠ)',
      'Αρχές Λήψης και Επεξεργασίας Εικόνας - ΕΤ1',
    ]);
  });

  it('picks the spelling a schedule means where the dictionary allows two', async () => {
    expect(await recased('title', 'ΑΝΑΝΕΩΣΙΜΕΣ ΠΗΓΕΣ ΕΝΕΡΓΕΙΑΣ', 'ΑΓΡΟΤΙΚΗ ΠΟΛΙΤΙΚΗ (Θ)')).toEqual([
      'Ανανεώσιμες Πηγές Ενέργειας',
      'Αγροτική Πολιτική (Θ)',
    ]);
  });

  it('spells words the dictionary lacks by their ending or last part', async () => {
    expect(
      await recased('title', 'ΕΙΣΑΓΩΓΗ ΣΤΗΝ ΕΡΓΟΘΕΡΑΠΕΙΑ', 'ΓΟΝΕΪΚΟΤΗΤΑ ΚΑΙ ΣΥΜΒΟΥΛΕΥΤΙΚΗ'),
    ).toEqual(['Εισαγωγή στην Εργοθεραπεία', 'Γονεϊκότητα και Συμβουλευτική']);
  });

  it('keeps compounds, abbreviations & initials readable', async () => {
    expect(
      await recased(
        'title',
        'ΑΓΡΟ-ΜΕΤΕΩΡΟΛΟΓΙΑ (Θ)',
        'Β.Ν./ΒΑΣ. ΚΛΙΝ. ΔΕΞΙΟΤΗΤΕΣ',
        'ΨΕΣ (Θ)',
        "Α' ΦΑΣΗ ΔΙ.ΜΕ.Π.Α. ΠΡΑΚΤΙΚΗΣ ΑΣΚΗΣΗΣ",
      ),
    ).toEqual([
      'Αγρο-Μετεωρολογία (Θ)',
      'Β.Ν./Βασ. Κλιν. Δεξιότητες',
      'ΨΕΣ (Θ)',
      "Α' Φάση ΔΙ.ΜΕ.Π.Α. Πρακτικής Άσκησης",
    ]);
  });

  it('recases the capitals of a title that is only partly in them', async () => {
    expect(await recased('title', 'Αγγλικά Ι ΑΓΩΓΗ ΥΓΕΙΑΣ')).toEqual(['Αγγλικά Ι Αγωγή Υγείας']);
  });

  it('recases English titles, small words lowercase', async () => {
    expect(await recased('title', 'ENGLISH FOR ACADEMIC PURPOSES I', 'GIS ΧΑΡΤΟΓΡΑΦΙΑ')).toEqual([
      'English for Academic Purposes I',
      'GIS Χαρτογραφία',
    ]);
  });

  it('recases a name only when sure of every part', async () => {
    expect(
      await recased(
        'name',
        'ΠΑΠΑΔΗΜΗΤΡΙΟΥ',
        'ΗΛΙΟΠΟΥΛΟΥ',
        'ΚΑΣΑΠΙΔΟΥ/ΚΕΣΙΔΗΣ',
        'ΒΑΪΤΣΑΚΗΣ ΑΘΑΝΑΣΙΟΣ',
        'ΚΑΡΑΓΙΑΝΝΗΣ',
        'ΓΕΩΡΓΙΑΔΟΥ ΤΡ.',
        // Spelt as the teachers' departments' sites spell them.
        'ΣΤΑΥΡΟΥ ΚΥΡΙΑΚΗ',
        'ΖΑΡΑΛΗΣ/ΣΙΣΤΑΝΗΣ',
        'ΚΟΡΑΣ-ΚΑΡΑΣΑ ΜΑΡΙΟ-ΜΠΡΟΥΝΟ',
        // Initials, & a surname no rule or site tells the stress of.
        'ΤΑΒ',
        'ΜΠΑΛΤΖΗ',
      ),
    ).toEqual([
      'Παπαδημητρίου',
      'Ηλιοπούλου',
      'Κασαπίδου/Κεσίδης',
      'Βαϊτσάκης Αθανάσιος',
      'Καραγιάννης',
      'Γεωργιάδου Τρ.',
      'Σταύρου Κυριακή',
      'Ζαραλής/Σιστάνης',
      'Κόρας-Καράσα Μάριο-Μπρούνο',
      'ΤΑΒ',
      'ΜΠΑΛΤΖΗ',
    ]);
  });

  it('recases rooms & leaves their codes', async () => {
    expect(
      await recased('place', 'ΑΙΘΟΥΣΑ Β9', 'ΜΕΓΑΛΟ ΑΜΦΙΘΕΑΤΡΟ', 'ΑΠ3_9 & ΑΠ3_2', '9 / ΑΓΡΟ'),
    ).toEqual(['Αίθουσα Β9', 'Μεγάλο Αμφιθέατρο', 'ΑΠ3_9 & ΑΠ3_2', '9 / ΑΓΡΟ']);
  });

  it('leaves text already in lowercase as written', async () => {
    expect(await recased('title', 'Πιθανότητες-Στατιστική (ΑΠ)', 'Μαθηματικά ΙΙ')).toEqual([
      'Πιθανότητες-Στατιστική (ΑΠ)',
      'Μαθηματικά ΙΙ',
    ]);
  });
});
