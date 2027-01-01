# Civic Product Events Worker (`spicygov-events`)

A zero-dependency Cloudflare Worker at `POST https://govdataatlas.com/api/e` (also mounted at legacy `spicygov.ai/api/e`) that collects cookieless, privacy-preserving product telemetry from GovData Atlas and Civic Tech DC web apps and writes fixed-position rows to the Cloudflare Workers Analytics Engine dataset `civic_product_events`.

## Allowed Origins & Authoritative `site` Mapping

The Worker derives `site` (`blob2`) strictly from the verified `Origin` header. Any `site` field sent by a client body is ignored, and requests with missing or unlisted origins receive `403`.

| `Origin` | Recorded `site` (`blob2`) |
| --- | --- |
| `https://govdataatlas.com` | `spicygov` |
| `https://catalog.govdataatlas.com` | `ddk` |
| `https://congress.govdataatlas.com` | `congress` |
| `https://spicygov.ai` | `spicygov` |
| `https://ddk.spicygov.ai` | `ddk` |
| `https://congress.spicygov.ai` | `congress` |
| `https://vote.civictechdc.org` | `vote` |
| `https://civictechdc.github.io` | `congressional-tech` |
| `https://ref.formspec.org` | `refspec` |

## Analytics Engine Schema (`civic_product_events`)

- **`index1`** (`<= 48` chars): `${site}:${event}` (adaptive sampling key per site and event type).
- **Client-accepted `event` enum:** `view_open`, `search`, `result_click`, `action`, `data_perf`, `client_error`. (`api_call` is server-only in `ddk-viewer` and rejected with `400` here.)
- **Batching & limits:** Single event object or `{ "events": [...] }` (max `10` events per request, `4096` UTF-8 bytes max body, `IP_LIMIT` `60/60s` per edge PoP, `TOTAL_LIMIT` `2000/60s` per edge PoP).

### Positional Blobs (`blob1`..`blob14`)

| Slot | Field | Max | Notes |
| --- | --- | --- | --- |
| `blob1` | `event` | enum | Validated client event name |
| `blob2` | `site` | map | Derived strictly from `Origin` |
| `blob3` | `surface` | 48 | App surface / widget name |
| `blob4` | `route_template` | 96 | Strips `?query` and `#fragment` except `#/...` hash routes |
| `blob5` | `item_id` | 96 | Public entity/bill/document identifier |
| `blob6` | `query_norm` | 120 | Scrubbed; populated only on `search` and forced `""` on RefSpec `/read` |
| `blob7` | `engine_path` | 40 | Search or data engine path |
| `blob8` | `result_kind` | 32 | Clicked or returned item type |
| `blob9` | `action_name` | 40 | User action identifier |
| `blob10` | `status` | 32 | Outcome tag (e.g. `ok`, `zero`, `error`) |
| `blob11` | `search_id` | 16 | Alphanumeric/hyphen correlation ID linking `search` and `result_click` |
| `blob12` | `filters` | 120 | Scrubbed filter summary |
| `blob13` | `referrer_kind` | 64 | Coarse referrer category |
| `blob14` | `colo` | 8 | Server-side `request.cf.colo` only |

### Positional Doubles (`double1`..`double6`)

| Slot | Field | Default / Sentinel |
| --- | --- | --- |
| `double1` | `latency_ms` | `0` (`>= 0`) |
| `double2` | `result_count` | `-1` when omitted/N/A; `>= 0` on `search`/`action` |
| `double3` | `rank` | `0` (`>= 0` integer) |
| `double4` | `bytes` | `0` (`>= 0`) |
| `double5` | `http_status` | `0` (`0..999` integer) |
| `double6` | `count` | Always `1` (server-assigned) |

## Privacy & Safety Guarantees

- **No user tracking:** No cookies, no session IDs, no user-agent logging, no persisted IP addresses. `CF-Connecting-IP` is SHA-256 hashed in memory solely for the ephemeral `IP_LIMIT` bucket key.
- **Defense-in-depth query scrubbing (`scrubQuery`):** Lowercases and collapses whitespace, collapses URLs to `url:<hostname>` (dropping credentials, path, query, fragment, and raw IP literals), reduces standalone 5-digit or separated 9-digit US ZIPs (`20001`, `20001-1234`, `20001 1234`) to `zip:<first3>xx`, scrubs `zip=`/`zipcode=` parameters and embedded ZIP+4s, and redacts emails, SSNs (including bare 9-digit numbers), formatted and unformatted 10/11-digit NANP phone numbers, and street addresses while preserving statutory/bill identifiers (`hr 7866`, `42 u.s.c. 7401`, `40 cfr 60`, `p.l. 117-58`) and civic phrases (`2024 polling place`, `2024 supreme court`, `2024 voter registration drive`).
- **Hard RefSpec `/read/` guarantee:** When `site === 'refspec'` and either `action_name` is `read_passage` (case-insensitive) or `route_template` matches `/read` or `#/read` (case-insensitive, with or without leading `/`), `query_norm` is always forced to `""`.
- **CORS & caching:** Every response sets `Cache-Control: no-store` and `Vary: Origin`. Allowed origins receive exact `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials: true` (required for `navigator.sendBeacon`).
- **Fail-safe analytics sink:** Exceptions thrown by `CIVIC_EVENTS.writeDataPoint` are caught so client beacons still receive `204 No Content`.

## Deploy

From the repository root:

```bash
npx wrangler deploy --config deploy/events/wrangler.jsonc
```

## Querying & Reporting (`report.mjs`)

Queries target the Workers Analytics Engine SQL API (`/client/v4/accounts/{id}/analytics_engine/sql`), which supports derived-table outer aggregation for `search_ctr` and expects statements without trailing semicolons.

Print ready-to-run Workers Analytics Engine SQL (for Cloudflare MCP or direct POST, no token required):

```bash
node deploy/events/report.mjs --print-sql --days 7
node deploy/events/report.mjs --print-sql --days 30 --site spicygov --query search_ctr
```

Run live against the Cloudflare Analytics Engine SQL API (requires a token with **Account Analytics Read**):

```bash
CLOUDFLARE_API_TOKEN=... node deploy/events/report.mjs --days 7
CLOUDFLARE_API_TOKEN=... node deploy/events/report.mjs --days 7 --site refspec --json
```

## Tests

```bash
node --import tsx --test scripts/eventsWorker.test.ts
```
