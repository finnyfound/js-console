/**
 * Minimal type declarations for the packages the starter templates import, so
 * the editor can complete them. Everything else from npm is untyped.
 */
// prettier-ignore
export const FRAMEWORK_TYPES = [
  {
    path: 'file:///node_modules/@types/react/index.d.ts',
    content: `
declare module 'react' {
  export type Key = string | number;
  export type ReactNode = any;
  export interface FC<P = {}> { (props: P & { children?: ReactNode }): any; }
  export type SetStateAction<S> = S | ((prev: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useEffect(effect: () => void | (() => void), deps?: any[]): void;
  export function useMemo<T>(factory: () => T, deps: any[]): T;
  export function useCallback<T extends (...a: any[]) => any>(cb: T, deps: any[]): T;
  export function useRef<T = any>(initial?: T): { current: T };
  export function useReducer<S, A>(r: (s: S, a: A) => S, init: S): [S, Dispatch<A>];
  export function useContext<T>(ctx: any): T;
  export function createContext<T>(defaultValue: T): any;
  export function memo<T>(component: T): T;
  export function forwardRef<T, P>(render: (p: P, ref: any) => any): any;
  export const Fragment: any;
  export const StrictMode: any;
  export function createElement(type: any, props?: any, ...children: any[]): any;
  const React: { useState: typeof useState; useEffect: typeof useEffect; createElement: typeof createElement; Fragment: typeof Fragment; };
  export default React;
}
declare module 'react-dom' {
  export function render(node: any, container: any): void;
  const ReactDOM: any;
  export default ReactDOM;
}
declare module 'react-dom/client' {
  export function createRoot(container: Element | null): { render(node: any): void; unmount(): void };
  const ReactDOMClient: any;
  export default ReactDOMClient;
}
declare namespace JSX {
  interface IntrinsicElements { [elem: string]: any; }
  interface Element {}
}
`,
  },
  {
    path: 'file:///node_modules/preact/index.d.ts',
    content: `
declare module 'preact' {
  export function h(type: any, props?: any, ...children: any[]): any;
  export function render(vnode: any, parent: Element): void;
  export const Fragment: any;
  export class Component<P = {}, S = {}> {
    props: P; state: S;
    setState(s: Partial<S> | ((s: S) => Partial<S>)): void;
    render(): any;
  }
}
declare module 'preact/hooks' {
  export function useState<S>(initial: S | (() => S)): [S, (v: S | ((p: S) => S)) => void];
  export function useEffect(effect: () => void | (() => void), deps?: any[]): void;
  export function useMemo<T>(factory: () => T, deps: any[]): T;
  export function useCallback<T extends (...a: any[]) => any>(cb: T, deps: any[]): T;
  export function useRef<T = any>(initial?: T): { current: T };
  export function useReducer<S, A>(r: (s: S, a: A) => S, init: S): [S, (a: A) => void];
  export function useContext<T>(ctx: any): T;
}
`,
  },
  {
    path: 'file:///node_modules/vue/index.d.ts',
    content: `
declare module 'vue' {
  export interface Ref<T = any> { value: T; }
  export function ref<T>(value: T): Ref<T>;
  export function reactive<T extends object>(target: T): T;
  export function computed<T>(getter: () => T): Ref<T>;
  export function watch(source: any, cb: (n: any, o: any) => void, options?: any): () => void;
  export function watchEffect(effect: () => void): () => void;
  export function onMounted(cb: () => void): void;
  export function onUnmounted(cb: () => void): void;
  export function onUpdated(cb: () => void): void;
  export function nextTick(cb?: () => void): Promise<void>;
  export function defineComponent(options: any): any;
  export function defineProps<T = any>(): T;
  export function defineEmits<T = any>(): T;
  export function createApp(rootComponent: any, rootProps?: any): {
    mount(selector: string | Element): any;
    unmount(): void;
    use(plugin: any, ...options: any[]): any;
    component(name: string, def?: any): any;
    provide(key: any, value: any): any;
  };
  export function h(type: any, props?: any, children?: any): any;
  export const Fragment: any;
  export const Teleport: any;
  export const Suspense: any;
}
`,
  },
  {
    path: 'file:///node_modules/lit/index.d.ts',
    content: `
declare module 'lit' {
  export function html(strings: TemplateStringsArray, ...values: any[]): any;
  export function css(strings: TemplateStringsArray, ...values: any[]): any;
  export function svg(strings: TemplateStringsArray, ...values: any[]): any;
  export class LitElement extends HTMLElement {
    static properties: Record<string, any>;
    static styles: any;
    requestUpdate(): void;
    update(changed: Map<string, any>): void;
    render(): any;
    connectedCallback(): void;
    disconnectedCallback(): void;
    updated(changed: Map<string, any>): void;
    firstUpdated(changed: Map<string, any>): void;
  }
  export const nothing: unique symbol;
}
declare module 'lit/decorators.js' {
  export function customElement(name: string): (cls: any) => any;
  export function property(opts?: any): (proto: any, name: string) => void;
  export function state(): (proto: any, name: string) => void;
  export function query(selector: string): (proto: any, name: string) => void;
}
`,
  },
  {
    path: 'file:///node_modules/solid-js/index.d.ts',
    content: `
declare module 'solid-js' {
  export type Accessor<T> = () => T;
  export type Setter<T> = (v: T | ((p: T) => T)) => T;
  export function createSignal<T>(value: T): [Accessor<T>, Setter<T>];
  export function createSignal<T>(): [Accessor<T | undefined>, Setter<T | undefined>];
  export function createEffect(fn: () => void): void;
  export function createMemo<T>(fn: () => T): Accessor<T>;
  export function createResource<T>(fetcher: () => Promise<T>): [Accessor<T | undefined>, { refetch(): void }];
  export function onMount(cb: () => void): void;
  export function onCleanup(cb: () => void): void;
  export function batch<T>(fn: () => T): T;
  export function untrack<T>(fn: () => T): T;
  export const Show: any;
  export const For: any;
  export const Switch: any;
  export const Match: any;
  export const Suspense: any;
  export const ErrorBoundary: any;
}
declare module 'solid-js/web' {
  export function render(component: () => any, element: Element): () => void;
  export function hydrate(component: () => any, element: Element): () => void;
  export function template(html: string): () => any;
}
declare module 'solid-js/store' {
  export function createStore<T extends object>(state: T): [T, (...args: any[]) => void];
  export function produce<T>(fn: (s: T) => void): (s: T) => T;
}
`,
  },
  {
    path: 'file:///node_modules/svelte/index.d.ts',
    content: `
declare module 'svelte' {
  export function onMount(cb: () => void | (() => void)): void;
  export function onDestroy(cb: () => void): void;
  export function beforeUpdate(cb: () => void): void;
  export function afterUpdate(cb: () => void): void;
  export function tick(): Promise<void>;
  export function createEventDispatcher<T = any>(): (event: string, detail?: T) => void;
  export function getContext<T>(key: any): T;
  export function setContext<T>(key: any, ctx: T): T;
}
declare module 'svelte/store' {
  export interface Readable<T> { subscribe(run: (value: T) => void): () => void; }
  export interface Writable<T> extends Readable<T> {
    set(value: T): void;
    update(updater: (value: T) => T): void;
  }
  export function writable<T>(value?: T): Writable<T>;
  export function readable<T>(value: T, start?: (set: (v: T) => void) => void | (() => void)): Readable<T>;
  export function derived<T>(stores: any, fn: any, initial?: T): Readable<T>;
  export function get<T>(store: Readable<T>): T;
}
declare module 'svelte/motion' {
  export function tweened<T>(value?: T, opts?: any): any;
  export function spring<T>(value?: T, opts?: any): any;
}
declare module 'svelte/transition' {
  export function fade(node: Element, params?: any): any;
  export function slide(node: Element, params?: any): any;
  export function fly(node: Element, params?: any): any;
  export function scale(node: Element, params?: any): any;
}
`,
  },
  {
    path: 'file:///node_modules/__js-console-globals.d.ts',
    content: `
// Globals injected by the JS Console iframe runtime (helpers + ergonomic shims)
declare function $<E extends Element = Element>(selector: string): E | null;
declare function $$<E extends Element = Element>(selector: string): E[];
declare function help(): void;
`,
  },
];
