// A tiny headless-Chrome driver over the DevTools protocol (no packages): used by overflow.ts and by the manual
// browser checks in the README. Needs Chrome or Chromium; set CHROME to its path (default /usr/bin/google-chrome).
//   const b = await launch(); const page = await b.page({width: 390, dark: true}); await page.goto(url);
//   await page.eval('document.title'); await page.screenshot('/tmp/x.png'); await b.close();
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

type Pending = {resolve: (v: any) => void; reject: (e: Error) => void};

export type Page = {
  goto(url: string, settleMs?: number): Promise<void>;
  eval<T = unknown>(expression: string): Promise<T>;
  screenshot(file: string, fullPage?: boolean): Promise<void>;
  /** Network requests started by the page so far (URLs). */
  requests: string[];
  /** Uncaught page errors and console errors. */
  errors: string[];
  /** Responses with a status of 400 or more ("404 http://.../x.woff2"), including failed sub-resources. */
  failed: string[];
  close(): Promise<void>;
};

export type Browser = {page(opts?: {width?: number; height?: number; dark?: boolean}): Promise<Page>; close(): Promise<void>};

export async function launch(chrome = process.env.CHROME ?? '/usr/bin/google-chrome'): Promise<Browser> {
  const profile = mkdtempSync(join(tmpdir(), 'nito-chrome-'));
  const proc = Bun.spawn([chrome, '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], {stdout: 'ignore', stderr: 'pipe'});
  // Chrome prints "DevTools listening on ws://127.0.0.1:PORT/devtools/browser/ID" on stderr.
  const reader = proc.stderr.getReader();
  let log = '';
  let wsUrl = '';
  const deadline = Date.now() + 20_000;
  while (!wsUrl && Date.now() < deadline) {
    const {value, done} = await reader.read();
    if (done) break;
    log += new TextDecoder().decode(value);
    wsUrl = log.match(/ws:\/\/\S+/)?.[0] ?? '';
  }
  if (!wsUrl) { proc.kill(); throw new Error('Chrome did not start: ' + log.slice(0, 400)); }
  void (async () => { while (!(await reader.read()).done) { /* drain */ } })();

  const ws = new WebSocket(wsUrl);
  await new Promise<void>((res, rej) => { ws.onopen = () => res(); ws.onerror = () => rej(new Error('cannot reach Chrome')); });
  let nextId = 0;
  const pending = new Map<number, Pending>();
  const listeners: ((msg: any) => void)[] = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id !== undefined) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (p) msg.error ? p.reject(new Error(`${msg.error.message}`)) : p.resolve(msg.result);
    } else for (const l of listeners) l(msg);
  };
  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<any>((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, {resolve, reject});
      ws.send(JSON.stringify({id, method, params, sessionId}));
    });

  return {
    async page(opts = {}) {
      const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
      const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
      const call = (m: string, p: object = {}) => send(m, p, sessionId);
      await call('Page.enable');
      await call('Runtime.enable');
      await call('Network.enable');
      await call('Emulation.setDeviceMetricsOverride', {width: opts.width ?? 1280, height: opts.height ?? 900, deviceScaleFactor: 1, mobile: false});
      await call('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: opts.dark ? 'dark' : 'light'}]});
      const requests: string[] = [];
      const errors: string[] = [];
      const failed: string[] = [];
      let loaded: (() => void) | undefined;
      listeners.push((msg) => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method === 'Page.loadEventFired') loaded?.();
        else if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url);
        else if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) failed.push(`${msg.params.response.status} ${msg.params.response.url}`);
        else if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) failed.push(`failed ${msg.params.errorText} (request ${msg.params.requestId})`);
        else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
        else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('console.error: ' + msg.params.args.map((a: any) => a.value ?? a.description).join(' '));
        else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push(`${msg.params.entry.source}: ${msg.params.entry.text} ${msg.params.entry.url ?? ''}`);
      });
      await call('Log.enable');
      const page: Page = {
        requests, errors, failed,
        async goto(url, settleMs = 400) {
          const done = new Promise<void>((res) => { loaded = res; });
          await call('Page.navigate', {url});
          await Promise.race([done, new Promise((r) => setTimeout(r, 20_000))]);
          await new Promise((r) => setTimeout(r, settleMs));
        },
        async eval(expression) {
          const r = await call('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true});
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
          return r.result.value;
        },
        async screenshot(file, fullPage = true) {
          const params: Record<string, unknown> = {format: 'png'};
          if (fullPage) {
            const m = await call('Page.getLayoutMetrics');
            const {width, height} = m.cssContentSize;
            params.clip = {x: 0, y: 0, width, height: Math.min(height, 16000), scale: 1};
            params.captureBeyondViewport = true;
          }
          const {data} = await call('Page.captureScreenshot', params);
          writeFileSync(file, Buffer.from(data, 'base64'));
        },
        async close() { await send('Target.closeTarget', {targetId}); },
      };
      return page;
    },
    async close() {
      try { ws.close(); } catch { /* already closed */ }
      proc.kill();
      await proc.exited;
      rmSync(profile, {recursive: true, force: true});
    },
  };
}
