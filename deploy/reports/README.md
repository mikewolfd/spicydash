# Reader reports

A small Cloudflare Worker behind the form at `govdataatlas.com/#/report`. It checks each report and files it as a public issue in this repository, labeled `reader report`. It stores nothing.

The form is a [Formspec](https://formspec.org) definition, `src/data/reportForm.json`. The page draws it, and this Worker reads the questions and choices from the same file.

## What keeps spam out

- Cloudflare Turnstile checks that a person is sending the form.
- Each reader can send about 3 reports a minute, and everyone together about 20. Only a report that passes the other checks counts toward the 20.
- Only pages on govdataatlas.com, legacy spicygov.ai, and the preview may send.
- A reader's words go inside a code block, so they can't notify anyone, show a picture or make a link.

## Setting it up

The Worker and its Turnstile widget ("SpicyGov report form") have been live since December 26, 2026. To set them up again:

1. In Cloudflare, create a Turnstile widget for `govdataatlas.com` (which covers www), `spicygov.ai`, and `mikewolfd.github.io`. Put its site key in `src/config/reportForm.ts`.
2. On GitHub, create a fine-grained token that can reach only this repository, with one permission: Issues, read and write.
3. From the top of this repository:

   ```bash
   npx wrangler deploy --config deploy/reports/wrangler.jsonc
   npx wrangler secret put BOT_CHECK_SECRET --config deploy/reports/wrangler.jsonc
   npx wrangler secret put GITHUB_TOKEN --config deploy/reports/wrangler.jsonc
   ```

When the token expires, reports fail and the form says so. Make a new one and run the last command again.

Tests: `node --import tsx --test scripts/reportWorker.test.ts`
