# The CivicLedger Invariant-First Coding Standard (`CL-SPEC-1`)

**Status:** Adopted  
**Optimization target:** *The cost of the 50th change.*

Style rules (quotes, indentation, semicolons) belong to formatters, not humans or agents. This specification governs the failure modes that actually compound architectural debt in a data-intensive, AI-agent-maintained TypeScript platform: **silent data drift, monolith gravity, duplicated micro-primitives, unbounded memory, and leaked wire schemas.**

---

## 1. The Seven Core Axioms

### Axiom I — Provenance Over Plausibility *(Data Honesty)*
In a public-records system, a plausible-looking wrong value is worse than an empty state.
- **SHALL:** Distinguish explicitly between `not_loaded`, `empty_confirmed`, `partial_sample`, and `upstream_failed`.
- **SHALL:** Derive every user-facing count, date span, citation, and URL strictly from source records or deterministic enum/URI rules.
- **SHALL NOT:** Synthesize placeholder records, silently substitute defaults for missing metrics, or round/truncate away provenance qualifiers (e.g., presenting a bounded sample as a full-table total).
- **Enforcement:** Unit tests asserting exact failure/empty semantics and sample-scope labels.

### Axiom II — Single-Origin Primitives *(Zero Local Micro-Libraries)*
Copy-pasted helpers diverge silently across agent iterations until the same bill, date, or URL formats three different ways.
- **SHALL:** Place all cross-cutting coercion, formatting, ordinal/citation rules, and external endpoint constants in dependency-free leaf modules (`src/config/`, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`).
- **SHALL NOT:** Redefine local `s()`/`n()`/`clip()`/`formatOrdinal()` helpers, bill-type lookup maps, or raw catalog host URLs inside feature or service files.
- **SHALL:** When modifying a shared module, preserve existing exported signatures or migrate all call sites in the same atomic change.
- **Enforcement:** PR/agent pre-flight grep gate for duplicate helper names and hardcoded origin URLs.

### Axiom III — Registry Over Monolith *(Bounded Blast Radius)*
Adding one dashboard, dossier, or table explorer must never require editing a 4,000-line `switch` statement.
- **SHALL:** Model extensible families (dashboards, explorers, entity dossiers, topic briefings) as **typed plugin registries**: *one feature = one cohesive module + one registry registration*.
- **SHALL:** Enforce soft/hard file and function size ceilings:
  - Pure utilities & UI leaf components: **≤ 350 lines** (review trigger > 500)
  - Feature modules & server domain services: **≤ 600 lines** (hard ceiling **800**)
  - Any single function or component: **≤ 250 lines** (hard ceiling enforced via shrinking-only baseline)
- **SHALL NOT:** Mix transport (HTTP/Parquet I/O), transformation (pure logic), and presentation (JSX) in the same file.
- **Enforcement:** CI file-length and function-length checks in `scripts/check-standards.ts` (shrinking-only baselines `scripts/oversized-baseline.json` and `scripts/oversized-functions-baseline.json` so existing monoliths cannot grow while being decomposed).

### Axiom IV — Explicit Failure Surfaces *(No Silent Swallows)*
Silent `.catch(() => {})` hides broken upstream tables, schema changes, and egress timeouts for weeks.
- **SHALL:** Wrap every optional or degraded upstream fetch in a helper that emits a structured warning (`{ source, table, op, durationMs, errorClass }`) before returning a typed fallback.
- **SHALL:** Use a single HTTP route wrapper (`asyncRoute`) for error logging, status mapping, safe client messages, and cache headers.
- **SHALL NOT:** Write empty `catch {}` blocks or `.catch(() => [])` without either a structured log call or a one-line comment citing a deliberate non-critical best-effort operation (e.g., startup pre-warm).
- **Enforcement:** Custom lint rule banning bare empty catches and raw `console.log` inside runtime request paths.

### Axiom V — Bounded State & Coalesced I/O
Unbounded `Map` caches and manual `let cached / let inFlight` pairs leak memory and stampede upstream Parquet storage.
- **SHALL:** Route all memoized remote reads through the shared bounded `TtlCache` with explicit `ttlMs`, `maxEntries`, and single-flight `getOrLoad` coalescing.
- **SHALL:** Never cache rejected promises or transient upstream errors.
- **SHALL:** Pass explicit row/column bounds and timeouts to every remote Parquet slice and external HTTP request.
- **Enforcement:** Ban module-level `new Map()` named `*CACHE*` outside `src/server/ttlCache.ts`; require timeout constants on fetch helpers.

### Axiom VI — Membrane Separation *(Wire Schema Never Crosses to UI)*
Internal storage vocabulary (`urn:ref:...`, `spicyentities`, `snake_case` columns, raw agency slugs) is a contract defect when rendered to a citizen.
- **SHALL:** Perform ingress normalization, query clamping, and filename/URL sanitization once at the server boundary (`httpHelpers.ts` + domain loaders).
- **SHALL:** Expose only typed, citizen-legible view models to React components; every enum or relationship code crossing into UI passes through an explicit formatter map with a safe human-readable fallback.
- **SHALL:** Keep all external links deterministically validated against allowlisted origins (no open redirects or unvalidated dynamic `href`s).
- **Enforcement:** Contract tests checking UI display formatters reject raw URNs/slugs, plus security-header smoke tests (`X-Content-Type-Options: nosniff`, `Referrer-Policy`).

### Axiom VII — Proof Before Merge *(Mechanized Contracts)*
Confidence comes from executable invariants, not visual spot-checks.
- **SHALL:** Run with `strict: true`, `noFallthroughCasesInSwitch: true`, **0 `any`**, **0 `@ts-ignore`**, and **0 `@ts-expect-error`**.
- **SHALL:** Limit `as unknown as` strictly to documented I/O deserialization boundaries (e.g., untyped Parquet row objects), validated immediately into typed records.
- **SHALL:** Extract non-trivial business rules, matching, ranking, and formatting into pure functions testable via `node:test` with zero network mocks required.
- **SHALL:** Require `npm run check` (`tsc --noEmit` + `npm test` + `vite build`) plus a live route smoke check (0 console errors) before any change is marked complete.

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
Level 4:  src/context/, src/server/core/ (ttlCache, httpHelpers, context — Level 0–3)
Level 5:  src/server/<domain>/ (explorers, dossiers, insights, graph — Level 0–4)
          src/components/      (React views & ErrorBoundary — Level 0–4; never imports src/server/)
Level 6:  server.ts, src/App.tsx, src/main.tsx (composition roots only — wiring, routing, middleware)
```

---

## 3. AI-Agent Iteration Protocol

Because both humans and coding agents evolve this repo, every change must follow four rules:
1. **Reuse First:** Search `src/config/`, `src/utils/`, and `src/server/core/` before writing any new helper or constant.
2. **Surgical Scope:** Keep diffs strictly bounded to the task. Do not refactor unrelated working code inside a feature change; log structural debt separately.
3. **Ratchet, Don't Rewrite:** When touching an oversized legacy file, extract the touched responsibility into the target registry/module rather than adding lines to the monolith.
4. **No Orphan Debt:** Every intentional exception carries a searchable tag with an owner and exit condition:
   ```ts
   // CL-DEBT(AXIOM-IV, owner:platform, remove-when:structured-logger-lands): best-effort warmup
   ```

---

## 4. Enforcement Matrix

| Check | Mechanism | Mode |
| --- | --- | --- |
| Strict types, no `any`, no suppressed errors | `tsc --noEmit` (`strict: true`) | Hard fail (`npm run check`) |
| Pure logic & cache/primitive invariants | `node --test` (`src/**/*.test.ts`) | Hard fail (`npm run check`) |
| Production bundle integrity | `vite build` | Hard fail (`npm run check`) |
| File-size (≤ 800L), function-size (≤ 250L) & import DAG | `scripts/check-standards.ts` (`npm run check`) | Hard fail (shrinking-only baselines) |
| Duplicate URLs, `Map` caches, empty catches | Static grep / AST lint check | Fail in CI |
| Security headers & zero-console-error routes | Automated smoke check | Release gate |
| Citizen copy / no wire-schema leakage | Formatter tests + review | Review + test gate |

---

## 5. Adoption Path

Because CivicLedger already passes `strict: true` with centralized primitives, `TtlCache`, and `httpHelpers`, adopting `CL-SPEC-1` requires **no big-bang rewrite** — only three lightweight steps:
1. Keep this specification maintained at `docs/CODING_STANDARD.md` alongside ADRs for ratcheting exceptions on existing server monoliths.
2. Add a small `scripts/check-standards.ts` gate wired into `npm run check` to mechanically enforce Axioms II, III (ratchet), IV, V, and VII.
3. Migrate one legacy module family per iteration (starting with `dashboardExplorerService` → `src/server/explorers/`) as features touch it.
