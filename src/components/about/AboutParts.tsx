import type { ReactNode } from 'react';
import { ABOUT_PAGES, type AboutPageId } from '../../data/aboutPages';
import { PageToolbar, type PageSearchProps } from '../PageToolbar';
import { ShareButton } from '../ShareButton';
import { Breadcrumb } from '../ui/Breadcrumb';
import { PageContents } from '../ui/PageContents';

export const LINK_CLASS = 'font-semibold text-link hover:underline underline-offset-2';

export function AboutSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="max-w-3xl space-y-3 text-sm sm:text-base text-ink-secondary leading-relaxed">
      <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-ink">{children}</ol>;
}

/** The frame of About and the pages under it. Without `page`, it is About itself. */
export function AboutFrame({
  page,
  search,
  intro,
  shareTitle,
  onGoHome,
  children,
}: {
  page?: AboutPageId;
  search: PageSearchProps;
  intro: ReactNode;
  shareTitle: string;
  onGoHome: () => void;
  children: ReactNode;
}) {
  const title = page ? ABOUT_PAGES[page].title : 'About';
  return (
    <div className="pb-16">
      <PageToolbar
        search={search}
        relatedLink={page ? { label: 'About', href: '#/about' } : { label: 'All sources', href: '#/sources' }}
      />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8">
        <div>
          <Breadcrumb
            items={[
              { label: 'Home', href: '#/', onClick: onGoHome },
              ...(page ? [{ label: 'About', href: '#/about' }] : []),
              { label: title },
            ]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">{title}</h1>
          {intro}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ShareButton page={{ kind: 'about', page }} title={shareTitle} />
          </div>
        </div>

        <PageContents />

        {children}
      </main>
    </div>
  );
}
