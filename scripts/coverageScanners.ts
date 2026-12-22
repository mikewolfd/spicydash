/**
 * Static-analysis scanner for Axiom I data coverage (Rule 16).
 *
 * A bounded read may return part of a table. Whoever makes the call must look at the
 * `coverage` (or `sampled`) part of that call's own result, or hand the whole result
 * on. The rule follows each call separately and covers every server module.
 */
import {
  identifierName,
  isFunctionNode,
  lineNumberAt,
  nearestAncestor,
  nodeField,
  nodeList,
  parseSource,
  walkAst,
  type AstNode,
  type ParsedSource,
} from './astShared.ts';
import { isCodeFile, isTestFile } from './dagShared.ts';
import type { ViolationItem } from './standardsScanners.ts';

/** Helpers that may return part of a table and say so in their result. */
const BOUNDED_READS = ['readBoundedParquetSlice', 'readCachedDossierSlice'];

const COVERAGE_FIELDS = new Set(['coverage', 'sampled']);

type Verdict = { ok: true; wrapper?: string } | { ok: false; why: string };

const HANDLED: Verdict = { ok: true };

/** Every use of `name` inside `scope`, with its parents, except the declaration itself. */
function usesOf(scope: AstNode, name: string, declaredAt: AstNode): Array<{ node: AstNode; parent: AstNode }> {
  const out: Array<{ node: AstNode; parent: AstNode }> = [];
  walkAst(scope, (node, ancestors) => {
    if (identifierName(node) !== name || node === declaredAt) return;
    const parent = ancestors.at(-1);
    if (!parent) return;
    if (parent.type === 'MemberExpression' && parent.property === node && !parent.computed) return;
    if (parent.type === 'Property' && parent.key === node && parent.value !== node && !parent.shorthand) return;
    out.push({ node, parent });
  });
  return out;
}

function checkPattern(pattern: AstNode, scope: AstNode): Verdict {
  if (pattern.type === 'ObjectPattern') {
    const parts = nodeList(pattern, 'properties');
    if (parts.some((p) => p.type === 'RestElement')) return HANDLED;
    const kept = parts.filter((p) => COVERAGE_FIELDS.has(identifierName(nodeField(p, 'key')) ?? ''));
    const names = parts.map((p) => identifierName(nodeField(p, 'key'))).join(', ');
    if (kept.length === 0) return { ok: false, why: `takes only { ${names} } and drops coverage` };
    const isUsed = kept.some((p) => {
      const value = nodeField(p, 'value');
      const bound = value?.type === 'AssignmentPattern' ? nodeField(value, 'left') : value;
      const name = identifierName(bound);
      return !bound || !name || usesOf(scope, name, bound).some((u) => u.node.start > pattern.end || u.node.end < pattern.start);
    });
    return isUsed ? HANDLED : { ok: false, why: 'takes coverage out of the result and never uses it' };
  }
  const name = identifierName(pattern);
  if (!name) return { ok: false, why: 'stores the result in a way that hides its coverage' };
  for (const { node, parent } of usesOf(scope, name, pattern)) {
    if (parent.type === 'MemberExpression' && parent.object === node) {
      if (COVERAGE_FIELDS.has(identifierName(nodeField(parent, 'property')) ?? '')) return HANDLED;
      continue;
    }
    if (parent.type === 'VariableDeclarator' && parent.init === node) {
      const inner = nodeField(parent, 'id');
      if (inner && checkPattern(inner, scope).ok) return HANDLED;
      continue;
    }
    if (parent.type === 'AssignmentExpression' && parent.left === node) continue;
    // Handed on whole (argument, return value, object field): the receiver has the coverage.
    if (['CallExpression', 'ReturnStatement', 'Property', 'ArrayExpression', 'ArrowFunctionExpression', 'SpreadElement'].includes(parent.type)) {
      return HANDLED;
    }
  }
  return { ok: false, why: `reads the rows of "${name}" and never its coverage` };
}

function enclosingScope(ancestors: readonly AstNode[]): AstNode {
  return ancestors[Math.max(0, nearestAncestor(ancestors, isFunctionNode))];
}

const TRANSPARENT = new Set([
  'AwaitExpression',
  'TSAsExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
  'ConditionalExpression',
  'LogicalExpression',
  'ChainExpression',
]);

/** Checks the function given to `.then(...)`, which receives the whole result. */
function checkThenCallback(callback: AstNode | undefined): Verdict {
  if (!callback || !isFunctionNode(callback)) return HANDLED;
  const param = nodeList(callback, 'params')[0];
  return param ? checkPattern(param, callback) : { ok: false, why: 'throws the result away' };
}

/** Follows the value of `node` outwards until something takes it. */
function followResult(node: AstNode, ancestors: readonly AstNode[]): Verdict {
  let current = node;
  let position: number | null = null;
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const parent = ancestors[i];
    if (TRANSPARENT.has(parent.type)) {
      current = parent;
      continue;
    }
    if (parent.type === 'MemberExpression' && parent.object === current) {
      const property = identifierName(nodeField(parent, 'property')) ?? '';
      const call = ancestors[i - 1];
      if (call?.type === 'CallExpression' && call.callee === parent) {
        if (property === 'then') return checkThenCallback(nodeList(call, 'arguments')[0]);
        if (property === 'catch' || property === 'finally') {
          current = call;
          i -= 1;
          continue;
        }
      }
      return COVERAGE_FIELDS.has(property)
        ? HANDLED
        : { ok: false, why: `takes only .${property} and drops coverage` };
    }
    if (parent.type === 'ArrayExpression' && position === null) {
      position = (parent.elements as unknown[]).indexOf(current);
      current = parent;
      continue;
    }
    if (parent.type === 'CallExpression') {
      const method = identifierName(nodeField(nodeField(parent, 'callee'), 'property'));
      if (position !== null && (method === 'all' || method === 'allSettled')) {
        current = parent;
        continue;
      }
      return HANDLED;
    }
    if (parent.type === 'VariableDeclarator') {
      const id = nodeField(parent, 'id');
      const target = position !== null && id?.type === 'ArrayPattern'
        ? ((id.elements as Array<AstNode | null>)[position] ?? null)
        : id;
      return target
        ? checkPattern(target, enclosingScope(ancestors))
        : { ok: false, why: 'throws the result away' };
    }
    if (parent.type === 'AssignmentExpression') {
      const left = nodeField(parent, 'left');
      return left ? checkPattern(left, enclosingScope(ancestors)) : HANDLED;
    }
    if (parent.type === 'ReturnStatement' || (parent.type === 'ArrowFunctionExpression' && parent.body === current)) {
      return { ok: true, wrapper: wrapperName(ancestors) };
    }
    if (parent.type === 'ExpressionStatement') return { ok: false, why: 'throws the result away' };
    return HANDLED;
  }
  return HANDLED;
}

/** The name of the local function that returns the result, so its callers are checked as well. */
function wrapperName(ancestors: readonly AstNode[]): string | undefined {
  const index = nearestAncestor(ancestors, isFunctionNode);
  const own = identifierName(nodeField(ancestors[index], 'id'));
  if (own) return own;
  const parent = ancestors[index - 1];
  return parent?.type === 'VariableDeclarator' ? identifierName(nodeField(parent, 'id')) ?? undefined : undefined;
}

/**
 * Rule 16: each bounded read in src/server/ must use or pass on its own coverage.
 */
export function findCappedReadViolations(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath) || isTestFile(relPath) || !relPath.startsWith('src/server/')) return [];
  const parsed: ParsedSource = parseSource(relPath, code);
  const violations: ViolationItem[] = [];
  const queue = [...BOUNDED_READS];
  const seen = new Set(queue);
  for (let helper = queue.shift(); helper; helper = queue.shift()) {
    const helperName = helper;
    walkAst(parsed.program, (node, ancestors) => {
      if (node.type !== 'CallExpression' || identifierName(nodeField(node, 'callee')) !== helperName) return;
      const verdict = followResult(node, ancestors);
      if (verdict.ok) {
        if (verdict.wrapper && !seen.has(verdict.wrapper)) {
          seen.add(verdict.wrapper);
          queue.push(verdict.wrapper);
        }
        return;
      }
      violations.push({
        rule: 'capped-read-coverage',
        file: relPath,
        line: lineNumberAt(code, node.start),
        detail: `${helperName}() may return part of a table, but this call ${verdict.why}`,
      });
    });
  }
  return violations.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}
