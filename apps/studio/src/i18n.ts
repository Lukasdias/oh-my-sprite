import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en.json";
import pt from "./pt.json";

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, "pt-BR": { translation: pt } },
  lng: "pt-BR",
  fallbackLng: "en",
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  initAsync: false,
});
export const tr = (key: string, values?: Record<string, string | number>) =>
  i18n.t(key, values ?? {});
export default i18n;
