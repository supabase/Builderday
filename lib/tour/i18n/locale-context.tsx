"use client";

import { createContext, useContext } from "react";
import type { Locale } from "./locale";

const LocaleContext = createContext<Locale>("en");

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** This component's strings in the current locale: `const t = useCopy(COPY)`. */
export function useCopy<T>(table: Record<Locale, T>): T {
  return table[useLocale()];
}
