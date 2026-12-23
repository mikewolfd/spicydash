import { Window } from 'happy-dom';
import { setSiteFileRetries } from '../utils/siteData.ts';
import { answerPartsThroughFetch } from './servedParts.ts';

// Tests that answer with an error want to see the page's message at once
setSiteFileRetries([]);

type DomGlobalKey =
  | 'window'
  | 'document'
  | 'navigator'
  | 'HTMLElement'
  | 'SVGElement'
  | 'Element'
  | 'Node'
  | 'Text'
  | 'Event'
  | 'CustomEvent'
  | 'MouseEvent'
  | 'KeyboardEvent'
  | 'FocusEvent'
  | 'InputEvent'
  | 'MutationObserver'
  | 'NodeFilter'
  | 'DocumentFragment'
  | 'HTMLInputElement'
  | 'HTMLButtonElement'
  | 'HTMLAnchorElement'
  | 'getComputedStyle'
  | 'requestAnimationFrame'
  | 'cancelAnimationFrame';

type OwnProperties = Map<PropertyKey, PropertyDescriptor>;

let sharedWindow: Window | null = null;
let sharedGlobals: Record<DomGlobalKey, unknown> | null = null;
let restoreOverrides: (() => void) | null = null;

function setGlobalProperty(key: string, value: unknown): void {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
}

function buildGlobals(win: Window): Record<DomGlobalKey, unknown> {
  return {
    window: win,
    document: win.document,
    navigator: win.navigator,
    HTMLElement: win.HTMLElement,
    SVGElement: win.SVGElement,
    Element: win.Element,
    Node: win.Node,
    Text: win.Text,
    Event: win.Event,
    CustomEvent: win.CustomEvent,
    MouseEvent: win.MouseEvent,
    KeyboardEvent: win.KeyboardEvent,
    FocusEvent: win.FocusEvent,
    InputEvent: win.InputEvent,
    MutationObserver: win.MutationObserver,
    NodeFilter: win.NodeFilter,
    DocumentFragment: win.DocumentFragment,
    HTMLInputElement: win.HTMLInputElement,
    HTMLButtonElement: win.HTMLButtonElement,
    HTMLAnchorElement: win.HTMLAnchorElement,
    getComputedStyle: win.getComputedStyle.bind(win),
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 0),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  };
}

function readOwnProperties(target: object): OwnProperties {
  return new Map(
    Reflect.ownKeys(target).flatMap((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      return descriptor?.configurable ? [[key, descriptor] as const] : [];
    })
  );
}

function sameDescriptor(a: PropertyDescriptor, b: PropertyDescriptor): boolean {
  return a.value === b.value && a.get === b.get && a.set === b.set;
}

/** Remembers the objects that tests like to override, and returns a function that undoes the overrides. */
function trackOverrides(win: Window): () => void {
  const targets: object[] = [win, win.navigator, win.document, win.document.documentElement];
  const before = targets.map((target) => [target, readOwnProperties(target)] as const);
  return () => {
    for (const [target, saved] of before) {
      for (const key of Reflect.ownKeys(target)) {
        const now = Object.getOwnPropertyDescriptor(target, key);
        if (!now?.configurable) continue;
        const original = saved.get(key);
        if (!original) {
          // happy-dom keeps its own state under symbols; only string keys are test overrides
          if (typeof key === 'string') Reflect.deleteProperty(target, key);
        } else if (typeof key === 'string' && !sameDescriptor(now, original)) {
          Object.defineProperty(target, key, original);
        }
      }
    }
  };
}

/**
 * Puts one shared browser window on the global scope. The window is shared by
 * every test in a file because React and Testing Library bind to the first one
 * they see.
 */
export function installTestDom(url = 'http://localhost:3000/'): Window {
  answerPartsThroughFetch();
  if (!sharedWindow || !sharedGlobals) {
    const win = new Window({ url });
    sharedWindow = win;
    sharedGlobals = buildGlobals(win);

    Object.defineProperty(win, 'scrollTo', {
      value: () => undefined,
      configurable: true,
      writable: true,
    });

    if (!win.HTMLElement.prototype.scrollIntoView) {
      win.HTMLElement.prototype.scrollIntoView = () => undefined;
    }
  } else {
    uninstallTestDom();
    sharedWindow.happyDOM.setURL(url);
  }

  for (const [key, value] of Object.entries(sharedGlobals)) {
    setGlobalProperty(key, value);
  }
  // A fresh visit has no saved history state from the previous test
  sharedWindow.history.replaceState(null, '', url);
  restoreOverrides = trackOverrides(sharedWindow);
  return sharedWindow;
}

/**
 * Empties the page and undoes everything a test changed on window, navigator,
 * document or the global scope (a fake clipboard, a fixed scroll height). The
 * globals themselves stay, because React may still have work queued.
 */
export function uninstallTestDom(): void {
  if (!sharedWindow) return;
  restoreOverrides?.();
  restoreOverrides = null;
  if (sharedGlobals) {
    for (const [key, value] of Object.entries(sharedGlobals)) setGlobalProperty(key, value);
  }
  sharedWindow.document.body.innerHTML = '';
  sharedWindow.document.head.innerHTML = '';
  sharedWindow.document.title = '';
}

export function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
