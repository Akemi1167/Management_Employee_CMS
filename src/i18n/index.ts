import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { assignmentLocales } from '@/pages/pay-tags/assignment-locales';
import { rowLocales } from '@/pages/pay-tags/assignment-rows-locales';
import { builderLocales } from '@/pages/pay-tags/tag-builder-locales';
import { attendanceGenerateLocales } from '@/pages/hr/attendance-generate-locales';
import { portalPreviewLocales } from '@/pages/payroll/portal-preview-locales';
import vi from './locales/vi.json';
import en from './locales/en.json';
import zh from './locales/zh.json';

export const SUPPORTED_LANGUAGES = [
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'en', label: 'English' },
  { code: 'zh', label: '中文' },
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]['code'];

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      vi: { translation: { ...vi, tagBuilder: builderLocales.vi, assignment: assignmentLocales.vi, tagRows: rowLocales.vi, portalPreview: portalPreviewLocales.vi, attendanceGenerate: attendanceGenerateLocales.vi } },
      en: { translation: { ...en, tagBuilder: builderLocales.en, assignment: assignmentLocales.en, tagRows: rowLocales.en, portalPreview: portalPreviewLocales.en, attendanceGenerate: attendanceGenerateLocales.en } },
      zh: { translation: { ...zh, tagBuilder: builderLocales.zh, assignment: assignmentLocales.zh, tagRows: rowLocales.zh, portalPreview: portalPreviewLocales.zh, attendanceGenerate: attendanceGenerateLocales.zh } },
    },
    fallbackLng: 'vi',
    supportedLngs: ['vi', 'en', 'zh'],
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator', 'htmlTag'],
      caches: ['localStorage'],
      lookupLocalStorage: 'i18nextLng',
    },
  });

export default i18n;
