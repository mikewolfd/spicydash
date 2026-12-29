import { CONSULTING_NAME, SITE_NAME } from './siteName.ts';

/** The pages under About. The key is the end of the page's address: `#/about/use-ai`. */
export const ABOUT_PAGES = {
  'use-ai': {
    title: `How to use AI with ${SITE_NAME}`,
    summary: `Have your AI app explain a page or, if it can open files online, search the records for you. Learn how to check its answers.`,
  },
  'more-help': {
    title: 'Custom analysis and sister projects',
    summary: `${CONSULTING_NAME}, run by the maker of ${SITE_NAME}, can help with specific data questions and custom analysis for a fee. Free sister projects go further into some subjects.`,
  },
} as const;

export type AboutPageId = keyof typeof ABOUT_PAGES;

export const isAboutPageId = (value: string): value is AboutPageId => Object.hasOwn(ABOUT_PAGES, value);
