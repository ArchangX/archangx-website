// The page's language for the React islands: an island gets a `lang` prop and provides it to its parts.
import { createContext, useContext, useMemo } from "react";
import { apiText } from "./format";
import type { Lang } from "./lang";
import { errorFr, translator } from "./ui";

export const LangContext = createContext<Lang>("en");

export function useTexts() {
  const lang = useContext(LangContext);
  return useMemo(() => ({
    lang, tr: translator(lang),
    /** An error message from a form or the API; dates in it too. In English if it has no translation. */
    err: (m: string | undefined) => (m && lang === "fr" ? apiText(errorFr(m) ?? m, lang) : m),
  }), [lang]);
}
