import { SITE_NAME } from './siteName.ts';

/** The pages under About. The key is the end of the page's address: `#/about/use-ai`. */
export const ABOUT_PAGES = {
  'use-ai': {
    title: `How to use AI with ${SITE_NAME}`,
    summary: `Have ChatGPT, Claude or Gemini explain a page or search the records for you, and learn how to check its answers.`,
  },
  'more-help': {
    title: 'Custom analysis and sister projects',
    summary: `Where to take a question that ${SITE_NAME} doesn’t answer, and free sites that go further into some subjects.`,
  },
} as const;

export type AboutPageId = keyof typeof ABOUT_PAGES;

export const isAboutPageId = (value: string): value is AboutPageId => Object.hasOwn(ABOUT_PAGES, value);
