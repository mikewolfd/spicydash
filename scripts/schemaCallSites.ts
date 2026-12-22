/**
 * Finds every place in the server that asks a Parquet table for columns, for the
 * schema gate (scripts/check-schemas.ts).
 *
 * Table and column names are followed through constants, imports, spreads, choices
 * (`a ? x : y`), lists that are looped over, and helper functions that pass their own
 * parameters on. A request that still cannot be read is returned as `unresolved`, so
 * the gate can fail on it instead of leaving it out.
 */
import {
  findNodes,
  identifierName,
  isFunctionNode,
  lineNumberAt,
  nodeField,
  nodeList,
  parseSource,
  resolveLocalValue,
  stringValue,
  unwrapExpression,
  walkAst,
  type AstNode,
  type ParsedSource,
} from './astShared.ts';

export interface ColumnSite {
  file: string;
  line: number;
  fnName: string;
  tableName: string;
  columns: string[];
  /** Source text of the manifest argument, which says which catalog the table is in. */
  manifestText: string;
}

export interface UnresolvedSite {
  file: string;
  line: number;
  fnName: string;
  detail: string;
}

export interface ColumnSiteScan {
  sites: ColumnSite[];
  unresolved: UnresolvedSite[];
}

/** Positions of the arguments of the shared read helpers. */
interface ReadSignature {
  manifest: number | null;
  table: number;
  columns: number;
  /** A single extra column name, such as the key column. */
  keyColumn?: number;
}

const READ_HELPERS: Record<string, ReadSignature> = {
  readBoundedParquetSlice: { manifest: 0, table: 1, columns: 2 },
  readFilteredReleaseTable: { manifest: 0, table: 1, columns: 2 },
  readFullTableColumns: { manifest: 0, table: 1, columns: 2 },
  readRowsByRowGroupKey: { manifest: 0, table: 1, columns: 4, keyColumn: 2 },
  readExplorerSliceRows: { manifest: 0, table: 1, columns: 2 },
  readParquetTable: { manifest: 0, table: 1, columns: 2 },
  readManifestParquet: { manifest: 0, table: 1, columns: 2 },
  scanCatalogTable: { manifest: 0, table: 1, columns: 2 },
  readCachedDossierSlice: { manifest: null, table: 0, columns: 1 },
};

type Source = ParsedSource;

/** What an expression can be: one or more lists of names, or a parameter of a function. */
type Names =
  | { kind: 'lists'; lists: string[][] }
  | { kind: 'param'; fn: AstNode; index: number; path: string[]; extra: string[] }
  | { kind: 'unknown'; why: string };

const unknown = (why: string): Names => ({ kind: 'unknown', why });

export class CallSiteScanner {
  private readonly sources: Map<string, Source>;
  private readonly sites: ColumnSite[] = [];
  private readonly unresolved: UnresolvedSite[] = [];
  private readonly parents = new Map<AstNode, readonly AstNode[]>();
  private readonly callsByName = new Map<string, Array<{ source: Source; call: AstNode }>>();
  /** Calls written as `context.read(...)`, by method name. */
  private readonly methodCalls = new Map<string, Array<{ source: Source; call: AstNode }>>();

  constructor(files: Array<{ relPath: string; content: string }>) {
    this.sources = new Map(files.map((f) => [f.relPath, parseSource(f.relPath, f.content)]));
    for (const source of this.sources.values()) {
      walkAst(source.program, (node, ancestors) => {
        const isLookup = node.type === 'Identifier' || node.type === 'MemberExpression' || node.type === 'CallExpression';
        if (isLookup || isFunctionNode(node)) this.parents.set(node, [...ancestors]);
        if (node.type !== 'CallExpression') return;
        const callee = nodeField(node, 'callee');
        const name = identifierName(callee);
        const method = callee?.type === 'MemberExpression' ? identifierName(nodeField(callee, 'property')) : null;
        if (name) this.callsByName.set(name, [...(this.callsByName.get(name) ?? []), { source, call: node }]);
        if (method) this.methodCalls.set(method, [...(this.methodCalls.get(method) ?? []), { source, call: node }]);
      });
    }
  }

  scan(): ColumnSiteScan {
    for (const [name, signature] of Object.entries(READ_HELPERS)) {
      for (const { source, call } of this.callsByName.get(name) ?? []) {
        // The body of a helper that wraps another helper is covered by the helper's own callers.
        if (this.isInsideHelper(call)) continue;
        this.visitCall(source, call, name, signature, []);
      }
    }
    // Two objects may offer the same read function; its callers are then met twice.
    const unique = new Map(this.sites.map((s) => [`${s.file}:${s.line}:${s.tableName}:${s.columns.join()}`, s]));
    return { sites: [...unique.values()], unresolved: this.unresolved };
  }

  private isInsideHelper(call: AstNode): boolean {
    return (this.parents.get(call) ?? []).some(
      (a) => a.type === 'FunctionDeclaration' && (identifierName(nodeField(a, 'id')) ?? '') in READ_HELPERS
    );
  }

  private visitCall(source: Source, call: AstNode, name: string, signature: ReadSignature, trail: string[]): void {
    const args = nodeList(call, 'arguments');
    const table = this.names(source, args[signature.table]);
    const columns = this.names(source, args[signature.columns]);
    const key = signature.keyColumn === undefined ? null : this.names(source, args[signature.keyColumn]);
    const manifestText = signature.manifest === null ? '' : this.text(source, args[signature.manifest]);
    this.combine(source, call, name, { table, columns, key, manifestText }, trail);
  }

  private text(source: Source, node: AstNode | undefined): string {
    return node ? source.code.slice(node.start, node.end) : '';
  }

  private fail(source: Source, node: AstNode, fnName: string, detail: string): void {
    this.unresolved.push({ file: source.relPath, line: lineNumberAt(source.code, node.start), fnName, detail });
  }

  /** Records a request, or moves to the callers when the names come in as parameters. */
  private combine(
    source: Source,
    at: AstNode,
    fnName: string,
    request: { table: Names; columns: Names; key: Names | null; manifestText: string },
    trail: string[]
  ): void {
    const parts = [request.table, request.columns, ...(request.key ? [request.key] : [])];
    const lost = parts.find((p) => p.kind === 'unknown');
    if (lost?.kind === 'unknown') {
      this.fail(source, at, fnName, lost.why);
      return;
    }
    const params = parts.filter((p) => p.kind === 'param');
    if (params.length > 0) {
      const fn = params[0].fn;
      if (params.some((p) => p.fn !== fn)) {
        this.fail(source, at, fnName, 'names come from the parameters of two different functions');
        return;
      }
      this.visitCallers(source, at, fnName, fn, request, trail);
      return;
    }
    if (request.table.kind !== 'lists' || request.columns.kind !== 'lists') return;
    const keys = request.key?.kind === 'lists' ? request.key.lists.flat() : [];
    const tables = request.table.lists.map((l) => l[0]);
    const columnLists = request.columns.lists;
    // Lists that come from the same loop or choice belong together, position by position.
    const paired = tables.length === columnLists.length;
    tables.forEach((tableName, i) => {
      for (const columns of paired ? [columnLists[i]] : columnLists) {
        this.sites.push({
          file: source.relPath,
          line: lineNumberAt(source.code, at.start),
          fnName,
          tableName,
          columns: [...new Set([...columns, ...keys])],
          manifestText: request.manifestText,
        });
      }
    });
  }

  private visitCallers(
    source: Source,
    at: AstNode,
    fnName: string,
    fn: AstNode,
    request: { table: Names; columns: Names; key: Names | null; manifestText: string },
    trail: string[]
  ): void {
    const wrapper = this.functionName(fn);
    const id = `${source.relPath}::${wrapper ?? fn.start}`;
    const callers = wrapper ? this.callersOf(source, fn, wrapper) : [];
    if (!wrapper || callers.length === 0 || trail.includes(id)) {
      this.fail(source, at, fnName, wrapper ? `no readable caller of ${wrapper}() was found` : 'names come from an unnamed function');
      return;
    }
    for (const { source: callerSource, call } of callers) {
      const args = nodeList(call, 'arguments');
      const fill = (names: Names): Names => (names.kind === 'param' ? this.throughArgument(callerSource, args, names) : names);
      this.combine(
        callerSource,
        call,
        wrapper,
        {
          table: fill(request.table),
          columns: fill(request.columns),
          key: request.key ? fill(request.key) : null,
          manifestText: `${request.manifestText} ${stringValue(args[0]) === null ? this.text(callerSource, args[0]) : ''}`,
        },
        [...trail, id]
      );
    }
  }

  private throughArgument(source: Source, args: AstNode[], param: Extract<Names, { kind: 'param' }>): Names {
    const defaults = nodeList(param.fn, 'params')[param.index];
    let value: AstNode | null = args[param.index] ?? (defaults?.type === 'AssignmentPattern' ? nodeField(defaults, 'right') : null);
    for (const key of param.path) value = this.property(source, value, key);
    const names = this.names(source, value ?? undefined);
    if (names.kind === 'lists') return { kind: 'lists', lists: names.lists.map((l) => [...l, ...param.extra]) };
    return names.kind === 'param' ? { ...names, extra: [...names.extra, ...param.extra] } : names;
  }

  private functionName(fn: AstNode): string | null {
    const own = identifierName(nodeField(fn, 'id'));
    if (own) return own;
    const parent = this.parents.get(fn)?.at(-1);
    if (parent?.type === 'VariableDeclarator') return identifierName(nodeField(parent, 'id'));
    return parent?.type === 'Property' ? identifierName(nodeField(parent, 'key')) : null;
  }

  private callersOf(source: Source, fn: AstNode, name: string): Array<{ source: Source; call: AstNode }> {
    if (this.parents.get(fn)?.at(-1)?.type === 'Property') {
      // An object hands this function to other code, which calls it as `x.read(...)`, or as
      // `read(...)` after taking it out of a parameter.
      const taken = (this.callsByName.get(name) ?? []).filter((c) => {
        const callee = nodeField(c.call, 'callee');
        return callee && this.boundParameter(callee, name) !== null;
      });
      return [...(this.methodCalls.get(name) ?? []), ...taken];
    }
    return (this.callsByName.get(name) ?? []).filter(
      (c) => c.source === source || this.importedFrom(c.source, name) === source
    );
  }

  private importedFrom(source: Source, localName: string): Source | null {
    for (const statement of nodeList(source.program, 'body')) {
      if (statement.type !== 'ImportDeclaration') continue;
      if (!nodeList(statement, 'specifiers').some((s) => identifierName(nodeField(s, 'local')) === localName)) continue;
      const spec = stringValue(nodeField(statement, 'source')) ?? '';
      const target = new URL(spec, `file:///${source.relPath}`).pathname.slice(1);
      return this.sources.get(target) ?? null;
    }
    return null;
  }

  /** The value of an object's field, through constants. */
  private property(source: Source, object: AstNode | null, key: string): AstNode | null {
    const target = this.constant(source, object);
    if (target?.node.type !== 'ObjectExpression') return null;
    const field = nodeList(target.node, 'properties').find(
      (p) => (identifierName(nodeField(p, 'key')) ?? stringValue(nodeField(p, 'key'))) === key
    );
    return nodeField(field, 'value');
  }

  /** Follows a name to the constant it was declared with, in this file or an imported one. */
  private constant(source: Source, node: AstNode | null): { source: Source; node: AstNode } | null {
    const target = unwrapExpression(node);
    const name = identifierName(target);
    if (!target || !name) return target ? { source, node: target } : null;
    const local = resolveLocalValue(source, name, target);
    if (local) return this.constant(source, local);
    const origin = this.importedFrom(source, name);
    if (!origin) return null;
    const exported = resolveLocalValue(origin, name, origin.program);
    return exported ? this.constant(origin, exported) : null;
  }

  private names(source: Source, node: AstNode | undefined): Names {
    const target = unwrapExpression(node);
    if (!target) return unknown('an argument is missing');
    const literal = stringValue(target);
    if (literal !== null) return { kind: 'lists', lists: [[literal]] };
    if (target.type === 'ArrayExpression') return this.arrayNames(source, target);
    if (target.type === 'ConditionalExpression') {
      const branches = [nodeField(target, 'consequent'), nodeField(target, 'alternate')].map((n) => this.names(source, n ?? undefined));
      const lists = branches.flatMap((b) => (b.kind === 'lists' ? b.lists : []));
      return branches.every((b) => b.kind === 'lists') ? { kind: 'lists', lists } : branches.find((b) => b.kind !== 'lists') ?? unknown('choice');
    }
    if (target.type === 'MemberExpression') return this.memberNames(source, target);
    if (target.type === 'Identifier') return this.identifierNames(source, target);
    return unknown(`"${this.text(source, target).replace(/\s+/g, ' ').slice(0, 60)}" cannot be read`);
  }

  private arrayNames(source: Source, node: AstNode): Names {
    let lists: string[][] = [[]];
    for (const element of nodeList(node, 'elements')) {
      const part = this.names(source, element.type === 'SpreadElement' ? nodeField(element, 'argument') ?? undefined : element);
      if (part.kind !== 'lists') return part.kind === 'param' ? unknown('a list mixes fixed names and parameters') : part;
      lists = lists.flatMap((left) => part.lists.map((right) => [...left, ...right]));
    }
    return { kind: 'lists', lists };
  }

  private identifierNames(source: Source, node: AstNode): Names {
    const bound = this.boundParameter(node, identifierName(node) ?? '');
    if (bound) return this.parameterNames(source, bound.fn, bound.index, bound.path);
    const value = this.constant(source, node);
    if (value) return this.names(value.source, value.node);
    return unknown(`"${identifierName(node)}" is not a constant this check can follow`);
  }

  private memberNames(source: Source, node: AstNode): Names {
    const key = identifierName(nodeField(node, 'property'));
    const object = unwrapExpression(nodeField(node, 'object'));
    const objectName = identifierName(object);
    if (!key || !object || node.computed) return unknown(`"${this.text(source, node)}" cannot be read`);
    const bound = objectName ? this.boundParameter(object, objectName) : null;
    if (bound) return this.parameterNames(source, bound.fn, bound.index, [...bound.path, key]);
    const value = this.constant(source, object);
    const field = value ? this.property(value.source, value.node, key) : null;
    return value && field ? this.names(value.source, field) : unknown(`"${this.text(source, node)}" cannot be read`);
  }

  /** The nearest function parameter with this name, looking inside `({ a: { b } })` patterns. */
  private boundParameter(at: AstNode, name: string): { fn: AstNode; index: number; path: string[] } | null {
    const ancestors = this.parents.get(at) ?? [];
    for (let i = ancestors.length - 1; i >= 0; i--) {
      const scope = ancestors[i];
      if (scope.type === 'BlockStatement' && this.declaresName(scope, name)) return null;
      if (!isFunctionNode(scope)) continue;
      const params = nodeList(scope, 'params');
      for (let index = 0; index < params.length; index++) {
        const path = patternPath(params[index], name);
        if (path) return { fn: scope, index, path };
      }
    }
    return null;
  }

  private declaresName(block: AstNode, name: string): boolean {
    return nodeList(block, 'body').some(
      (s) => s.type === 'VariableDeclaration' && nodeList(s, 'declarations').some((d) => identifierName(nodeField(d, 'id')) === name)
    );
  }

  /** A parameter of `LIST.map((item) => ...)` takes each value of LIST; any other one stays a parameter. */
  private parameterNames(source: Source, fn: AstNode, index: number, path: string[]): Names {
    const call = this.parents.get(fn)?.at(-1);
    const callee = call?.type === 'CallExpression' ? nodeField(call, 'callee') : null;
    const method = identifierName(nodeField(callee, 'property'));
    if (index !== 0 || !method || !['map', 'forEach', 'flatMap'].includes(method)) {
      return { kind: 'param', fn, index, path, extra: [] };
    }
    const items = this.listItems(source, nodeField(callee, 'object'));
    if (!items) return unknown('names come from a list that is built while the server runs');
    const lists: string[][] = [];
    for (const item of items) {
      const origin = this.constant(item.source, item.node) ?? item;
      let value: AstNode | null = origin.node;
      for (const key of path) value = this.element(origin.source, value, key);
      const names = this.names(origin.source, value ?? undefined);
      if (names.kind !== 'lists') return names;
      lists.push(...names.lists);
    }
    return { kind: 'lists', lists };
  }

  /** The items of a constant list, or of a constant registry that a list of ids is looked up in. */
  private listItems(source: Source, node: AstNode | null): Array<{ source: Source; node: AstNode }> | null {
    const list = this.constant(source, node);
    if (!list) return null;
    const wrap = (items: AstNode[]) => items.map((item) => ({ source: list.source, node: item }));
    if (list.node.type === 'ArrayExpression') return wrap(nodeList(list.node, 'elements'));
    if (list.node.type !== 'CallExpression') return null;
    const callback = nodeList(list.node, 'arguments')[0];
    const lookup = isFunctionNode(callback) ? unwrapExpression(nodeField(callback, 'body')) : null;
    if (lookup?.type !== 'MemberExpression' || !lookup.computed) return null;
    const registry = this.constant(list.source, nodeField(lookup, 'object'));
    if (registry?.node.type !== 'ObjectExpression') return null;
    return nodeList(registry.node, 'properties').flatMap((p) => {
      const value = nodeField(p, 'value');
      return value ? [{ source: registry.source, node: value }] : [];
    });
  }

  private element(source: Source, value: AstNode | null, key: string): AstNode | null {
    const target = this.constant(source, value);
    if (target?.node.type === 'ArrayExpression') return nodeList(target.node, 'elements')[Number(key)] ?? null;
    return this.property(source, value, key);
  }
}

/** Where `name` sits inside a parameter pattern: [] for a plain parameter, null when absent. */
function patternPath(pattern: AstNode, name: string): string[] | null {
  const target = pattern.type === 'AssignmentPattern' ? nodeField(pattern, 'left') : pattern;
  if (!target) return null;
  if (identifierName(target) === name) return [];
  const parts =
    target.type === 'ObjectPattern'
      ? nodeList(target, 'properties').map((p) => [identifierName(nodeField(p, 'key')) ?? '', nodeField(p, 'value')] as const)
      : target.type === 'ArrayPattern'
        ? nodeList(target, 'elements').map((e, i) => [String(i), e] as const)
        : [];
  for (const [key, value] of parts) {
    const inner = value ? patternPath(value, name) : null;
    if (inner) return [key, ...inner];
  }
  return null;
}

export function scanColumnSites(files: Array<{ relPath: string; content: string }>): ColumnSiteScan {
  return new CallSiteScanner(files).scan();
}

/** Total number of read-helper calls in the files, to show that none was left out. */
export function countReadCalls(files: Array<{ relPath: string; content: string }>): number {
  return files.reduce(
    (sum, f) =>
      sum +
      findNodes(parseSource(f.relPath, f.content).program, 'CallExpression').filter(
        (c) => (identifierName(nodeField(c, 'callee')) ?? '') in READ_HELPERS
      ).length,
    0
  );
}
