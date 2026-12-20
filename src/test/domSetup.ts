import { Window } from 'happy-dom';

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

let sharedWindow: Window | null = null;

function setGlobalProperty(key: string, value: unknown): void {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
}

export function installTestDom(url = 'http://localhost:3000/'): Window {
  if (!sharedWindow) {
    const win = new Window({ url });
    sharedWindow = win;

    const globals: Record<DomGlobalKey, unknown> = {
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

    for (const [key, value] of Object.entries(globals)) {
      setGlobalProperty(key, value);
    }

    Object.defineProperty(win, 'scrollTo', {
      value: () => undefined,
      configurable: true,
      writable: true,
    });

    if (!win.HTMLElement.prototype.scrollIntoView) {
      win.HTMLElement.prototype.scrollIntoView = () => undefined;
    }
  } else {
    sharedWindow.document.body.innerHTML = '';
    sharedWindow.document.head.innerHTML = '';
    sharedWindow.happyDOM.setURL(url);
  }

  return sharedWindow;
}

export function uninstallTestDom(): void {
  if (sharedWindow) {
    sharedWindow.document.body.innerHTML = '';
    sharedWindow.document.head.innerHTML = '';
  }
}

export function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
