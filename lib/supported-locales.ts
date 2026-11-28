import type { Locale } from "./survey/schema";

export const supportedLocales = ["en-IN", "hi-IN"] as const;
/** Reopen older Marathi drafts in Hindi without changing their answers or evidence. */
export const supportedLocale = (
  locale: Locale,
): (typeof supportedLocales)[number] => (locale === "mr-IN" ? "hi-IN" : locale);
