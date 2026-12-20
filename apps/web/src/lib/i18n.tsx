import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'fa';

const en = {
  'nav.home': 'Home',
  'nav.packages': 'Packages',
  'nav.playground': 'Playground',
  'nav.docs': 'Docs',
  'nav.community': 'Community',
  'nav.snippets': 'Snippets',
  'nav.notifications': 'Notifications',
  'nav.learn': 'Learn',
  'nav.projects': 'Projects',
  'nav.ecosystem': 'Ecosystem',
  'nav.publish': 'Publish',
  'nav.admin': 'Moderation',
  'nav.settings': 'Settings',
  'nav.login': 'Log in',
  'nav.register': 'Create account',
  'nav.logout': 'Log out',
  'nav.search': 'Search',
  'nav.searchPlaceholder': 'Search packages, docs, discussions…',
  'action.run': 'Run',
  'action.running': 'Running…',
  'action.reset': 'Reset',
  'action.share': 'Share',
  'action.download': 'Download',
  'action.copy': 'Copy',
  'action.copied': 'Copied',
  'action.retry': 'Try again',
  'action.loadMore': 'Load more',
  'action.save': 'Save',
  'label.loading': 'Loading…',
  'label.empty': 'Nothing here yet',
  'label.error': 'Something went wrong',
  'label.theme': 'Toggle theme',
  'label.language': 'Language',
  'label.english': 'English',
  'label.persian': 'فارسی',
  'label.verified': 'Verified',
  'label.official': 'Official',
  'label.deprecated': 'Deprecated',
  'label.latest': 'latest',
  'label.downloads': 'downloads',
  'label.versions': 'versions',
  'label.readme': 'README',
  'label.install': 'Install',
  'label.output': 'Output',
  'label.problems': 'Problems',
  'label.examples': 'Examples',
  'label.duration': 'Duration',
  'label.exitCode': 'Exit code',
  'label.status': 'Status',
  'label.overview': 'Overview',
  'label.community': 'Community',
  'home.tagline': 'The developer platform for POORIA',
  'home.subtitle': 'Registry, playground, documentation, community and learning — every claim in this site is executed or verified, not asserted.',
  'home.quickstart': 'Quick start',
  'home.stats': 'Platform statistics',
};

const fa: Record<keyof typeof en, string> = {
  'nav.home': 'خانه',
  'nav.packages': 'بسته‌ها',
  'nav.playground': 'زمین بازی',
  'nav.docs': 'مستندات',
  'nav.community': 'انجمن',
  'nav.snippets': 'قطعه‌ها',
  'nav.notifications': 'اعلان‌ها',
  'nav.learn': 'یادگیری',
  'nav.projects': 'پروژه‌ها',
  'nav.ecosystem': 'اکوسیستم',
  'nav.publish': 'انتشار',
  'nav.admin': 'مدیریت محتوا',
  'nav.settings': 'تنظیمات',
  'nav.login': 'ورود',
  'nav.register': 'ساخت حساب',
  'nav.logout': 'خروج',
  'nav.search': 'جست‌وجو',
  'nav.searchPlaceholder': 'جست‌وجوی بسته، مستند و گفت‌وگو…',
  'action.run': 'اجرا',
  'action.running': 'در حال اجرا…',
  'action.reset': 'بازنشانی',
  'action.share': 'اشتراک',
  'action.download': 'دانلود',
  'action.copy': 'کپی',
  'action.copied': 'کپی شد',
  'action.retry': 'تلاش دوباره',
  'action.loadMore': 'بیشتر',
  'action.save': 'ذخیره',
  'label.loading': 'در حال بارگذاری…',
  'label.empty': 'هنوز چیزی نیست',
  'label.error': 'خطایی رخ داد',
  'label.theme': 'تغییر پوسته',
  'label.language': 'زبان',
  'label.english': 'English',
  'label.persian': 'فارسی',
  'label.verified': 'تأییدشده',
  'label.official': 'رسمی',
  'label.deprecated': 'منسوخ',
  'label.latest': 'آخرین',
  'label.downloads': 'دانلود',
  'label.versions': 'نسخه‌ها',
  'label.readme': 'راهنما',
  'label.install': 'نصب',
  'label.output': 'خروجی',
  'label.problems': 'خطاها',
  'label.examples': 'نمونه‌ها',
  'label.duration': 'مدت',
  'label.exitCode': 'کد خروج',
  'label.status': 'وضعیت',
  'label.overview': 'نمای کلی',
  'label.community': 'انجمن',
  'home.tagline': 'پلتفرم توسعه‌دهندگان زبان پوریا',
  'home.subtitle': 'رجیستری، زمین بازی، مستندات، انجمن و آموزش — هر ادعای این سایت اجرا یا راستی‌آزمایی شده است.',
  'home.quickstart': 'شروع سریع',
  'home.stats': 'آمار پلتفرم',
};

export type MessageKey = keyof typeof en;
const dictionaries: Record<Lang, Record<MessageKey, string>> = { en, fa };

interface I18nContextValue {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  setLang: (lang: Lang) => void;
  t: (key: MessageKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const STORAGE_KEY = 'pooria-hub-lang';

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
    return stored === 'fa' ? 'fa' : 'en';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'fa' ? 'rtl' : 'ltr';
    window.localStorage.setItem(STORAGE_KEY, lang);
  }, [lang]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const t = useCallback((key: MessageKey) => dictionaries[lang][key] ?? en[key], [lang]);
  const value = useMemo<I18nContextValue>(
    () => ({ lang, dir: lang === 'fa' ? 'rtl' : 'ltr', setLang, t }),
    [lang, setLang, t],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside I18nProvider');
  return context;
}
