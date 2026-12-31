# What a search engine must return

The search box and the results page do no matching of their own. Both call `fetchMultiCatalogSearch` in `src/utils/multiCatalogClient.ts` and share one search. The results page keeps visible records in place as new answers arrive. The answer comes from one `SearchEngine`, so replacing the built-in search means replacing that one object.

The types are `SearchEngine`, `MultiCatalogSearchResponse`, `LiveSearchMatch` and `SitePageMatch` in `src/types/entities.ts`. If this page and the types disagree, the types are right.

## The request

A search is `engine.search(query, { exact, onLocal, signal, collapseGroups, submitted })`. It runs in the reader's browser, so an engine that is a separate service must allow requests from the site's address.

- `query` is what the reader typed. The site asks for every query of two or more characters, including ZIP codes and other things the built-in search cannot answer.
- `exact` is true after the reader rejects a spelling correction. Search for the words as typed and return no `correction`.
- `collapseGroups` defaults to true. “Show all editions” requests the same search with grouping off. A new query restores grouping.
- `submitted` allows the optional browser encoder to run after a reader submits a search. Typing, suggestions and literal searches skip browser encoding.
- The search box asks after a pause of 180 ms in typing. The optional `onLocal` callback publishes the best answer so far as local files and live catalogs respond. Only complete final answers enter the results cache. The budget is 400 ms for 95% of answers (`UX-54` in `UX_DESIGN_STANDARD.md`).
- The optional `signal` cancels the request when the last reader leaves. A canceled search leaves no cached answer.
- Set `livePending` while more sources are answering and `degraded` when a requested source cannot finish. The page waits for the final answer before warning about incomplete coverage.
- To report a failure with no usable answer, throw. The reader then sees "Search unavailable" and a retry button. An empty answer means that nothing matched.

## The answer

| Field | Needed | What the site does with it |
| --- | --- | --- |
| `query` | yes | The query that was answered. |
| `matches` | yes | Records, best first. The search box shows the first 5. The results page shows all of them, 18 at a time, with a filter for each `archetypeLabel`. |
| `pendingCatalogs`, `catalogStatus` | no | Which sources are still answering and how each one finished. |
| `windowFull` | no | The answer reached its record limit. A row that fell below it can stay visible unless a source withdrew it. |
| `topics` | yes | Policy topics that fit, best first, as `{ id, promoted? }`. `id` is the topic slug, such as `health`. `fetchTopicsIndex()` lists all 32. |
| `dashboards` | yes | Dashboards that fit, best first, in the same form. `id` is the dashboard slug, such as `federal-budget`. `src/data/dashboardCatalog.ts` lists all 26, with search keywords. |
| `recognizedFormat` | no | `{ label, value }` when the query is written as an official ID: "Recognized Bill number format (H.R. 1)." |
| `identifierNote` | no | One sentence on what a code stands for. It replaces the `recognizedFormat` line on the results page. |
| `correction` | no | `{ originalQuery, correctedQuery, reason }` when the matches are for another spelling. `reason` is shown as written. |
| `guidanceMessage` | no | Why the query cannot be answered and what to try instead. Shown as written. |
| `suggestedExamples` | no | Queries offered when nothing is found. The site has its own if this is left out. |
| `aliasNote` | no | A notice above the results, for example on what a nickname stands for or what could not be searched. |
| `intentNote` | no | `{ modifier, label, href }`: a link to the dashboard that a word such as "lobbying" points to. |

Lists that found nothing are empty, not left out. The site supplies the title and text of topics and dashboards, and leaves out an `id` it has no page for. `promoted` puts a page above the records in the search box. The built-in search sets it when a nickname stands for that page, as "climate change" does for Environmental Protection.

All text is shown to readers as written, so it follows the wording rules in `UX_DESIGN_STANDARD.md`.

## Each record in `matches`

| Field | Needed | Meaning |
| --- | --- | --- |
| `archetype` and `key` | yes | Which page the record opens: `#/entity/<archetype>/<key>`. See the keys below. |
| `title`, `subtitle` | yes | The name, and a line that tells two records of one name apart. |
| `archetypeLabel` | yes | The type in words, such as "Federal agency". Also the name of the filter. |
| `engineGroup` | yes | `people`, `organizations`, `legal-policy` or `geography`. `src/data/archetypeRegistry.ts` has it for each archetype. |
| `catalog` | yes | The catalog the record came from. |
| `dataset`, `graphKey` | no | The source table and its full key, including any version columns, for Related records. |
| `date` | no | Publication day (`YYYY-MM-DD`) or year (`YYYY`) used for ranking. |
| `liveIdMatch` | no | A live source matched the primary key or a secondary identifier at tier 0. |
| `groupId`, `groupSize` | no | The service's group identifier and the number of editions in the group. |
| `collapsedCount`, `duplicateCount`, `collapsedCountIsLowerBound` | no | The card uses the count of hidden editions. An explicit zero takes precedence over group size. A trailing plus sign means the service counted at least that many. |
| `matchReason` | expected | Why it matched, in a few words. Rule 0.2 of `IA_STANDARD.md` asks for it on every result. |
| `identifierMatched` | no | The official ID that matched. The record is then filed under "Official ID". |
| `externalUrl`, `externalLabel` | no | Opens this address instead of a profile page. An address that starts with `#/` stays on the site. |
| `relatedLabel`, `relatedHref` | no | A second link, such as from a law to its bill. |
| `conflictFlag`, `aliasNote`, `groupedSamRegistrations` | no | A source disagreement, the reason behind a nickname, and SAM.gov registrations folded under one institution. |

Never return the same `archetype` and `key` twice.

The key is the part an engine is most likely to get wrong, because a wrong one opens "Record not found". These are the keys the built-in search returns:

| `archetype` | `key` |
| --- | --- |
| `federal-agency` | `urn:ref:federal-register-agency:145` |
| `member-of-congress` | Bioguide ID (`O000172`). A directory ID (`person:…`) opens the same page. |
| `federal-judge` | FJC number (`1391841`) or directory ID (`person:…`) |
| `corporate-family`, `hospital-research`, `court` | directory ID (`org:2c30ac312e8ac402`) |
| `bill-diff` | `111-hr-3590` |
| `federal-rule` | RIN (`2060-AV09`), or the Federal Register document number of a rule published since 2021 (`2026-25227`) |
| `executive-order` | order number, or the Federal Register document number if it has none |
| `court-case` | Supreme Court Database case ID (`1972-048`) |
| `popular-act` | the name of the law (`Clean Water Act`) |
| `congressional-committee` | committee system code, or directory ID (`org:…`) |
| `nonprofit-527` | EIN |
| `foreign-principal` | `<registration number>::<name as filed>` |
| `hearing-video` | hearing package ID |
| `atlas-concept` | the label of the concept |
| `gao-report` | report number in lower case (`gao-26-107738`) |
| `roll-call-vote` | `<Congress>-<house or senate>-<session>-<number>` (`119-house-1-145`) |
| `agency-lawsuit` | CourtListener docket ID |
| `nomination` | `<Congress>-pn-<number>` (`119-pn-12-2`) |
| `fcc-proceeding` | docket number (`26-133`) or rulemaking number (`RM-11426`) |
| `crs-report` | report number (`IF10590`) |
| `docket` | docket number on Regulations.gov (`EPA-HQ-OAR-2023-0072`) |
| `amendment` | `<Congress>-<hamdt or samdt>-<number>` (`117-hamdt-71`) |
| `gao-decision` | first number of the decision (`B-424464`) |
| `grant-opportunity` | opportunity ID at Grants.gov (`112354`) |
| `cfr-part` | title and part of the Code of Federal Regulations (`49-cfr-232`) |
| `nonprofit` | EIN without the dash (`131788491`), for groups that take in $5 million or more a year |
| `country` | code of the country at ForeignAssistance.gov (`egy`) |
| `sanction` | ID on the Treasury's sanctions lists (`4633`) |

## Switching engines

1. Write an object that implements `SearchEngine`. If the engine is a separate service, this object calls it and turns its answer into the shape above.
2. In `src/main.tsx`, call `provideSearchEngine(async () => yourEngine)` from `src/utils/multiCatalogClient.ts`.
3. Run `npm run check:search`. It asks 80 well-known queries and checks the first record, the topics and the dashboards of each answer. Its "query understanding" part tests only the built-in search.

Two lookups do not go through the engine. The connection tracer finds its two names in its own file (`src/utils/connectionFinder.ts`), and the filter boxes inside dashboard tables search only their own table.

## The built-in search and live DDK adapter

`src/main.tsx` loads the adapter on demand through `provideSearchEngine()`. The adapter starts local search and a queue of six catalogs together. At most two requests run at once. Each asks for 18 records by default. Code searches start with SpicyGov and SpicyRegs. Ordinary text searches start with the shared title index (`catalogIds=all`, `useSuperIndex=true`) and a fast catalog. Codes, quoted text, exact searches and filtered searches skip the shared index.

The title index gets 2.5 seconds, SpicyGov and SpicyEntities get 9 seconds each, and the other catalogs get 5 seconds each. Each source caches complete answers for a minute. For HTTP 500, 502 and 503, the adapter waits a random 0.5 to 1 second by default and retries once within the original deadline. Repeated failures, network errors, redirects, rate limits and timeouts pause just that source for 10 seconds. HTTP 400 and 501 pause only the optional title index. The six catalogs still run, so a missing title index alone leaves coverage intact. Standing notes about an older index or long rows also leave coverage intact.

The adapter reads the viewer’s `results[].locator.primaryKey` and the worker’s `rows[].key`. It accepts hyphens and underscores in dataset names. Records with a supported profile key open that profile. Other known tables use `externalUrl` to open the DDK viewer, filtered on one key field when available. A filter on part of a composite key can return several rows. The adapter discards unknown tables. `liveCardText.ts` turns the searched text into the line on a card, without the repeated title and internal codes. It remembers up to 4,096 withheld IDs for the session and checks them against previews, cached answers and final results. When a live SpicyEntities organization or person matches a local profile, the adapter keeps the profile and adds the live source credits.

Local ID matches come first, then positive live primary and secondary identifiers, then local name and alias matches. A zero calibrated score means the index abstained. Those records follow positive live matches. Uncalibrated records use tier 3. When a native record replaces a mirror, its own rank determines its position. The adapter keeps the source credits and edition counts. The remaining local and live matches take turns. Within a calibrated tier, a dated record can gain up to 0.12 before the discount for repeated titles. The adapter uses the UTC day for timestamps. The gain halves at 365 days. Repeated titles in the same tier retain 100%, 62%, 42% and then 30% of their score. Tier 0 and records with a positive numeric group ID skip the discount and consume no repeat slots. Primary keys, zero scores and invalid dates receive no gain. The adapter removes internal scores before showing the records.

The results page gives early replies 180 milliseconds to arrive together. Once records appear, a matching native profile can replace a table link in place. Lower-ranked records append to the list. Readers can apply higher-ranked arrivals with **Update**. The first exact code match can open **Related records** automatically only when it ranks first. Other cards wait for a click. One graph request reads up to 16 neighbors. The panel displays up to four per relationship. It uses the full key for graph requests and the stable ID for the page link. For example, Unified Agenda edition 202404 appears under the rule link for `0938-AU68`. Federal Register links use the document number and show the date separately. CFR part and U.S. Code section links use the title number together with the part or section number.

**Show records two steps away** requests complete two-step paths. The panel shows the intermediate record with each link. The service must confirm both `enforced` and `blockConduitTransit` under `metadata.fsgxPolicy`. Older services can send `fsgxPolicy` at the top level. If both receipts appear, both must confirm enforcement. Both views use labels and keys supplied by the graph. Neither calls `/api/resolve`.

### Hybrid search and the optional browser encoder

Ordinary searches use the viewer’s default GET. Literal searches send `searchMode=literal`. A valid query vector selects hybrid search on compatible catalogs. The viewer chooses the worker’s `mode`. Grouped and expanded answers use separate cache entries. With browser encoding enabled, submitted searches also have a separate entry so an earlier suggestion cannot suppress encoding.

Set all four `VITE_BROWSER_ENCODER_*` values in `.env.example` before building to enable local encoding. Use allowed HTTPS hosts that permit cross-origin reads. Serve the wasm-bindgen web build as a pair such as `vpack_enc_bg.wasm` and `vpack_enc.js` in the same directory. Supply the `.fsq1` model URL, its lowercase SHA-256 digest and the matching index's vector space ID. The model needs an embedded tokenizer. The browser uses its full output dimension.

After submission a web worker verifies the model on download and on each read from the browser's origin private file system (OPFS). It can spend up to 2.5 seconds on first use and 250 milliseconds with a loaded model. The browser encodes the query once. Each compatible request sends the same unit vector and its space as `queryVector` and `queryVectorSpace` in a JSON POST. Missing settings, unavailable storage, failed checks and timeouts leave encoding to the service. The shared title index accepts only the 256-dimensional `champion-bge-4l-h384-e256-int8body-emb4-256d-v1` space. Its descriptor includes the cosine metric, projection basis and a 64-character lowercase hexadecimal basis checksum. If the viewer rejects that descriptor, the browser falls back to GET and skips further vector attempts for one minute. A title-index HTTP 501 triggers a GET only if the service names hybrid or vector search as the problem.

`npm run check:search` tests the built-in search. The adapter tests cover live response formats, ranking, progressive display and failure isolation.

`src/utils/siteSearch.ts` is the static fallback. It knows official ID numbers, and the names in one published file: agencies, committees, members of Congress, judges, named laws, countries and the best-linked organizations. A second file holds the records that a page description marks with `inSearch`, such as unions and large nonprofits. It does not know bill titles, court case names, or other people and companies, and the results page says so.
