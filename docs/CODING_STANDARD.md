# The CivicLedger Invariant-First Coding Standard (`CL-SPEC-1`)

**Status:** Adopted  
**Optimization target:** *The cost of the 50th change.*

Style rules (quotes, indentation, semicolons) belong to formatters, not humans or agents. This specification governs the failure modes that actually compound architectural debt in a data-intensive, AI-agent-maintained TypeScript platform: **silent data drift, monolith gravity, duplicated micro-primitives, unbounded memory, and leaked wire schemas.**

---

## 1. The Seven Core Axioms

### Axiom I — Provenance Over Plausibility *(Data Honesty)*
In a public-records system, a plausible-looking wrong value is worse than an empty state.
- **SHALL:** Distinguish explicitly between the states in `src/types/coverage.ts`: `not_loaded`, `confirmed_empty`, `partial_sample`, `failed`, `not_covered`, and `complete`.
- **SHALL:** Derive every user-facing count, date span, citation, and URL strictly from source records or deterministic enum/URI rules.
- **SHALL NOT:** Synthesize placeholder records, silently substitute defaults for missing metrics, or round/truncate away provenance qualifiers (e.g., presenting a bounded sample as a full-table total).
- **Enforcement:** Rule 16 (capped reads must not drop their coverage) and unit tests asserting exact failure/empty semantics and sample-scope labels. See `docs/DATA_COVERAGE.md`.

### Axiom II — Single-Origin Primitives *(Zero Local Micro-Libraries)*
Copy-pasted helpers diverge silently across agent iterations until the same bill, date, or URL formats three different ways.
- **SHALL:** Place all cross-cutting coercion, formatting, ordinal/citation rules, and external endpoint constants in dependency-free leaf modules (`src/config/`, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`).
- **SHALL NOT:** Redefine local `s()`/`n()`/`clip()`/`formatOrdinal()` helpers, bill-type lookup maps, or raw catalog host URLs inside feature or service files.
- **SHALL:** When modifying a shared module, preserve existing exported signatures or migrate all call sites in the same atomic change.
- **Enforcement:** Rules 4 (duplicate functions) and 5 (hardcoded catalog URLs) in `scripts/check-standards.ts`.

### Axiom III — Registry Over Monolith *(Bounded Blast Radius)*
Adding one dashboard, dossier, or table explorer must never require editing a 4,000-line `switch` statement.
- **SHALL:** Model extensible families (dashboards, explorers, entity dossiers, topic briefings) as **typed plugin registries**: *one feature = one cohesive module + one registry registration*.
- **SHALL:** Enforce soft/hard file and function size ceilings:
  - Pure utilities & UI leaf components: **≤ 350 lines** (review trigger > 500)
  - Feature modules & server domain services: **≤ 600 lines** (hard ceiling **800**)
  - Any single function or component: **≤ 250 lines** (hard ceiling enforced via shrinking-only baseline)
- **SHALL NOT:** Mix transport (HTTP/Parquet I/O), transformation (pure logic), and presentation (JSX) in the same file.
- **Enforcement:** Rules 11 and 12, the file-length and function-length checks in `scripts/check-standards.ts` (shrinking-only baselines `scripts/oversized-baseline.json` and `scripts/oversized-functions-baseline.json` so existing monoliths cannot grow while being decomposed).

### Axiom IV — Explicit Failure Surfaces *(No Silent Swallows)*
Silent `.catch(() => {})` hides broken upstream tables, schema changes, and egress timeouts for weeks.
- **SHALL:** Wrap every optional or degraded upstream fetch in a helper that emits a structured warning (`{ source, table, op, durationMs, errorClass }`) before returning a typed fallback.
- **SHALL:** Use a single HTTP route wrapper (`asyncRoute`) for error logging, status mapping, safe client messages, and cache headers.
- **SHALL NOT:** Write empty `catch {}` blocks or `.catch(() => [])` without either a structured log call or a one-line comment citing a deliberate non-critical best-effort operation (e.g., startup pre-warm).
- **Enforcement:** Rules 2 and 3 (hidden errors in `catch` blocks and promise handlers). Nothing checks for `console.log` in request paths; reviewers do.

### Axiom V — Bounded State & Coalesced I/O
Unbounded `Map` caches and manual `let cached / let inFlight` pairs leak memory and stampede upstream Parquet storage.
- **SHALL:** Route all memoized remote reads through the shared bounded `TtlCache` with explicit `ttlMs`, `maxEntries`, and single-flight `getOrLoad` coalescing.
- **SHALL:** Never cache rejected promises or transient upstream errors.
- **SHALL:** Pass explicit row/column bounds and timeouts to every remote Parquet slice and external HTTP request.
- **Enforcement:** Rule 6 (module-level `Map` caches outside `src/utils/ttlCache.ts`) and Rule 7 (raw `fetch` outside the shared helpers, which set the timeouts). Nothing checks that a new helper sets a timeout; reviewers do.

### Axiom VI — Membrane Separation *(Wire Schema Never Crosses to UI)*
Internal storage vocabulary (`urn:ref:...`, `spicyentities`, `snake_case` columns, raw agency slugs) is a contract defect when rendered to a citizen.
- **SHALL:** Perform ingress normalization, query clamping, and filename/URL sanitization once at the server boundary (`httpHelpers.ts` + domain loaders).
- **SHALL:** Expose only typed, citizen-legible view models to React components; every enum or relationship code crossing into UI passes through an explicit formatter map with a safe human-readable fallback.
- **SHALL:** Keep all external links deterministically validated against allowlisted origins (no open redirects or unvalidated dynamic `href`s).
- **Enforcement:** Contract tests checking UI display formatters reject raw URNs/slugs, plus `src/server/securityHeaders.test.ts` for the response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`).

### Axiom VII — Proof Before Merge *(Mechanized Contracts)*
Confidence comes from executable invariants, not visual spot-checks.
- **SHALL:** Run with `strict: true`, `noFallthroughCasesInSwitch: true`, **0 `any`**, **0 `@ts-ignore`**, and **0 `@ts-expect-error`**.
- **SHALL:** Limit `as unknown as` strictly to documented I/O deserialization boundaries (e.g., untyped Parquet row objects), validated immediately into typed records.
- **SHALL:** Extract non-trivial business rules, matching, ranking, and formatting into pure functions testable via `node:test` with zero network mocks required.
- **SHALL:** Require `npm run check` (standards scan, type check, tests, build and bundle size) before any change is marked complete, and `npm run check:visual`, which also fails on browser console errors, before a release.

### Axiom VIII — Layer Rule *(Typed Data Over Parsed Display Text)*
The server owns facts, calculations, units, dates, sources, and coverage. The UI only formats them.
- **SHALL:** Emit raw typed values from the server along with unit, as-of date, source, and coverage (`complete`, `partial` with rows read and rows held, or `missing` with a reason).
- **SHALL NOT:** Parse a number, date, unit, or relationship back out of display text (for example, stripping `$`/`B` from a formatted stat string or regex-matching an `as of ...` date inside a summary sentence).
- **Enforcement:** Typed fields (`numericValue`, `unitKind`, `asOfDate`, `coverage`) on view-model contracts; regression tests verifying raw source totals directly.

---

## 2. Import Direction DAG

Imports may only flow **downward**. Upward or cross-feature circular imports are prohibited:

```text
Level 0:  src/config/          (static constants, URLs — zero imports)
Level 1:  src/types/           (pure TypeScript contracts — zero runtime code)
Level 2:  src/data/            (static registries & directory metadata — Level 0–1)
Level 3:  src/utils/           (pure functions — may import Level 0–2)
Level 4:  src/context/, src/hooks/ (browser side — Level 0–3)
          src/server/core/, src/server/httpHelpers.ts, src/server/logger.ts,
          src/server/manifestService.ts (shared server code — Level 0–3)
Level 5:  src/server/<domain>/ (explorers, dossiers, insights, graph — Level 0–4)
          src/components/      (React views & ErrorBoundary — Level 0–4; never imports src/server/)
Level 6:  server.ts, src/App.tsx, src/main.tsx (composition roots only — wiring, routing, middleware)
```

---

## 3. AI-Agent Iteration Protocol

Because both humans and coding agents evolve this repo, every change must follow four rules:
1. **Reuse First:** Search `src/config/`, `src/utils/` (which holds `ttlCache.ts`), `src/hooks/`, `src/server/httpHelpers.ts` and `src/server/core/` before writing any new helper or constant.
2. **Surgical Scope:** Keep diffs strictly bounded to the task. Do not refactor unrelated working code inside a feature change; log structural debt separately.
3. **Ratchet, Don't Rewrite:** When touching an oversized legacy file, extract the touched responsibility into the target registry/module rather than adding lines to the monolith.
4. **No Orphan Debt:** Every intentional exception carries a searchable tag with an owner and exit condition:
   ```ts
   // CL-DEBT(AXIOM-IV, owner:platform, remove-when:structured-logger-lands): best-effort warmup
   ```

---

## 4. Enforcement Matrix

GitHub runs `npm run check` on every pull request and on `main` (`.github/workflows/checks.yml`). Merge only when it passes. The rule numbers are the ones listed at the top of `scripts/check-standards.ts`, which is the authoritative list.

| Check | Mechanism | Runs in |
| --- | --- | --- |
| Strict types | `tsc --noEmit` (`strict: true`) | `npm run check` |
| No `any`, no suppressed type errors | `scripts/check-standards.ts`, Rule 1 | `npm run check` |
| Pure logic and cache invariants | `node --test` | `npm run check` |
| The site builds, and its scripts stay within budget | `vite build`, `scripts/check-bundle.ts` | `npm run check` |
| File size (≤ 800 lines), function size (≤ 250 lines), import direction, cycles | Rules 8, 9, 11 and 12 (size baselines may only shrink) | `npm run check` |
| Duplicate functions, hardcoded URLs, `Map` caches, raw `fetch`, hidden errors | Rules 2 to 7 | `npm run check` |
| Security headers | `src/server/securityHeaders.test.ts` | `npm run check` |
| No browser console errors on the audited pages | `scripts/check-visual.ts` | `npm run check:visual`, run by hand |
| Plain words, no internal names on the page | Formatter tests, Rules 19 and 20, and review | `npm run check` and review |

---

## 5. Status

Adopted. `scripts/oversized-baseline.json` and `scripts/oversized-functions-baseline.json` hold any file or function that is still over the size limits; entries may shrink but never grow. An exception that must stay carries a `CL-DEBT` comment (Section 3).
