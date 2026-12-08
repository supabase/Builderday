"use client";

import { createContext, useContext } from "react";
import type { Locale } from "./locale";

const LocaleContext = createContext<Locale>("en");

/** Set by the tour from the presenter's setting; everything outside it is English. */
export const LocaleProvider = LocaleContext.Provider;

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** This component's strings in the current locale: `const t = useCopy(COPY)`. */
export function useCopy<T>(table: Record<Locale, T>): T {
  return table[useLocale()];
}
