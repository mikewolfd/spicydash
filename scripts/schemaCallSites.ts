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
  readCatalogRows: { manifest: 0, table: 1, columns: 2 },
  scanReleaseTable: { manifest: 0, table: 1, columns: 2 },
  readCachedDossierSlice: { manifest: null, table: 0, columns: 1 },
  readTableRows: { manifest: 0, table: 1, columns: 2 },
  readParquetFromUrl: { manifest: null, table: 2, columns: 1 },
};

/**
 * Functions that may decode a table file themselves. Any other direct call would read columns
 * that this scan never sees. `tallyDistinctRecords` reads the ID and date columns that each source
 * guide names (src/data/sources); check:coverage fails when one of those cannot be read. The three in
 * src/utils/entities read files of another publication, not of the catalog, and only the columns
 * that each file has.
 */
const DIRECT_READERS = new Set([...Object.keys(READ_HELPERS), 'readPartRange', 'getCatalogTablePreview', 'tallyDistinctRecords', 'decodeParquetBuffer', 'readBoundedParquetRows', 'openRangeParquet']);

type Source = ParsedSource;

/** A place in the code, with the file it is in. */
interface Located {
  source: Source;
  node: AstNode;
}

/** A name or list of names that comes in through a function's parameter. */
interface ParamRef {
  fn: AstNode;
  index: number;
  path: string[];
}

/** What an expression can be: one or more lists of names, some still to be filled in by the callers. */
type Names = { kind: 'lists'; lists: Array<Array<string | ParamRef>> } | { kind: 'unknown'; why: string };

interface Request {
  table: Names;
  columns: Names;
  key: Names | null;
  manifestText: string;
}

function paramsOf(names: Names | null): ParamRef[] {
  return names?.kind === 'lists' ? names.lists.flat().filter((n): n is ParamRef => typeof n !== 'string') : [];
}

/** Every way to put one list of each choice together. */
function joinChoices(choices: Array<Array<Array<string | ParamRef>>>): Array<Array<string | ParamRef>> {
  return choices.reduce((left, right) => left.flatMap((l) => right.map((r) => [...l, ...r])), [[]] as Array<Array<string | ParamRef>>);
}

const unknown = (why: string): Names => ({ kind: 'unknown', why });

export class CallSiteScanner {
  private readonly sources: Map<string, Source>;
  private readonly sites: ColumnSite[] = [];
  private readonly unresolved: UnresolvedSite[] = [];
  private readonly parents = new Map<AstNode, readonly AstNode[]>();
  private readonly callsByName = new Map<string, Array<{ source: Source; call: AstNode }>>();
  /** Calls written as `context.read(...)`, by method name. */
  private readonly methodCalls = new Map<string, Array<{ source: Source; call: AstNode }>>();

  /** Functions given as the default of a parameter, by their own name. */
  private readonly defaultUses = new Map<string, Array<{ source: Source; fn: AstNode; localName: string }>>();

  constructor(files: Array<{ relPath: string; content: string }>) {
    this.sources = new Map(files.map((f) => [f.relPath, parseSource(f.relPath, f.content)]));
    for (const source of this.sources.values()) {
      walkAst(source.program, (node, ancestors) => {
        const isLookup = node.type === 'Identifier' || node.type === 'MemberExpression' || node.type === 'CallExpression';
        if (isLookup || isFunctionNode(node)) this.parents.set(node, [...ancestors]);
        if (isFunctionNode(node)) this.recordDefaults(source, node);
        if (node.type !== 'CallExpression') return;
        const callee = nodeField(node, 'callee');
        const name = identifierName(callee);
        const method = callee?.type === 'MemberExpression' ? identifierName(nodeField(callee, 'property')) : null;
        if (name) this.callsByName.set(name, [...(this.callsByName.get(name) ?? []), { source, call: node }]);
        if (method) this.methodCalls.set(method, [...(this.methodCalls.get(method) ?? []), { source, call: node }]);
      });
    }
  }

  private recordDefaults(source: Source, fn: AstNode): void {
    for (const param of nodeList(fn, 'params')) {
      const localName = identifierName(nodeField(param, 'left'));
      const name = param.type === 'AssignmentPattern' ? identifierName(nodeField(param, 'right')) : null;
      if (name && localName) this.defaultUses.set(name, [...(this.defaultUses.get(name) ?? []), { source, fn, localName }]);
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
    for (const { source, call } of this.callsByName.get('parquetReadObjects') ?? []) {
      const fnNames = (this.parents.get(call) ?? []).map((a) => identifierName(nodeField(a, 'id')) ?? '');
      if (!fnNames.some((name) => DIRECT_READERS.has(name))) {
        this.fail(source, call, 'parquetReadObjects', 'decodes a table outside the known read helpers; add the helper to READ_HELPERS');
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
  private combine(source: Source, at: AstNode, fnName: string, request: Request, trail: string[]): void {
    const parts = [request.table, request.columns, ...(request.key ? [request.key] : [])];
    const lost = parts.find((p) => p.kind === 'unknown');
    if (lost?.kind === 'unknown') {
      this.fail(source, at, fnName, lost.why);
      return;
    }
    const params = parts.flatMap(paramsOf);
    if (params.length > 0) {
      const { fn } = params[0];
      if (params.some((p) => p.fn !== fn)) this.fail(source, at, fnName, 'names come from the parameters of two different functions');
      else this.visitCallers(source, at, fnName, fn, request, trail);
      return;
    }
    const fixed = (names: Names | null): string[][] =>
      names?.kind === 'lists' ? names.lists.map((l) => l.filter((n) => typeof n === 'string')) : [];
    const keys = fixed(request.key).flat();
    const tables = fixed(request.table).map((l) => l[0]);
    const columnLists = fixed(request.columns);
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

  private visitCallers(source: Source, at: AstNode, fnName: string, fn: AstNode, request: Request, trail: string[]): void {
    const wrapper = this.functionName(fn);
    const id = `${source.relPath}::${wrapper ?? fn.start}`;
    // The type checker refuses a call with too few arguments, so a shorter one is of another function.
    const needed = Math.max(...[request.table, request.columns, request.key].flatMap(paramsOf).map((p) => this.requiredArguments(p)));
    const callers = wrapper ? this.callersOf(source, fn, wrapper).filter((c) => nodeList(c.call, 'arguments').length >= needed) : [];
    if (!wrapper || callers.length === 0 || trail.includes(id)) {
      this.fail(source, at, fnName, wrapper ? `no readable caller of ${wrapper}() was found` : 'names come from an unnamed function');
      return;
    }
    for (const { source: callerSource, call } of callers) {
      const args = nodeList(call, 'arguments');
      const fill = (names: Names): Names => this.fillFromCall(callerSource, args, names);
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

  private requiredArguments(param: ParamRef): number {
    return nodeList(param.fn, 'params')[param.index]?.type === 'AssignmentPattern' ? 0 : param.index + 1;
  }

  /** Puts the arguments of one call in the place of the parameters. */
  private fillFromCall(source: Source, args: AstNode[], names: Names): Names {
    if (names.kind === 'unknown') return names;
    const lists: Array<Array<string | ParamRef>> = [];
    for (const list of names.lists) {
      const choices: Array<Array<Array<string | ParamRef>>> = [];
      for (const item of list) {
        const filled: Names = typeof item === 'string' ? { kind: 'lists', lists: [[item]] } : this.throughArgument(source, args, item);
        if (filled.kind === 'unknown') return filled;
        choices.push(filled.lists);
      }
      lists.push(...joinChoices(choices));
    }
    return { kind: 'lists', lists };
  }

  private throughArgument(source: Source, args: AstNode[], param: ParamRef): Names {
    const declared = nodeList(param.fn, 'params')[param.index];
    const value = args[param.index] ?? (declared?.type === 'AssignmentPattern' ? nodeField(declared, 'right') : null);
    if (!value) return unknown('an argument is missing');
    const entries = this.registryItems(source, value);
    return entries ? this.namesAlong(entries, param.path) : this.namesUnder(source, value, param.path);
  }

  /**
   * The names found by following `path` into each item. An item without that field asks
   * for nothing (an optional part of a registry entry); when none has it, nothing is known.
   */
  private namesAlong(items: Located[], path: string[]): Names {
    const lists: Array<Array<string | ParamRef>> = [];
    for (const item of items) {
      let value: Located | null = item;
      for (const key of path) value = value && this.element(value, key);
      if (!value && items.length > 1) continue;
      const names = value ? this.names(value.source, value.node) : unknown(`"${path.join('.')}" cannot be read`);
      if (names.kind === 'unknown') return names;
      lists.push(...names.lists);
    }
    return lists.length > 0 ? { kind: 'lists', lists } : unknown(`no entry has "${path.join('.')}"`);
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
    const direct = (this.callsByName.get(name) ?? []).filter(
      (c) => c.source === source || this.importedFrom(c.source, name) === source
    );
    return [...direct, ...this.callsThroughDefault(source, name)];
  }

  /** `function find(id: string, read = readRows) { read(...) }`: the calls of `read` are calls of `readRows`. */
  private callsThroughDefault(source: Source, name: string): Array<{ source: Source; call: AstNode }> {
    return (this.defaultUses.get(name) ?? [])
      .filter((use) => use.source === source || this.importedFrom(use.source, name) === source)
      .flatMap((use) => (this.callsByName.get(use.localName) ?? []).filter((c) => c.source === use.source && c.call.start >= use.fn.start && c.call.end <= use.fn.end));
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
  private property(at: Located, key: string): Located | null {
    const target = this.constant(at.source, at.node);
    if (target?.node.type !== 'ObjectExpression') return null;
    const field = nodeList(target.node, 'properties').find(
      (p) => (identifierName(nodeField(p, 'key')) ?? stringValue(nodeField(p, 'key'))) === key
    );
    const value = nodeField(field, 'value');
    return value ? { source: target.source, node: value } : null;
  }

  /** Follows a name to the constant it was declared with, in this file or an imported one. */
  private constant(source: Source, node: AstNode | null): Located | null {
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
    const choices: Array<Array<Array<string | ParamRef>>> = [];
    for (const element of nodeList(node, 'elements')) {
      const part = this.names(source, element.type === 'SpreadElement' ? nodeField(element, 'argument') ?? undefined : element);
      if (part.kind === 'unknown') return part;
      choices.push(part.lists);
    }
    return { kind: 'lists', lists: joinChoices(choices) };
  }

  private identifierNames(source: Source, node: AstNode): Names {
    const bound = this.boundParameter(node, identifierName(node) ?? '');
    if (bound) return this.parameterNames(source, bound.fn, bound.index, bound.path);
    const items = this.loopItems(source, node);
    if (items) return this.namesAlong(items, []);
    const value = this.constant(source, node);
    if (value) return this.names(value.source, value.node);
    return unknown(`"${identifierName(node)}" is not a constant this check can follow`);
  }

  /** `a.b.c`, where `a` is a parameter or a constant object. */
  private memberNames(source: Source, node: AstNode): Names {
    const path: string[] = [];
    let object: AstNode | null = node;
    while (object?.type === 'MemberExpression') {
      const key = identifierName(nodeField(object, 'property'));
      if (!key || object.computed) return unknown(`"${this.text(source, node)}" cannot be read`);
      path.unshift(key);
      object = unwrapExpression(nodeField(object, 'object'));
    }
    return object ? this.namesUnder(source, object, path) : unknown(`"${this.text(source, node)}" cannot be read`);
  }

  /** The names at `path` inside a loop variable, a parameter or a constant object. */
  private namesUnder(source: Source, object: AstNode, path: string[]): Names {
    const items = this.loopItems(source, object);
    if (items) return this.namesAlong(items, path);
    const bound = this.boundParameter(object, identifierName(object) ?? '');
    return bound
      ? this.parameterNames(source, bound.fn, bound.index, [...bound.path, ...path])
      : this.namesAlong([{ source, node: object }], path);
  }

  /** The values of `item` in `for (const item of LIST)`, when LIST is a constant list. */
  private loopItems(source: Source, node: AstNode): Located[] | null {
    const name = identifierName(node);
    const loop = [...(this.parents.get(node) ?? [])].reverse().find((ancestor) => {
      const declared = ancestor.type === 'ForOfStatement' ? nodeField(ancestor, 'left') : null;
      return declared !== null && nodeList(declared, 'declarations').some((d) => identifierName(nodeField(d, 'id')) === name);
    });
    return loop ? this.listItems(source, nodeField(loop, 'right')) : null;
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
      return { kind: 'lists', lists: [[{ fn, index, path }]] };
    }
    const items = this.listItems(source, nodeField(callee, 'object'));
    return items ? this.namesAlong(items, path) : unknown('names come from a list that is built while the server runs');
  }

  /** The items of a constant list, or of a constant registry that a list of ids is looked up in. */
  private listItems(source: Source, node: AstNode | null): Located[] | null {
    const list = this.constant(source, node);
    if (list?.node.type === 'ArrayExpression') {
      return nodeList(list.node, 'elements').flatMap((item) =>
        item.type === 'SpreadElement' ? (this.listItems(list.source, nodeField(item, 'argument')) ?? []) : [{ source: list.source, node: item }]
      );
    }
    if (list?.node.type !== 'CallExpression') return null;
    const callback = nodeList(list.node, 'arguments')[0];
    return isFunctionNode(callback) ? this.registryItems(list.source, nodeField(callback, 'body')) : null;
  }

  /** Every entry of a constant registry that is looked up with a computed key: `REGISTRY[id]`. */
  private registryItems(source: Source, node: AstNode | null): Located[] | null {
    const lookup = unwrapExpression(node);
    if (lookup?.type !== 'MemberExpression' || !lookup.computed) return null;
    const registry = this.constant(source, nodeField(lookup, 'object'));
    if (registry?.node.type !== 'ObjectExpression') return null;
    return nodeList(registry.node, 'properties').flatMap((p) => {
      const value = nodeField(p, 'value');
      return value ? [{ source: registry.source, node: value }] : [];
    });
  }

  private element(at: Located, key: string): Located | null {
    const target = this.constant(at.source, at.node);
    if (target?.node.type !== 'ArrayExpression') return this.property(at, key);
    const item = nodeList(target.node, 'elements')[Number(key)];
    return item ? { source: target.source, node: item } : null;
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
