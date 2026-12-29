// 설치된 Chrome을 임시 프로필의 헤드리스로 띄우는 최소 CDP 도우미. 외부 패키지 없음.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.CHROME_BIN,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
];
export const chromePath = () => CANDIDATES.find((p) => p && existsSync(p)) || null;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.svg': 'image/svg+xml' };

/**
 * 검사용 임시 정적 서버. 운영 서버가 아니다. prefix로 정적 호스팅 하위 경로를 흉내 낸다.
 * virtual(상대 경로)이 Buffer를 주면 디스크 대신 그것을 보낸다. 소재 파일을 저장소에 만들지 않고 검사할 때 쓴다.
 */
export async function serve(rootDir, { prefix = '/sub/path/', virtual = () => null } = {}) {
  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (!pathname.startsWith(prefix)) throw new Error('outside');
      const relative = pathname.slice(prefix.length);
      let file = path.join(rootDir, relative);
      if (file !== rootDir && !file.startsWith(rootDir + path.sep)) throw new Error('outside');
      const made = virtual(relative);
      if (!made && (await stat(file)).isDirectory()) file = path.join(file, 'index.html');
      const body = made || await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}${prefix}`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

export async function launch({ args = [] } = {}) {
  const bin = chromePath();
  if (!bin) throw new Error('Chrome을 찾지 못했습니다. CHROME_BIN으로 경로를 지정하세요.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'animal-school-chrome-'));
  const child = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', ...args, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = new Promise((r) => child.once('exit', r));
  const wsUrl = await new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error('Chrome 시작 시간 초과\n' + log)), 20000);
    child.stderr.on('data', (d) => {
      log += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(log);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.once('exit', () => { clearTimeout(timer); reject(new Error('Chrome이 종료됨\n' + log)); });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const waiting = new Map(); const listeners = new Set();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(`${w.method}: ${m.error.message}`)) : w.resolve(m.result); }
    else for (const l of listeners) l(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq; waiting.set(id, { resolve, reject, method }); ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

  /** 독립 저장소를 가진 새 페이지. initScript는 앱보다 먼저 실행된다. */
  async function newPage({ width = 393, height = 852, mobile = true, initScript, media = [] } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (m, p) => send(m, p, sessionId);
    const requests = []; const problems = []; const handlers = new Set();
    listeners.add((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      if (m.method === 'Log.entryAdded') problems.push(`${m.params.entry.source}/${m.params.entry.level}: ${m.params.entry.text} ${m.params.entry.url || ''}`);
      for (const h of handlers) h(m);
    });
    await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable', 'Log.enable', 'Accessibility.enable'].map((m) => call(m)));
    const page = {
      call, requests, problems,
      resize: (w, h, isMobile = mobile) => call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: isMobile }),
      media: (features) => call('Emulation.setEmulatedMedia', { features }),
      async goto(url) {
        const loaded = new Promise((r) => { const h = (m) => { if (m.method === 'Page.loadEventFired') { handlers.delete(h); r(); } }; handlers.add(h); });
        await call('Page.navigate', { url }); await loaded;
      },
      async eval(expression) {
        const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      },
      async waitFor(expression, timeout = 5000) {
        const until = Date.now() + timeout;
        for (;;) {
          if (await page.eval(`!!(${expression})`)) return;
          if (Date.now() > until) throw new Error('시간 초과: ' + expression);
          await new Promise((r) => setTimeout(r, 25));
        }
      },
      async center(selector) {
        const p = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({block:'nearest'}); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        if (!p) throw new Error('요소 없음: ' + selector);
        return p;
      },
      /** 실제 입력 이벤트로 누른다. */
      async tap(selector) {
        const { x, y } = await page.center(selector);
        await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      },
      async key(key, code = key, windowsVirtualKeyCode = { Tab: 9, Enter: 13, Escape: 27, ' ': 32 }[key], modifiers = 0) {
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, modifiers, text: key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined });
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
      },
      async screenshot(file) {
        const { data } = await call('Page.captureScreenshot', { format: 'png' });
        await (await import('node:fs/promises')).writeFile(file, Buffer.from(data, 'base64'));
      },
      axTree: async () => (await call('Accessibility.getFullAXTree')).nodes,
      close: () => send('Target.disposeBrowserContext', { browserContextId })
    };
    await page.resize(width, height);
    if (media.length) await page.media(media);
    if (initScript) await call('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
    return page;
  }
  async function close() {
    const within = (promise, ms) => { let timer; return Promise.race([promise, new Promise((r) => { timer = setTimeout(r, ms, 'late'); })]).finally(() => clearTimeout(timer)); };
    try { await within(send('Browser.close'), 2000); } catch { /* 이미 닫힘 */ }
    if (await within(exited, 3000) === 'late') { child.kill('SIGKILL'); await exited; }
    // Chrome의 보조 프로세스가 출력 파이프를 붙들어도 검사가 끝나게 한다.
    child.stderr.destroy();
    ws.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  return { newPage, close };
}
