/**
 * A word's lookup key: lowercase, without accents or diaeresis, with one
 * sigma. "ΜΑΘΗΜΑΤΙΚΑ", "Μαθηματικά" & "μαθηματικα" share one key.
 */
export function keyOf(word: string): string {
  return word.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ');
}

/** How many accents a word carries: "ανάπτυξή" (with an enclitic) has two. */
export function accentCount(word: string): number {
  return word.normalize('NFD').match(/[́̈́]/g)?.length ?? 0;
}
