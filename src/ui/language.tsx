"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Locale } from "../server/gemini";
import { dictionary } from "./translations";

type Values = Record<string, string | number>;
type Translator = (text: string, values?: Values) => string;
const Language = createContext<{ locale: Locale; setLocale: (locale: Locale) => void }>({
  locale: "en", setLocale: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    const saved = localStorage.getItem("mandi-locale");
    if (saved === "hi" || saved === "mr") setLocale(saved);
  }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  return <Language.Provider value={{ locale, setLocale: value => {
    setLocale(value);
    localStorage.setItem("mandi-locale", value);
  } }}>{children}</Language.Provider>;
}

export function useLanguage() {
  const language = useContext(Language);
  const t: Translator = (text, values = {}) => {
    const entry = dictionary[text];
    const translated = (language.locale === "hi" ? entry?.[0] : language.locale === "mr" ? entry?.[1] : undefined) ?? text;
    return translated.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
  };
  return { ...language, t };
}

export function T({ children }: { children: string }) {
  return <>{useLanguage().t(children)}</>;
}

export function LanguagePicker() {
  const { locale, setLocale, t } = useLanguage();
  return <label className="role-picker"><span>{t("Language")}</span>
    <select value={locale} aria-label={t("Language")} onChange={event => setLocale(event.target.value as Locale)}>
      <option value="en">English</option><option value="hi" lang="hi">हिन्दी</option><option value="mr" lang="mr">मराठी</option>
    </select>
  </label>;
}
