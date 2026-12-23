# What a search engine must return

The search box and the results page do no matching of their own. Both ask `GET /api/search` and show what it answers, in the order it answers. The answer comes from one `SearchEngine`, so replacing the built-in search means replacing that one object.

The types are `SearchEngine`, `MultiCatalogSearchResponse`, `LiveSearchMatch` and `SitePageMatch` in `src/types/entities.ts`. If this page and the types disagree, the types are right.

## The request

`GET /api/search?q=<words>&exact=1` becomes `engine.search(query, { exact })`.

- `query` is what the reader typed, cut to 120 characters. The browser sends every query of two or more characters, including ZIP codes and other things the built-in search cannot answer.
- `exact` is true after the reader rejects a spelling correction. Search for the words as typed and return no `correction`.
- The search box asks after a pause of 180 ms in typing, and nothing is suggested until the answer arrives. The budget is 400 ms for 95% of answers (`UX-54` in `UX_DESIGN_STANDARD.md`).
- To report a failure, throw. The reader then sees "Search unavailable" and a retry button. An empty answer means that nothing matched.

## The answer

| Field | Needed | What the site does with it |
| --- | --- | --- |
| `query` | yes | The query that was answered. |
| `matches` | yes | Records, best first. The search box shows the first 5. The results page shows all of them, 18 at a time, with a filter for each `archetypeLabel`. |
| `topics` | yes | Policy topics that fit, best first, as `{ id, promoted? }`. `id` is the topic slug, such as `health`. `/api/topics` lists all 32. |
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
| `member-of-congress` | Bioguide ID (`O000172`) or directory ID (`person:…`) |
| `federal-judge` | FJC number (`1391841`) or directory ID (`person:…`) |
| `corporate-family`, `hospital-research`, `court` | directory ID (`org:2c30ac312e8ac402`) |
| `bill-diff` | `111-hr-3590` |
| `federal-rule` | RIN (`2060-AV09`) |
| `executive-order` | order number, or the Federal Register document number if it has none |
| `court-case` | Supreme Court Database case ID (`1972-048`) |
| `popular-act` | the name of the law (`Clean Water Act`) |
| `congressional-committee` | committee system code, or directory ID (`org:…`) |
| `nonprofit-527` | EIN |
| `foreign-principal` | `<registration number>::<name as filed>` |
| `hearing-video` | hearing package ID |
| `atlas-concept` | the label of the concept |

## Switching engines

1. Write an object that implements `SearchEngine`. If the engine is a separate service, this object calls it and turns its answer into the shape above.
2. Use it in place of `builtInSearchEngine` in `src/server/routes/catalogRoutes.ts` and in `warmSearch` in `server.ts`.
3. Run `npm run check:search`. It asks `/api/search` 80 well-known queries and checks the first record, the topics and the dashboards of each answer. Its "query understanding" part tests only the built-in search.

Two lookups do not go through the engine. The connection tracer finds its two names with `/api/graph/nodes`, and the filter boxes inside dashboard tables search only their own table.

## Bill titles from SpicyEngine

The built-in search holds the titles of the newest 2,500 bills. With `SPICYENGINE_URL` set, it also asks SpicyEngine, which holds over 420,000. The code is in `src/server/search/spicyEngineBills.ts`.

- It asks the `legislation` collection for bills (`source_id` `congress_bills`) whose title has every word. The `member_key` of a bill is the key of its page here, such as `111-hr-3590`.
- The engine gives dozens of short titles the same score. So titles with the exact words come first, then the newest Congress.
- Bill numbers are looked up without the engine, as before.
- A search waits 250 ms for the engine and then goes on without it. The late answer is kept, so the same search finds more a moment later.
- Answers are kept for 15 minutes. After three failures in a row the engine is not asked for a minute.
- The engine does not match the start of a word. While a reader is still typing one, only the newest bills are found.
- Everything else still comes from the built-in search. Its directory of people, companies, agencies and committees has the same source as the engine's `spicy_entities` collection.

The first search for a word is slow while an index is on remote storage, so keep the `legislation` index on the engine's own disk.
