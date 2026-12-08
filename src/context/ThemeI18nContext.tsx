import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';
export type LocaleCode = 'fr' | 'en' | 'ar';

interface TranslationDict {
  brandSubtitle: string;
  slogan: string;
  liveSourceTag: string;
  signIn: string;
  signOut: string;
  lightMode: string;
  darkMode: string;
  loading: string;
}

const TRANSLATIONS: Record<LocaleCode, TranslationDict> = {
  fr: {
    brandSubtitle: 'Observatoire National Climat & Îlots de Chaleur',
    slogan: 'Observer la chaleur. Comprendre les territoires. Agir pour le climat.',
    liveSourceTag: 'Observations satellitaires GEE',
    signIn: 'Connexion institutionnelle',
    signOut: 'Déconnexion',
    lightMode: 'Mode clair',
    darkMode: 'Mode sombre',
    loading: 'Chargement des données...',
  },
  en: {
    brandSubtitle: 'National Climate Intelligence & Urban Heat Observatory',
    slogan: 'Observe heat. Understand territories. Act for the climate.',
    liveSourceTag: 'Live GEE Satellite Observations',
    signIn: 'Institutional Sign-In',
    signOut: 'Sign Out',
    lightMode: 'Light Mode',
    darkMode: 'Dark Mode',
    loading: 'Loading data...',
  },
  ar: {
    brandSubtitle: 'المرصد الوطني للذكاء المناخي والجزر الحرارية الحضرية',
    slogan: 'رصد الحرارة. فهم الأقاليم. العمل من أجل المناخ.',
    liveSourceTag: 'بيانات الأقمار الصناعية الحية',
    signIn: 'تسجيل الدخول المؤسسي',
    signOut: 'تسجيل الخروج',
    lightMode: 'الوضع الفاتح',
    darkMode: 'الوضع الداكن',
    loading: 'جاري تحميل البيانات...',
  },
};

interface ThemeI18nContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  locale: LocaleCode;
  setLocale: (loc: LocaleCode) => void;
  t: TranslationDict;
}

const ThemeI18nContext = createContext<ThemeI18nContextValue | null>(null);

export function ThemeI18nProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('tchad_cool_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [locale, setLocaleState] = useState<LocaleCode>(() => {
    try {
      const saved = localStorage.getItem('tchad_cool_locale');
      return saved === 'en' || saved === 'ar' ? saved : 'fr';
    } catch {
      return 'fr';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('tchad_cool_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('tchad_cool_locale', locale);
    } catch {
      // ignore
    }
  }, [locale]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  const setLocale = (loc: LocaleCode) => setLocaleState(loc);

  return (
    <ThemeI18nContext.Provider
      value={{
        theme,
        toggleTheme,
        locale,
        setLocale,
        t: TRANSLATIONS[locale],
      }}
    >
      {children}
    </ThemeI18nContext.Provider>
  );
}

export function useThemeI18n() {
  const ctx = useContext(ThemeI18nContext);
  if (!ctx) throw new Error('useThemeI18n must be used within ThemeI18nProvider');
  return ctx;
}
