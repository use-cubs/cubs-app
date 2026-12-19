/**
 * Languages the marketing pages can be read in. English is the source text and the default; the others are
 * dictionaries in public/i18n/<code>.json that map an English text node to its translation. Anything missing from
 * a dictionary stays in English, so a page never shows a blank where a string was not translated.
 */
export interface Language {
  code: string;
  /** The language's name in itself: what a reader of that language looks for in the list. */
  native: string;
  english: string;
  dir: "ltr" | "rtl";
}

export const LANGUAGES: Language[] = [
  { code: "en", native: "English", english: "English", dir: "ltr" },
  { code: "zh", native: "中文", english: "Chinese", dir: "ltr" },
  { code: "es", native: "Español", english: "Spanish", dir: "ltr" },
  { code: "ar", native: "العربية", english: "Arabic", dir: "rtl" },
  { code: "ru", native: "Русский", english: "Russian", dir: "ltr" },
  { code: "ja", native: "日本語", english: "Japanese", dir: "ltr" },
];

export const DEFAULT_LANGUAGE = "en";
export const LANGUAGE_STORAGE_KEY = "cubs-lang";
/** Bump when a dictionary changes so browsers fetch the new file instead of a cached one. */
export const DICTIONARY_VERSION = "27";
