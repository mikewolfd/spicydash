/**
 * Static-analysis scanners for CL-SPEC-1 rules, shared by:
 *   - scripts/check-standards.ts
 *   - scripts/audit-dag-csv.ts
 *
 * Every scanner works on the syntax tree from scripts/astShared.ts, not on raw text.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  blankComments,
  findNodes,
  identifierName,
  isAstNode,
  isFunctionNode,
  lineNumberAt,
  listFunctions,
  memberPath,
  nodeField,
  nodeList,
  parseSource,
  pathCount,
  resolveLocalValue,
  unwrapExpression,
  walkAst,
  type AstNode,
  type ParsedSource,
} from './astShared.ts';
import { isCodeFile, isTestFile, type RepoGraph } from './dagShared.ts';

export const SHARED_FETCH_HELPERS = new Set([
  'src/utils/ddkFetch.ts',
  'src/utils/api.ts',
]);

const CATALOG_HOST_PATTERNS = [
  new RegExp(['data', 'govdataatlas', 'com'].join('\\.'), 'i'),
  new RegExp(['catalog', 'govdataatlas', 'com'].join('\\.'), 'i'),
  new RegExp(['congressional-data', 'govdataatlas', 'com'].join('\\.'), 'i'),
  new RegExp(['civictechdc-data', 'govdataatlas', 'com'].join('\\.'), 'i'),
  new RegExp(['dad', 'govdataatlas', 'com'].join('\\.'), 'i'),
  new RegExp(['data', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['ddk', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['congressional-data', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['civictechdc-data', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['data', 'spicy-regs', 'dev'].join('\\.'), 'i'),
];

export interface ViolationItem {
  rule: string;
  file: string;
  line?: number;
  detail: string;
}

export interface FunctionSizeEntry {
  key: string;
  file: string;
  name: string;
  startLine: number;
  lineCount: number;
  pathCount: number;
}

/** Rule 0: a file the parser cannot read would silently skip every other rule. */
export function findUnparseableSource(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath)) return [];
  try {
    parseSource(relPath, code);
    return [];
  } catch (err) {
    return [
      {
        rule: 'unparseable-source',
        file: relPath,
        detail: `No rule can check this file: ${err instanceof Error ? err.message : String(err)}`,
      },
    ];
  }
}

/**
 * Rule 1: explicit `any` in any position, and TypeScript suppression comments.
 */
export function findAnyOrTsIgnore(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath)) return [];
  const parsed = parseSource(relPath, code);
  const violations: ViolationItem[] = findNodes(parsed.program, 'TSAnyKeyword').map((node) => ({
    rule: 'no-any-or-ts-ignore',
    file: relPath,
    line: lineNumberAt(code, node.start),
    detail: 'Disallowed explicit any',
  }));
  for (const comment of parsed.comments) {
    const match = comment.value.match(/@ts-(?:ignore|expect-error|nocheck)\b/);
    if (!match) continue;
    violations.push({
      rule: 'no-any-or-ts-ignore',
      file: relPath,
      line: lineNumberAt(code, comment.start),
      detail: `Disallowed TypeScript suppression (${match[0]})`,
    });
  }
  return violations;
}

/** Functions that record a problem or hand it on. */
const REPORTING_CALLS = new Set([
  'logDegradedRead',
  'warnEmpty',
  'warnNull',
  'onError',
  'next',
  'reject',
]);

function isReportingCallee(callee: AstNode | null): boolean {
  const calleePath = memberPath(callee);
  if (!calleePath) return false;
  if (/^console\.(?:warn|error|info|log)$/.test(calleePath)) return true;
  const last = calleePath.split('.').at(-1) ?? '';
  return REPORTING_CALLS.has(last) || /^set\w*Error$/.test(last);
}

function isErrorStatusCall(node: AstNode): boolean {
  const callee = nodeField(node, 'callee');
  if (callee?.type !== 'MemberExpression') return false;
  if (identifierName(nodeField(callee, 'property')) !== 'status') return false;
  const code = nodeList(node, 'arguments')[0]?.value;
  return typeof code === 'number' && code >= 400;
}

/** A comment that starts with "Expected:" says why ignoring this error is right. */
function hasExpectedMarker(parsed: ParsedSource, node: AstNode): boolean {
  return parsed.comments.some(
    (c) => c.start >= node.start && c.end <= node.end && /^\W*Expected:\s*\S/.test(c.value)
  );
}

/** True when the code logs, rethrows, reports an error state, or uses the caught error. */
function reportsProblem(body: AstNode, errorName: string | null): boolean {
  let reports = false;
  walkAst(body, (node, ancestors) => {
    if (node.type === 'ThrowStatement') reports = true;
    if (node.type === 'CallExpression') {
      if (isReportingCallee(nodeField(node, 'callee')) || isErrorStatusCall(node)) reports = true;
    }
    if (errorName && identifierName(node) === errorName) {
      const parent = ancestors.at(-1);
      const isPropertyName =
        (parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) ||
        (parent?.type === 'Property' && parent.key === node && parent.value !== node && !parent.shorthand);
      if (!isPropertyName) reports = true;
    }
    return !reports;
  });
  return reports;
}

/**
 * Rule 2: a `catch` block must log, rethrow, report or use the error, or carry an
 * `Expected:` comment that says why nothing needs reporting. Any other comment is
 * not enough.
 */
export function findUncommentedEmptyCatches(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath)) return [];
  const parsed = parseSource(relPath, code);
  const violations: ViolationItem[] = [];
  for (const clause of findNodes(parsed.program, 'CatchClause')) {
    const body = nodeField(clause, 'body');
    if (!body) continue;
    if (reportsProblem(body, identifierName(nodeField(clause, 'param')))) continue;
    if (hasExpectedMarker(parsed, body)) continue;
    violations.push({
      rule: 'no-empty-catch',
      file: relPath,
      line: lineNumberAt(code, clause.start),
      detail:
        nodeList(body, 'body').length === 0
          ? 'Empty catch block; log the error or explain it with an "Expected:" comment'
          : 'Catch block hides the error; log it, rethrow it, or explain it with an "Expected:" comment',
    });
  }
  return violations;
}

/** Why a rejection handler hides the error, or null when it reports it. */
function silentHandlerReason(
  parsed: ParsedSource,
  call: AstNode,
  handler: AstNode,
  localFunctions: Map<string, AstNode>
): string | null {
  const target = unwrapExpression(handler) ?? handler;
  if (isReportingCallee(target)) return null;
  if (target.type === 'CallExpression') {
    return isReportingCallee(nodeField(target, 'callee'))
      ? null
      : 'handler comes from a call that is not a known error reporter';
  }
  const name = identifierName(target);
  if (name === 'undefined' || (target.type === 'Literal' && target.value === null)) return null;
  const fn = name ? localFunctions.get(name) : target;
  if (!fn || !isFunctionNode(fn)) return `handler "${name ?? target.type}" is not a known error reporter`;
  const body = nodeField(fn, 'body');
  const param = identifierName(nodeList(fn, 'params')[0]);
  if (body && reportsProblem(body, param)) return null;
  if (hasExpectedMarker(parsed, call) || hasExpectedMarker(parsed, fn)) return null;
  return name ? `handler "${name}" does nothing with the error` : 'handler does nothing with the error';
}

/**
 * Rule 3: `.catch(handler)` and `.then(ok, handler)` must report the rejection,
 * whether the handler is written inline or passed by name.
 */
export function findSilentCatchFallbacks(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath)) return [];
  const parsed = parseSource(relPath, code);
  const localFunctions = new Map(listFunctions(parsed).map((f) => [f.name, f.node]));
  const violations: ViolationItem[] = [];
  for (const call of findNodes(parsed.program, 'CallExpression')) {
    const callee = nodeField(call, 'callee');
    if (callee?.type !== 'MemberExpression') continue;
    const method = identifierName(nodeField(callee, 'property'));
    const args = nodeList(call, 'arguments');
    const handler = method === 'catch' ? args[0] : method === 'then' ? args[1] : undefined;
    if (!handler) continue;
    const reason = silentHandlerReason(parsed, call, handler, localFunctions);
    if (!reason) continue;
    violations.push({
      rule: 'no-silent-dot-catch',
      file: relPath,
      line: lineNumberAt(code, nodeField(callee, 'property')?.start ?? call.start),
      detail: `Silent .${method} rejection fallback: ${reason}`,
    });
  }
  return violations;
}

const TYPE_ONLY_KEYS = new Set([
  'type',
  'start',
  'end',
  'raw',
  'decorators',
  'optional',
  'typeAnnotation',
  'returnType',
  'typeParameters',
  'typeArguments',
  'accessibility',
  'declare',
]);

/**
 * Writes a function as text that ignores its own name, its local names, its types
 * and `=> x` versus `{ return x; }`, so a renamed copy gives the same text.
 */
export function normalisedFunctionBody(fn: AstNode, ownName: string): string {
  const localNames = new Map<string, string>([[ownName, '$self']]);
  const bind = (pattern: AstNode | null): void => {
    if (!pattern) return;
    const name = identifierName(pattern);
    if (name) {
      if (!localNames.has(name)) localNames.set(name, `$${localNames.size}`);
      return;
    }
    if (pattern.type === 'AssignmentPattern') bind(nodeField(pattern, 'left'));
    else if (pattern.type === 'RestElement') bind(nodeField(pattern, 'argument'));
    else if (pattern.type === 'ArrayPattern') nodeList(pattern, 'elements').forEach(bind);
    else if (pattern.type === 'ObjectPattern') {
      for (const prop of nodeList(pattern, 'properties')) bind(nodeField(prop, 'value') ?? prop);
    }
  };
  walkAst(fn, (node) => {
    if (isFunctionNode(node)) nodeList(node, 'params').forEach(bind);
    if (node.type === 'VariableDeclarator') bind(nodeField(node, 'id'));
    if (node.type === 'CatchClause') bind(nodeField(node, 'param'));
  });

  const write = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(write).join(',')}]`;
    if (!isAstNode(value)) return value === undefined ? '' : JSON.stringify(value) ?? '';
    const node = unwrapExpression(value) ?? value;
    const name = identifierName(node);
    if (name) return localNames.get(name) ?? name;
    if (isFunctionNode(node)) {
      const body = nodeField(node, 'body');
      const bodyText = body?.type === 'BlockStatement'
        ? write(body)
        : `BlockStatement{body:[ReturnStatement{argument:${write(body)}}]}`;
      return `fn(async:${String(Boolean(node.async))};${write(node.params)})${bodyText}`;
    }
    const fields = Object.entries(node)
      .filter(([key, v]) => !TYPE_ONLY_KEYS.has(key) && v !== undefined && v !== null)
      .map(([key, v]) => `${key}:${write(v)}`);
    return `${node.type}{${fields.join(';')}}`;
  };
  return write(fn);
}

/** Below this many syntax nodes two functions can be equal by accident, e.g. `(v) => v.trim()`. */
const MIN_DUPLICATE_BODY_NODES = 14;

interface TopLevelFunction {
  name: string;
  file: string;
  line: number;
  body: string | null;
}

function listTopLevelFunctions(relPath: string, content: string): TopLevelFunction[] {
  const parsed = parseSource(relPath, content);
  return listFunctions(parsed)
    .filter((f) => f.topLevel && f.name !== '(anonymous)')
    .map((f) => {
      let nodes = 0;
      walkAst(f.node, () => {
        nodes += 1;
      });
      return {
        name: f.name,
        file: relPath,
        line: lineNumberAt(content, f.start),
        body: nodes >= MIN_DUPLICATE_BODY_NODES ? normalisedFunctionBody(f.node, f.name) : null,
      };
    });
}

/**
 * Rule 4: two non-test files may not declare a top-level function with the same
 * name, and no two top-level functions may have the same body under different names.
 */
export function findDuplicateTopLevelFunctions(
  files: Array<{ relPath: string; content: string }>
): ViolationItem[] {
  const all = files
    .filter((f) => !isTestFile(f.relPath) && isCodeFile(f.relPath))
    .flatMap((f) => listTopLevelFunctions(f.relPath, f.content));
  const byName = new Map<string, TopLevelFunction[]>();
  const byBody = new Map<string, TopLevelFunction[]>();
  for (const fn of all) {
    byName.set(fn.name, [...(byName.get(fn.name) ?? []), fn]);
    if (fn.body) byBody.set(fn.body, [...(byBody.get(fn.body) ?? []), fn]);
  }

  const violations: ViolationItem[] = [];
  const report = (fn: TopLevelFunction, detail: string) =>
    violations.push({ rule: 'no-duplicate-top-level-function', file: fn.file, line: fn.line, detail });
  for (const [name, group] of byName) {
    const distinctFiles = [...new Set(group.map((f) => f.file))].sort();
    if (distinctFiles.length < 2) continue;
    for (const fn of group) {
      const others = distinctFiles.filter((f) => f !== fn.file).join(', ');
      report(fn, `Duplicate top-level function "${name}" also declared in ${others}`);
    }
  }
  for (const group of byBody.values()) {
    for (const fn of group) {
      const copies = group.filter((other) => other !== fn && other.name !== fn.name);
      if (copies.length === 0) continue;
      const where = copies.map((c) => `"${c.name}" (${c.file}:${c.line})`).join(', ');
      report(fn, `Top-level function "${fn.name}" has the same body as ${where}`);
    }
  }
  return violations;
}

/**
 * Rule 5: catalog URLs and hosts belong in src/config/ only.
 */
export function findHardcodedCatalogUrls(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath) || isTestFile(relPath) || relPath.startsWith('src/config/')) return [];
  const violations: ViolationItem[] = [];
  blankComments(parseSource(relPath, code)).split('\n').forEach((line, i) => {
    const match = CATALOG_HOST_PATTERNS.map((pat) => line.match(pat)).find(Boolean);
    if (!match) return;
    violations.push({
      rule: 'no-hardcoded-catalog-url',
      file: relPath,
      line: i + 1,
      detail: `Hardcoded catalog URL/host "${match[0]}" outside src/config/`,
    });
  });
  return violations;
}

/** True for a lookup table that is filled once, while the module loads, and never after. */
function isFilledOnlyAtLoad(parsed: ParsedSource, mapName: string): boolean {
  let writesAtLoad = 0;
  let writesLater = 0;
  walkAst(parsed.program, (node, ancestors) => {
    if (node.type !== 'CallExpression') return;
    if (memberPath(nodeField(node, 'callee')) !== `${mapName}.set`) return;
    if (ancestors.some(isFunctionNode)) writesLater += 1;
    else writesAtLoad += 1;
  });
  return writesAtLoad > 0 && writesLater === 0;
}

function moduleCacheProblem(parsed: ParsedSource, name: string, init: AstNode | null, kind: unknown): string | null {
  const value = unwrapExpression(init);
  if (value?.type === 'NewExpression' && identifierName(nodeField(value, 'callee')) === 'Map') {
    if (/cache/i.test(name)) return 'Module-level Map cache (use TtlCache instead)';
    const isEmpty = nodeList(value, 'arguments').length === 0;
    if (isEmpty && !isFilledOnlyAtLoad(parsed, name)) {
      return 'Module-level mutable Map cache (use TtlCache instead)';
    }
  }
  const startsEmpty = !value || identifierName(value) === 'undefined' || (value.type === 'Literal' && value.value === null);
  if (kind === 'let' && startsEmpty && /(?:inFlight|promise)$/i.test(name)) {
    return 'Hand-rolled module-level promise/in-flight cache (use TtlCache.getOrLoad)';
  }
  return null;
}

/**
 * Rule 6: module-level Map caches or hand-rolled in-flight promise caches outside
 * src/utils/ttlCache.ts.
 */
export function findModuleLevelMapCaches(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath) || isTestFile(relPath) || relPath === 'src/utils/ttlCache.ts') return [];
  const parsed = parseSource(relPath, code);
  const violations: ViolationItem[] = [];
  for (const statement of nodeList(parsed.program, 'body')) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? nodeField(statement, 'declaration') : statement;
    if (declaration?.type !== 'VariableDeclaration') continue;
    for (const declarator of nodeList(declaration, 'declarations')) {
      const name = identifierName(nodeField(declarator, 'id')) ?? '';
      const detail = moduleCacheProblem(parsed, name, nodeField(declarator, 'init'), declaration.kind);
      if (detail) {
        violations.push({
          rule: 'no-module-map-cache',
          file: relPath,
          line: lineNumberAt(code, declarator.start),
          detail,
        });
      }
    }
  }
  return violations;
}

/** True where the name is only a label (a property name, a type) and not a use of the value. */
function isLabelPosition(node: AstNode, parent: AstNode | undefined): boolean {
  if (!parent) return false;
  if (parent.type === 'MemberExpression') return parent.property === node && !parent.computed;
  if (parent.type === 'Property') return parent.key === node && !parent.shorthand;
  if (parent.type === 'TSPropertySignature' || parent.type === 'MethodDefinition') return parent.key === node;
  return parent.type === 'TSTypeQuery' || parent.type === 'TSMethodSignature';
}

/**
 * Rule 7: the global `fetch` in any form (called, renamed or passed on) outside the
 * shared fetch helpers.
 */
export function findRawFetchCalls(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath) || isTestFile(relPath) || SHARED_FETCH_HELPERS.has(relPath)) return [];
  const parsed = parseSource(relPath, code);
  const violations: ViolationItem[] = [];
  const report = (node: AstNode, what: string) =>
    violations.push({
      rule: 'no-raw-fetch',
      file: relPath,
      line: lineNumberAt(code, node.start),
      detail: `Raw ${what} outside shared fetch helpers (src/utils/api.ts or src/utils/ddkFetch.ts)`,
    });
  walkAst(parsed.program, (node, ancestors) => {
    if (node.type === 'MemberExpression' && /^(?:globalThis|window|self)\.fetch$/.test(memberPath(node) ?? '')) {
      report(node, `${memberPath(node)} use`);
      return false;
    }
    if (identifierName(node) === 'fetch' && !isLabelPosition(node, ancestors.at(-1))) report(node, 'fetch use');
    return true;
  });
  return violations;
}

/** Files a browser, Node or a person starts directly. */
function isEntryPoint(relPath: string): boolean {
  return (
    !relPath.startsWith('src/') ||
    relPath === 'src/App.tsx' ||
    relPath === 'src/main.tsx'
  );
}

/**
 * Rule 10: every non-test module under src/ must be reachable from an entry point
 * without passing through a test. Code that only tests use, code that nothing uses
 * and code that only dead code uses all fail.
 */
export function findTestOnlyModules(graph: RepoGraph): ViolationItem[] {
  const reachable = new Set<string>();
  const queue = graph.files
    .filter((f) => isEntryPoint(f.relPath) && !isTestFile(f.relPath))
    .map((f) => f.relPath);
  while (queue.length > 0) {
    const current = queue.pop();
    if (current === undefined || reachable.has(current)) continue;
    reachable.add(current);
    for (const edge of graph.byPath.get(current)?.internalEdges ?? []) queue.push(edge.target);
  }
  return graph.files
    .filter((f) => f.relPath.startsWith('src/') && !isTestFile(f.relPath) && !reachable.has(f.relPath))
    .map((f) => {
      const importers = f.importedBy.map((i) => i.source);
      const why =
        importers.length === 0
          ? 'Nothing imports this module'
          : importers.every(isTestFile)
            ? `Module is imported only by test file(s): ${importers.join(', ')}`
            : `Module is imported only by unused module(s): ${importers.filter((i) => !isTestFile(i)).join(', ')}`;
      return { rule: 'no-test-only-modules', file: f.relPath, detail: why };
    });
}

/**
 * Rule 12: length and number of paths of every function in non-test code.
 */
export function measureFunctions(relPath: string, code: string): FunctionSizeEntry[] {
  if (!isCodeFile(relPath) || isTestFile(relPath)) return [];
  return listFunctions(parseSource(relPath, code)).map((fn) => {
    const startLine = lineNumberAt(code, fn.start);
    return {
      key: `${relPath}::${fn.name}`,
      file: relPath,
      name: fn.name,
      startLine,
      lineCount: lineNumberAt(code, fn.node.end) - startLine + 1,
      pathCount: pathCount(fn.node),
    };
  });
}

const DEP_SECTIONS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const;

type DepSection = (typeof DEP_SECTIONS)[number];

interface PackageManifestShape {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

interface PackageLockShape {
  packages?: Record<string, PackageManifestShape & { version?: string }>;
}

function asRecord(val: unknown): Record<string, string> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

export function findPackageLockViolations(root: string): ViolationItem[] {
  const pkgPath = path.join(root, 'package.json');
  if (!fs.existsSync(pkgPath)) return [];

  const lockPath = path.join(root, 'package-lock.json');
  if (!fs.existsSync(lockPath)) {
    return [
      {
        rule: 'package-lock-sync',
        file: 'package-lock.json',
        detail: 'package-lock.json is missing; run `npm install` to generate a lockfile that matches package.json',
      },
    ];
  }

  let pkg: PackageManifestShape;
  let lock: PackageLockShape;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as PackageManifestShape;
  } catch (err) {
    // Surface manifest parse failure as a structured standards violation.
    return [
      {
        rule: 'package-lock-sync',
        file: 'package.json',
        detail: `Failed to parse package.json: ${err instanceof Error ? err.message : String(err)}`,
      },
    ];
  }

  try {
    lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as PackageLockShape;
  } catch (err) {
    // Surface lockfile parse failure as a structured standards violation.
    return [
      {
        rule: 'package-lock-sync',
        file: 'package-lock.json',
        detail: `Failed to parse package-lock.json: ${err instanceof Error ? err.message : String(err)}`,
      },
    ];
  }

  const packages = lock.packages;
  const rootEntry = packages?.[''];
  if (!packages || !rootEntry) {
    return [
      {
        rule: 'package-lock-sync',
        file: 'package-lock.json',
        detail: 'package-lock.json is missing root packages[""] metadata; regenerate with `npm install --package-lock-only`',
      },
    ];
  }

  const violations: ViolationItem[] = [];
  for (const section of DEP_SECTIONS) {
    const pkgDeps = asRecord(pkg[section as DepSection]);
    const lockDeps = asRecord(rootEntry[section as DepSection]);
    const allNames = new Set([...Object.keys(pkgDeps), ...Object.keys(lockDeps)]);

    for (const name of [...allNames].sort()) {
      const expected = pkgDeps[name];
      const locked = lockDeps[name];
      if (expected !== undefined && locked === undefined) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" (${expected}) is in package.json but missing from package-lock.json`,
        });
      } else if (expected === undefined && locked !== undefined) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" (${locked}) is in package-lock.json but removed from package.json`,
        });
      } else if (expected !== locked) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" disagrees: package.json has "${expected}" but package-lock.json has "${locked}"`,
        });
      } else if (
        section !== 'peerDependencies' &&
        !packages[`node_modules/${name}`]
      ) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" is missing resolved entry packages["node_modules/${name}"] in package-lock.json`,
        });
      }
    }
  }

  return violations;
}

const DOM_NODE_PATHS = new Set([
  'document.activeElement',
  'document.body',
  'document.documentElement',
  'document.head',
]);

/** True when the expression gives a DOM node, a list of them, or a React element. */
function yieldsDomNode(parsed: ParsedSource, node: AstNode | null, depth = 0): boolean {
  let target = unwrapExpression(node);
  if (target?.type === 'AwaitExpression') target = unwrapExpression(nodeField(target, 'argument'));
  if (!target || depth > 4) return false;
  if (target.type === 'JSXElement' || target.type === 'JSXFragment') return true;
  if (target.type === 'ArrayExpression') {
    return nodeList(target, 'elements').some((el) => yieldsDomNode(parsed, el, depth + 1));
  }
  if (DOM_NODE_PATHS.has(memberPath(target) ?? '')) return true;
  if (target.type === 'CallExpression') {
    const callee = unwrapExpression(nodeField(target, 'callee'));
    const method = callee?.type === 'MemberExpression' ? identifierName(nodeField(callee, 'property')) : identifierName(callee);
    return /^(?:querySelector(?:All)?|getElementById|closest|createElement|(?:get|find|query)(?:All)?By[A-Z]\w*)$/.test(method ?? '');
  }
  const name = identifierName(target);
  const init = name ? resolveLocalValue(parsed, name, target) : null;
  return init ? yieldsDomNode(parsed, init, depth + 1) : false;
}

/**
 * Rule 18: Prevent passing DOM nodes or React elements to assert.equal /
 * strictEqual / deepEqual / deepStrictEqual (Node inspects the full happy-dom
 * tree on mismatch, causing runaway memory use / OOM kills).
 */
export function findDomAssertEqualViolations(relPath: string, code: string): ViolationItem[] {
  if (!isTestFile(relPath) || !isCodeFile(relPath)) return [];
  const parsed = parseSource(relPath, code);
  return findNodes(parsed.program, 'CallExpression')
    .filter((call) =>
      /^assert\.(?:strict\.)?(?:equal|strictEqual|deepEqual|deepStrictEqual)$/.test(memberPath(nodeField(call, 'callee')) ?? '') &&
      nodeList(call, 'arguments').slice(0, 2).some((arg) => yieldsDomNode(parsed, arg))
    )
    .map((call) => ({
      rule: 'no-dom-assert-equal',
      file: relPath,
      line: lineNumberAt(code, call.start),
      detail:
        'Do not pass DOM nodes or React elements to assert.equal/strictEqual/deepEqual; compare with assert.ok(a === b) or assert scalar properties instead',
    }));
}
