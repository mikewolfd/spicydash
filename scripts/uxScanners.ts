/**
 * CL-UX-1 static checks for text a reader can see.
 *
 * Rule 19 (`no-raw-error-render`, UX-22/UX-43): UI components never show raw
 * exception text. Errors go through `classifyFetchError` / `AsyncState`.
 *
 * Rule 20 (`no-banned-jargon`, UX-31): internal words such as "dossier" or
 * "archetype" never appear in text written for readers, anywhere in src/.
 *
 * A line that must keep such a word (for example a glossary entry that explains it)
 * carries a comment `reader-copy-ok: <why>` on the same line or the line above.
 */
import {
  findNodes,
  identifierName,
  lineNumberAt,
  memberPath,
  nodeField,
  nodeList,
  parseSource,
  stringValue,
  templateText,
  unwrapExpression,
  walkAst,
  type AstNode,
  type ParsedSource,
} from './astShared.ts';
import { isCodeFile, isTestFile } from './dagShared.ts';
import type { ViolationItem } from './standardsScanners.ts';

const ERROR_NAME_RE = /^(?:e|ex|err|error|exception|caught|cause)$|(?:Err|Error|Exception)$/;

const RAW_ERROR_TEXT_RE =
  /\b(?:Failed to fetch|Unexpected token|NetworkError|SyntaxError|Internal Server Error|HTTP\s*[45]\d{2})\b/i;

/** The error variable that this expression turns into text, or null. */
function errorTextSource(node: AstNode, ancestors: readonly AstNode[]): string | null {
  const isError = (n: AstNode | null) => ERROR_NAME_RE.test((memberPath(unwrapExpression(n)) ?? '').split('.').at(-1) ?? '');
  if (node.type === 'MemberExpression' && !node.computed) {
    const property = identifierName(nodeField(node, 'property'));
    const isCall = ancestors.at(-1)?.type === 'CallExpression' && ancestors.at(-1)?.callee === node;
    if (property === 'message' || property === 'stack' || (property === 'toString' && isCall)) {
      return isError(nodeField(node, 'object')) ? `.${property}` : null;
    }
  }
  if (node.type === 'CallExpression' && identifierName(nodeField(node, 'callee')) === 'String') {
    return isError(nodeList(node, 'arguments')[0] ?? null) ? 'String(error)' : null;
  }
  if (node.type === 'TemplateLiteral') {
    return nodeList(node, 'expressions').some(isError) ? '`${error}`' : null;
  }
  return null;
}

export function findRawErrorRenderViolations(relPath: string, code: string): ViolationItem[] {
  if (!relPath.startsWith('src/components/') || !isCodeFile(relPath) || isTestFile(relPath)) return [];
  const parsed = parseSource(relPath, code);
  const violations: ViolationItem[] = [];
  walkAst(parsed.program, (node, ancestors) => {
    const source = errorTextSource(node, ancestors);
    if (source) {
      violations.push({
        rule: 'no-raw-error-render',
        file: relPath,
        line: lineNumberAt(code, node.start),
        detail: `Raw exception text (${source}) in a UI component; use classifyFetchError and <AsyncState kind="failed" />`,
      });
    }
    const text = node.type === 'JSXText' ? String(node.value) : node.type === 'TemplateLiteral' ? templateText(node) : stringValue(node);
    const raw = text?.match(RAW_ERROR_TEXT_RE)?.[0];
    if (raw) {
      violations.push({
        rule: 'no-raw-error-render',
        file: relPath,
        line: lineNumberAt(code, node.start),
        detail: `Raw technical error text ("${raw}") in a UI component; use citizen-safe copy in AsyncState`,
      });
    }
    // The fixed parts of a template were read above; its strings inside `${}` still get a visit.
    return true;
  });
  return violations;
}

const BANNED_JARGON_RE =
  /\b(?:entity graphs?|archetypes?|dossiers?|roll-?ups?|verified trails?|direct joins?|DDK|linked (?:public )?records?|this page (?:also )?covers|indexed rows|rows indexed|unresolved excluded|the data catalog holds)\b|^(?:not listed|none found yet|none reported|not loaded|source query unavailable)$/i;

/** Fields and attributes whose value is shown to a reader, even when it is a single word. */
const READER_FIELD_RE =
  /^(?:label|title|subtitle|name|plainNote|scopeNote|plainSummary|whyItMatters|cardSummary|description|kicker|aria-label|ariaLabel|aria-description|alt|placeholder|emptyText|heading|ctaLabel|actionLabel|headline|detail|summary|note|caption|tooltip|hint|text|message|fallbackMessage|emptyMessage|helpText|reason|unit|question|answer)$|(?:Label|Title|Note|Message|Summary|Heading|Text|Hint|Caption|Copy)$/;

/** Calls whose text goes to a developer or a log, not to a reader. */
const DEVELOPER_CALL_RE = /^(?:console\.\w+|logDegradedRead|warnEmpty|warnNull|String\.raw|RegExp|require)$/;

/** Text that is only searched for, never shown: `msg.includes('...')`. */
const TEXT_TEST_METHODS = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'match', 'replace', 'split']);

const DEVELOPER_TEXT_ANCESTORS = new Set([
  'ImportDeclaration',
  'ImportExpression',
  'ExportAllDeclaration',
  'TSLiteralType',
  'TSTemplateLiteralType',
  'ThrowStatement',
]);

function isDeveloperText(node: AstNode, ancestors: readonly AstNode[]): boolean {
  return ancestors.some((a, i) => {
    const child = ancestors[i + 1] ?? node;
    if (DEVELOPER_TEXT_ANCESTORS.has(a.type)) return true;
    if (a.type === 'ExportNamedDeclaration') return a.source === child;
    if (a.type === 'NewExpression') return /Error$/.test(identifierName(nodeField(a, 'callee')) ?? '');
    // A comparison (`kind === 'dossier'`) shows no text; text joined with "+" is shown.
    if (a.type === 'BinaryExpression') return a.operator !== '+';
    if (a.type === 'Property') return a.key === child;
    if (a.type === 'MemberExpression') return a.property === child;
    if (a.type === 'JSXAttribute') return /^(?:className|id|key|href|htmlFor|data-.*)$/.test(attributeName(a));
    if (a.type !== 'CallExpression' || a.callee === child) return false;
    const callee = nodeField(a, 'callee');
    return (
      DEVELOPER_CALL_RE.test(memberPath(callee) ?? '') ||
      TEXT_TEST_METHODS.has(identifierName(nodeField(callee, 'property')) ?? '')
    );
  });
}

function attributeName(attribute: AstNode): string {
  const name = nodeField(attribute, 'name');
  return typeof name?.name === 'string' ? name.name : '';
}

/** The field, attribute or variable the text is stored in, looking through `a ?? b`, `c ? a : b` and `a || b`. */
function holderName(ancestors: readonly AstNode[]): string {
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const a = ancestors[i];
    if (['ConditionalExpression', 'LogicalExpression', 'BinaryExpression', 'JSXExpressionContainer', 'TSAsExpression', 'ArrayExpression'].includes(a.type)) continue;
    if (a.type === 'Property') return identifierName(nodeField(a, 'key')) ?? stringValue(nodeField(a, 'key')) ?? '';
    if (a.type === 'JSXAttribute') return attributeName(a);
    if (a.type === 'JSXElement' || a.type === 'JSXFragment') return 'text';
    if (a.type === 'VariableDeclarator') return identifierName(nodeField(a, 'id')) ?? '';
    if (a.type === 'AssignmentExpression') return (memberPath(nodeField(a, 'left')) ?? '').split('.').at(-1) ?? '';
    return '';
  }
  return '';
}

/** A web address, file name, table name or code: not a sentence. */
function isIdentifierLike(text: string): boolean {
  return !/\s/.test(text.trim());
}

/** Web addresses, paths and names of files people can download are not copy. */
function withoutAddresses(text: string): string {
  return text.replace(/https?:\/\/\S+|(?<!\w)\/\S+|[\w./-]+\.(?:json|parquet|csv|sql)\b/g, ' ');
}

/** The first banned word in a text a reader sees, or null. */
export function findBannedWord(text: string): string | null {
  return withoutAddresses(text).match(BANNED_JARGON_RE)?.[0] ?? null;
}

function hasCopyMarker(parsed: ParsedSource, node: AstNode): boolean {
  const line = lineNumberAt(parsed.code, node.start);
  return parsed.comments.some((c) => {
    if (!/reader-copy-ok:\s*\S/.test(c.value)) return false;
    const commentLine = lineNumberAt(parsed.code, c.start);
    return commentLine === line || commentLine === line - 1;
  });
}

/**
 * Rule 20: banned words in JSX text, in fields and attributes that hold reader copy,
 * and in any other sentence that is not a log line, a thrown error or a comparison.
 */
export function findBannedJargonViolations(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath) || isTestFile(relPath)) return [];
  if (!relPath.startsWith('src/') || relPath.startsWith('src/types/')) return [];
  const parsed = parseSource(relPath, code);
  const violations: ViolationItem[] = [];
  const check = (node: AstNode, text: string, where: string) => {
    const word = findBannedWord(text);
    if (!word || hasCopyMarker(parsed, node)) return;
    violations.push({
      rule: 'no-banned-jargon',
      file: relPath,
      line: lineNumberAt(code, node.start),
      detail: `Banned UX-31 jargon "${word}" in ${where}: "${text.trim().replace(/\s+/g, ' ').slice(0, 80)}"`,
    });
  };
  for (const node of findNodes(parsed.program, 'JSXText')) check(node, String(node.value), 'JSX text');
  walkAst(parsed.program, (node, ancestors) => {
    const text = node.type === 'TemplateLiteral' ? templateText(node) : stringValue(node);
    if (text === null || isDeveloperText(node, ancestors)) return;
    const isReaderField = READER_FIELD_RE.test(holderName(ancestors));
    if (isIdentifierLike(text) && !(isReaderField && /^[A-Za-z]+$/.test(text.trim()))) return;
    check(node, text, isReaderField ? 'reader-facing text' : 'a sentence');
  });
  return violations;
}
