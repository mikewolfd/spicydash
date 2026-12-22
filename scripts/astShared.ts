/**
 * Real-parser helpers for the static gates.
 *
 * TypeScript 7 no longer ships a JavaScript syntax-tree API, so the gates use the
 * parser that comes with Vite. A gate that guesses at strings, comments and JSX
 * text with regular expressions can lose track after an apostrophe in a sentence
 * and miss everything behind it; a parser cannot.
 */
import path from 'node:path';
import { parseSync } from 'vite';
import { TtlCache } from '../src/utils/ttlCache.ts';

export interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

export interface AstComment {
  type: 'Line' | 'Block';
  value: string;
  start: number;
  end: number;
}

export interface ParsedSource {
  relPath: string;
  code: string;
  program: AstNode;
  comments: AstComment[];
}

export class SourceSyntaxError extends Error {}

/** Holds the few most recent files, so the rules that run on one file share a parse. */
const PARSE_CACHE = new TtlCache<ParsedSource>({ ttlMs: 60_000, maxEntries: 6 });

function languageOf(relPath: string): 'ts' | 'tsx' | 'js' | 'jsx' {
  const ext = path.extname(relPath);
  if (ext === '.tsx') return 'tsx';
  if (ext === '.jsx') return 'jsx';
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return 'js';
  return 'ts';
}

/** Parses one file, or throws `SourceSyntaxError`: a file the gates cannot read must not pass them. */
export function parseSource(relPath: string, code: string): ParsedSource {
  const key = `${relPath}\u0000${code}`;
  const cached = PARSE_CACHE.get(key);
  if (cached) return cached;
  const result = parseSync(relPath, code, { lang: languageOf(relPath), sourceType: 'module' });
  if (result.errors.length > 0) {
    throw new SourceSyntaxError(`${relPath}: ${result.errors[0].message}`);
  }
  const parsed: ParsedSource = {
    relPath,
    code,
    program: result.program as unknown as AstNode,
    comments: result.comments as AstComment[],
  };
  PARSE_CACHE.set(key, parsed);
  return parsed;
}

export function isAstNode(value: unknown): value is AstNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string' &&
    typeof (value as { start?: unknown }).start === 'number'
  );
}

export function childNodes(node: AstNode): AstNode[] {
  const out: AstNode[] = [];
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) if (isAstNode(item)) out.push(item);
    } else if (isAstNode(value)) {
      out.push(value);
    }
  }
  return out;
}

/** Visits every node; `ancestors` runs from the root to the parent. Return false to skip children. */
export function walkAst(
  root: AstNode,
  visit: (node: AstNode, ancestors: readonly AstNode[]) => boolean | void
): void {
  const ancestors: AstNode[] = [];
  const step = (node: AstNode): void => {
    if (visit(node, ancestors) === false) return;
    ancestors.push(node);
    for (const child of childNodes(node)) step(child);
    ancestors.pop();
  };
  step(root);
}

export function findNodes(root: AstNode, type: string): AstNode[] {
  const out: AstNode[] = [];
  walkAst(root, (node) => {
    if (node.type === type) out.push(node);
  });
  return out;
}

export function nodeField(node: AstNode | null | undefined, key: string): AstNode | null {
  const value = node?.[key];
  return isAstNode(value) ? value : null;
}

export function nodeList(node: AstNode | null | undefined, key: string): AstNode[] {
  const value = node?.[key];
  return Array.isArray(value) ? value.filter(isAstNode) : [];
}

export function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

export function identifierName(node: AstNode | null | undefined): string | null {
  return node && (node.type === 'Identifier' || node.type === 'JSXIdentifier') && typeof node.name === 'string'
    ? node.name
    : null;
}

/** `a.b?.c` as "a.b.c"; null when any part is computed from something other than a string. */
export function memberPath(node: AstNode | null | undefined): string | null {
  if (!node) return null;
  if (node.type === 'ThisExpression') return 'this';
  const name = identifierName(node);
  if (name) return name;
  if (node.type === 'ChainExpression' || node.type === 'TSNonNullExpression' || node.type === 'ParenthesizedExpression') {
    return memberPath(nodeField(node, 'expression'));
  }
  if (node.type !== 'MemberExpression') return null;
  const object = memberPath(nodeField(node, 'object'));
  const property = nodeField(node, 'property');
  const propertyName = node.computed ? stringValue(property) : identifierName(property);
  return object && propertyName ? `${object}.${propertyName}` : null;
}

/** The fixed text of a string literal, or of a template without `${}` parts. */
export function stringValue(node: AstNode | null | undefined): string | null {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && nodeList(node, 'expressions').length === 0) {
    return templateText(node);
  }
  return null;
}

/** The fixed words of a template literal, with "…" where each `${}` part goes. */
export function templateText(node: AstNode): string {
  return nodeList(node, 'quasis')
    .map((q) => (q.value as { cooked?: string | null } | undefined)?.cooked ?? '')
    .join('…');
}

/** Removes `as X`, `satisfies X`, `x!` and parentheses around an expression. */
export function unwrapExpression(node: AstNode | null | undefined): AstNode | null {
  let current = node ?? null;
  while (
    current &&
    ['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'ParenthesizedExpression', 'TSTypeAssertion', 'ChainExpression'].includes(current.type)
  ) {
    current = nodeField(current, 'expression');
  }
  return current;
}

export function isFunctionNode(node: AstNode | null | undefined): boolean {
  return (
    !!node &&
    (node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression')
  );
}

/** Position of the innermost ancestor that `accept` takes, or -1. */
export function nearestAncestor(ancestors: readonly AstNode[], accept: (node: AstNode) => boolean): number {
  for (let i = ancestors.length - 1; i >= 0; i--) if (accept(ancestors[i])) return i;
  return -1;
}

/** Replaces comments with spaces; offsets and line numbers stay the same. */
export function blankComments(parsed: ParsedSource): string {
  let out = '';
  let last = 0;
  for (const c of parsed.comments) {
    out += parsed.code.slice(last, c.start);
    out += parsed.code.slice(c.start, c.end).replace(/[^\n]/g, ' ');
    last = c.end;
  }
  return out + parsed.code.slice(last);
}

export interface NamedFunction {
  name: string;
  node: AstNode;
  /** Where the declaration starts, including `const name =`. */
  start: number;
  topLevel: boolean;
}

function functionNameFrom(node: AstNode, ancestors: readonly AstNode[]): { name: string; start: number } {
  const own = identifierName(nodeField(node, 'id'));
  if (own) return { name: own, start: node.start };
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const parent = ancestors[i];
    if (parent.type === 'VariableDeclarator') {
      const name = identifierName(nodeField(parent, 'id'));
      if (name) return { name, start: parent.start };
    }
    if (parent.type === 'Property' || parent.type === 'MethodDefinition' || parent.type === 'PropertyDefinition') {
      const name = identifierName(nodeField(parent, 'key'));
      if (name) return { name, start: parent.start };
    }
    // A wrapper such as memo(...) or useCallback(...) passes the name through.
    if (parent.type !== 'CallExpression' && parent.type !== 'TSAsExpression') break;
  }
  return { name: '(anonymous)', start: node.start };
}

const TOP_LEVEL_PARENTS = new Set([
  'Program',
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
  'VariableDeclaration',
  'VariableDeclarator',
]);

export function listFunctions(parsed: ParsedSource): NamedFunction[] {
  const out: NamedFunction[] = [];
  walkAst(parsed.program, (node, ancestors) => {
    if (!isFunctionNode(node)) return;
    const { name, start } = functionNameFrom(node, ancestors);
    out.push({ name, node, start, topLevel: ancestors.every((a) => TOP_LEVEL_PARENTS.has(a.type)) });
  });
  return out;
}

const BRANCH_TYPES = new Set([
  'IfStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
  'CatchClause',
  'ConditionalExpression',
]);

/**
 * Number of separate paths through one function (branches + 1). Nested functions
 * are counted on their own, so splitting a function up lowers its number.
 */
export function pathCount(fn: AstNode): number {
  let count = 1;
  walkAst(fn, (node) => {
    if (node !== fn && isFunctionNode(node)) return false;
    if (BRANCH_TYPES.has(node.type)) count += 1;
    else if (node.type === 'SwitchCase' && nodeField(node, 'test')) count += 1;
    else if (node.type === 'LogicalExpression' && (node.operator === '&&' || node.operator === '||')) count += 1;
    return true;
  });
  return count;
}

interface LocalDeclaration {
  name: string;
  declarator: AstNode;
  scope: AstNode;
}

const DECLARATIONS = new WeakMap<AstNode, LocalDeclaration[]>();

function listDeclarations(program: AstNode): LocalDeclaration[] {
  const known = DECLARATIONS.get(program);
  if (known) return known;
  const out: LocalDeclaration[] = [];
  walkAst(program, (node, ancestors) => {
    if (node.type !== 'VariableDeclarator') return;
    const name = identifierName(nodeField(node, 'id'));
    const scope = ancestors[nearestAncestor(ancestors, (a) => a.type === 'BlockStatement' || a.type === 'Program' || isFunctionNode(a))];
    if (name && scope) out.push({ name, declarator: node, scope });
  });
  DECLARATIONS.set(program, out);
  return out;
}

/** The value a plain variable was declared with, as seen from `at`; the nearest scope wins. */
export function resolveLocalValue(parsed: ParsedSource, name: string, at: AstNode): AstNode | null {
  const candidates = listDeclarations(parsed.program)
    .filter((d) => d.name === name && d.scope.start <= at.start && d.scope.end >= at.end)
    .sort((a, b) => a.scope.end - a.scope.start - (b.scope.end - b.scope.start));
  return candidates.length > 0 ? nodeField(candidates[0].declarator, 'init') : null;
}
