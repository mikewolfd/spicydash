/**
 * Pages in the site go by a part of the address after "#", which a site that previews links never
 * sees: every link would look like the home page. So each dashboard, each topic and the About page also
 * has a small page of its own (written by scripts/build-share-pages.ts) that names it and then opens it.
 */
import type { AboutPageId } from '../data/aboutPages.ts';
import { SHARE_IMAGE, SITE_ADDRESS, SITE_NAME } from '../data/siteName.ts';

export type SharedPage = { kind: 'dashboard'; id: string } | { kind: 'topic'; id: string } | { kind: 'about'; page?: AboutPageId };

/** Folder of the page to share, from the top of the site: "dashboard/federal-budget/". */
export const sharePathOf = (page: SharedPage): string =>
  page.kind === 'about' ? `about/${page.page ? `${page.page}/` : ''}` : `${page.kind}/${encodeURIComponent(page.id)}/`;

/** The address to share, on the copy of the site that is open. */
export const shareAddressOf = (page: SharedPage, openPage: string): string =>
  new URL(sharePathOf(page), openPage.replace(/[?#].*$/, '')).href;

/** Previews cut a description off at about this length. */
const MAX_DESCRIPTION = 200;

function clipDescription(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_DESCRIPTION) return clean;
  return `${clean.slice(0, MAX_DESCRIPTION).replace(/[\s,;:]+\S*$/, '')}…`;
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function sharePageHtml(page: SharedPage, title: string, finding: string): string {
  const path = sharePathOf(page);
  const address = `${SITE_ADDRESS}${path}`;
  // Climbs back to the top of the site, so the page works at any address it is published at.
  const top = path.replace(/[^/]+\//g, '../');
  const target = `${top}#/${path.slice(0, -1)}`;
  const name = escapeHtml(title);
  const description = escapeHtml(clipDescription(finding));
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${name} · ${SITE_NAME}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${address}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:title" content="${name}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${address}" />
    <meta property="og:image" content="${SITE_ADDRESS}${SHARE_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="627" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" href="${top}favicon.svg" type="image/svg+xml" />
    <script>window.location.replace('${target}');</script>
  </head>
  <body>
    <h1>${name}</h1>
    <p>${description}</p>
    <p><a href="${target}">Open this page on ${SITE_NAME}</a></p>
  </body>
</html>
`;
}
