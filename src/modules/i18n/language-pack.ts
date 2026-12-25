export type AppLanguageCode = "en" | "kn";

export const APP_LANGUAGES: {
  code: AppLanguageCode;
  label: string;
  nativeLabel: string;
}[] = [
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "kn", label: "Kannada", nativeLabel: "ಕನ್ನಡ" },
];

export const LANGUAGE_STRINGS: Record<
  AppLanguageCode,
  Record<string, string>
> = {
  en: {
    settings: "Settings",
    providers: "Providers",
    browser: "Browser",
    mobileIde: "Mobile IDE & Git",
    notes: "Notes & To-Dos",
    privateSpace: "Private Space Vault",
    backups: "Backups & Restore",
    servers: "Remote Servers & PC Bridge",
    floatingBubble: "Floating Chat Bubble",
    languagePacks: "Language Packs",
  },
  kn: {
    settings: "ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    providers: "ಪ್ರೊವೈಡರ್ಸ್",
    browser: "ಬ್ರೌಸರ್",
    mobileIde: "ಮೊಬೈಲ್ IDE & Git",
    notes: "ನೋಟ್ಸ್ ಮತ್ತು ಟು-ಡು",
    privateSpace: "ಪ್ರೈವೇಟ್ ಸ್ಪೇಸ್ ವಾಲ್ಟ್",
    backups: "ಬ್ಯಾಕಪ್ ಮತ್ತು ರಿಸ್ಟೋರ್",
    servers: "ರಿಮೋಟ್ ಸರ್ವರ್ಸ್ & PC ಬ್ರಿಡ್ಜ್",
    floatingBubble: "ಫ್ಲೋಟಿಂಗ್ ಚಾಟ್ ಬಬಲ್",
    languagePacks: "ಭಾಷಾ ಪ್ಯಾಕ್‌ಗಳು",
  },
};

let activeLanguage: AppLanguageCode = "en";
const listeners = new Set<(lang: AppLanguageCode) => void>();

export function getActiveLanguage(): AppLanguageCode {
  return activeLanguage;
}

export function setActiveLanguage(code: AppLanguageCode) {
  activeLanguage = code;
  for (const listener of [...listeners]) {
    listener(code);
  }
}

export function subscribeLanguage(listener: (lang: AppLanguageCode) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function translateString(
  key: string,
  lang: AppLanguageCode = activeLanguage,
): string {
  return LANGUAGE_STRINGS[lang]?.[key] ?? LANGUAGE_STRINGS.en[key] ?? key;
}
