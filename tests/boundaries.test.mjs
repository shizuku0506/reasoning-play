// T10: 정적 경계(CSP·상대 경로·금지 API·하드코딩)와 main.js 조립. 브라우저의 실제 요청 목록은 화면 검사에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, loadApp, scriptOrder } from './support/load.mjs';
import { ANSWERS, CORE_FILES, createAudioLab, createClock, createStorage, recordProblems } from './support/fakes.mjs';

const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const list = (dir, ext) => readdirSync(path.join(ROOT, dir), { recursive: true })
  .map((f) => path.posix.join(dir, f.split(path.sep).join('/'))).filter((f) => f.endsWith(ext)).sort();
const JS = list('js', '.js');
const CSS = list('css', '.css');
const HTML = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
const { episodes: { 'art-class': episode } } = loadApp(CORE_FILES);

// ── 소스 읽기 ────────────────────────────────────────

/** 주석을 지우고 문자열 내용을 따로 모은다. code에는 빈 문자열만 남아 그대로 해석할 수 있다. */
function scan(source) {
  const strings = [];
  let code = '';
  let i = 0;
  function quoted(end) {
    let value = '';
    for (i += 1; source[i] !== end; i += 1) {
      if (source[i] === '\\') { value += source[i]; i += 1; }
      value += source[i];
    }
    i += 1;
    strings.push(value);
    code += end + end;
  }
  function template() {
    let value = '';
    code += '`';
    for (i += 1; source[i] !== '`';) {
      if (source.startsWith('${', i)) {
        i += 2;
        code += '${';
        body('}');
        code += '}';
        value += '\u0000'; // 값이 들어갈 자리
      } else {
        if (source[i] === '\\') { value += source[i]; i += 1; }
        value += source[i];
        i += 1;
      }
    }
    i += 1;
    code += '`';
    strings.push(value);
  }
  function regex() {
    for (let set = false; i += 1, set || source[i] !== '/';) {
      if (source[i] === '\\') i += 1;
      else if (source[i] === '[') set = true;
      else if (source[i] === ']') set = false;
    }
    i += 1;
    code += '/(?:)/';
  }
  function body(end) {
    for (let depth = 0; i < source.length;) {
      const c = source[i];
      if (c === end && depth === 0) { i += 1; return; }
      if (source.startsWith('//', i)) { while (i < source.length && source[i] !== '\n') i += 1; }
      else if (source.startsWith('/*', i)) { i = source.indexOf('*/', i) + 2; code += ' '; }
      else if (c === "'" || c === '"') quoted(c);
      else if (c === '`') template();
      else if (c === '/' && /(^|[(,=:[!&|?{};+\-*%~^<>]|\b(return|typeof|case|in|of))$/.test(code.trimEnd())) regex();
      else {
        if (c === '{') depth += 1;
        if (c === '}') depth -= 1;
        code += c;
        i += 1;
      }
    }
  }
  body(null);
  return { code, strings };
}
const sources = new Map(JS.map((file) => [file, scan(read(file))]));

test('T10 소스 읽기 도우미가 주석·문자열·정규식을 구분한다', () => {
  const { code, strings } = scan("a = 'x//y'; // fetch(1)\n/* eval */ b = /['\"/]/.test(c) ? `p${d + '}'}q` : 4 / 2; e('\\'');");
  assert.equal(code.replace(/\s+/g, ' '), "a = ''; b = /(?:)/.test(c) ? `${d + ''}` : 4 / 2; e('');");
  assert.deepEqual(strings, ['x//y', '}', 'p\u0000q', "\\'"]);
  for (const [file, { code: rest }] of sources) assert.doesNotThrow(() => new vm.Script(rest), file);
});

// ── index.html ──────────────────────────────────────

const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; connect-src 'none'";

test('T10 CSP는 정한 값 그대로, 인코딩 다음이고 모든 자원보다 앞에 한 번 있다', () => {
  const head = HTML.match(/<head>([\s\S]*)<\/head>/)[1];
  const tags = [...head.matchAll(/<([a-z]+)\b[^>]*>/gi)].map((m) => m[0]);
  assert.match(tags[0], /^<meta charset="utf-8">$/i);
  assert.match(tags[1], /http-equiv="Content-Security-Policy"/i);
  assert.equal(tags[1].match(/content="([^"]*)"/)[1], POLICY);
  assert.equal(HTML.match(/http-equiv/gi).length, 1);
  assert.ok(HTML.indexOf(tags[1]) < HTML.search(/<(link|script|style|img|audio|base)\b/i));
});

test('T10 인라인 스크립트·스타일·이벤트 속성이 없다', () => {
  for (const [tag, body] of [...HTML.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => [m[0], m[1]])) {
    assert.match(tag, /\bsrc="/);
    assert.match(tag, /\bdefer\b/);
    assert.equal(body.trim(), '');
  }
  assert.doesNotMatch(HTML, /<style\b|\sstyle\s*=|\son[a-z]+\s*=|javascript:|<(iframe|object|embed|base|form)\b/i);
  assert.doesNotMatch(HTML, /type="module"/i, 'file://에서 모듈은 열리지 않는다');
  const EVENT = /^on(click|load|error|input|change|submit|key\w+|pointer\w+|touch\w+|mouse\w+|animation\w+)$/i;
  for (const [file, { code, strings }] of sources) {
    assert.deepEqual(strings.filter((s) => s === 'style' || EVENT.test(s)), [], `${file}: 속성 이름`);
    assert.doesNotMatch(code, /(?<![.\w])style\s*:/, `${file}: style 속성`);
    assert.deepEqual([...code.matchAll(/(?<![.\w])(on[a-z]+)\s*:/g)].map((m) => m[1]).filter((k) => EVENT.test(k)), [], `${file}: 이벤트 속성`);
  }
});

test('T10 모든 자원은 하위 경로에서도 열리는 상대 경로이고 실제로 있다', () => {
  const local = (url, from, base) => {
    assert.doesNotMatch(url, /^(\/|[a-z][a-z0-9+.-]*:)/i, `${from}: ${url}`);
    assert.ok(existsSync(path.join(ROOT, base, url.split(/[?#]/)[0])), `${from}: 없는 파일 ${url}`);
  };
  const urls = [...HTML.matchAll(/\b(?:src|href|poster|data)="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(urls.length > 0);
  for (const url of urls) local(url, 'index.html', '.');
  for (const file of CSS) {
    const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /@import|expression\(|https?:/i, file);
    for (const [, url] of css.matchAll(/url\(\s*['"]?([^'")]+)/g)) local(url, file, path.dirname(file));
  }
  assert.deepEqual(scriptOrder().slice().sort(), JS, 'js/의 파일과 index.html의 목록이 다름');
  assert.deepEqual([...HTML.matchAll(/rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]).sort(), CSS);
  const NS = loadApp(CORE_FILES);
  const paths = [
    NS.assets.voice(episode, 'a-plan'), NS.assets.music(), NS.assets.sfx('bell'), NS.assets.cast('mong'), NS.assets.item('sun'), NS.assets.theme('space')
  ];
  for (const url of paths) assert.match(url, /^assets\/[a-z0-9/-]+\.(m4a|png|webp)$/);
});

// ── 금지 사용 ────────────────────────────────────────

const FORBIDDEN = [
  'fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'sendBeacon', 'RTCPeerConnection',
  'serviceWorker', 'Worker', 'SharedWorker', 'importScripts', 'getUserMedia', 'mediaDevices', 'MediaRecorder',
  'speechSynthesis', 'SpeechSynthesisUtterance', 'SpeechRecognition', 'webkitSpeechRecognition',
  'eval', 'Function', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'createContextualFragment', 'DOMParser',
  'indexedDB', 'sessionStorage', 'cookie', 'caches', 'removeItem', 'iframe'
];
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'; // 요청하지 않는 이름공간 식별자

test('T10 외부 전송·원격 자원·마이크·합성 음성·동적 실행을 쓰지 않는다', () => {
  const word = new RegExp(`(?<![\\w$])(${FORBIDDEN.join('|')})(?![\\w$])`, 'g');
  for (const [file, { code, strings }] of sources) {
    assert.deepEqual([...code.matchAll(word)].map((m) => m[1]), [], `${file}: 금지한 이름`);
    assert.deepEqual(strings.filter((s) => FORBIDDEN.includes(s)), [], `${file}: 문자열로 쓴 금지한 이름`);
    assert.doesNotMatch(code, /(?<![.\w])import\b|document\s*\.\s*write|set(Timeout|Interval)\(\s*['"`]/, file);
    assert.deepEqual(strings.filter((s) => /(^|[^:\w])\/\/\w|\b(https?|wss?|data|blob|javascript):/i.test(s) && s !== SVG_NAMESPACE), [], `${file}: 원격 주소`);
  }
});

test('T10 저장소는 browser.js에서만 꺼내고 정한 두 키만 이름으로 쓴다', () => {
  for (const [file, { code, strings }] of sources) {
    if (file !== 'js/core/browser.js') assert.doesNotMatch(code, /\blocalStorage\b/, file);
    assert.doesNotMatch(code, /[sS]torage(\(\))?\s*(\.\s*(clear|key|length|removeItem)\b|\[)|\bin\s+\w*[sS]torage\b|keys\(\s*\w*[sS]torage/, file);
    assert.deepEqual(strings.filter((s) => /mp1|math-practice/.test(s)), [], `${file}: 다른 앱`);
  }
  const keys = [...sources.values()].flatMap(({ strings }) => strings.filter((s) => s.startsWith('reasoning-play:')));
  assert.deepEqual(keys.sort(), ['reasoning-play:plays:v1', 'reasoning-play:settings:v1']);
});

test('T10 진행 엔진은 브라우저와 시각·난수를 직접 만지지 않는다', () => {
  for (const file of ['js/core/game.js', 'js/core/audio.js', 'js/core/store.js', 'js/core/assets.js']) {
    assert.doesNotMatch(sources.get(file).code, /(?<![.\w])(window|document|navigator|Audio|Date|crypto|setTimeout|setInterval|console)\b|Math\.random/, file);
  }
});

test('T10 테스트 대역은 앱에서 불리지 않는다', () => {
  for (const [file, { strings }] of sources) assert.deepEqual(strings.filter((s) => /tests\/|fakes|\bmock/i.test(s)), [], file);
  assert.doesNotMatch(HTML, /tests\//);
});

test('T10·T12 버전 숫자는 version.js에만 있고 화면은 그 정의를 쓴다', () => {
  for (const [file, { strings }] of sources) {
    const versions = strings.filter((s) => /\d+\.\d+\.\d+/.test(s) && !/\d+\.\d+\.\d+\.|[a-z]\d/i.test(s));
    assert.deepEqual(versions, file === 'js/version.js' ? ['0.1.0'] : [], file);
  }
  assert.doesNotMatch(HTML, /\d+\.\d+\.\d+/);
  const screen = JS.filter((f) => f.startsWith('js/ui/')).map((f) => sources.get(f).code).join('\n');
  assert.match(screen, /\bAPP_VERSION\b/, '보호자 화면이 버전 정의를 읽어야 함');
});

// ── 이야기 하드코딩 ───────────────────────────────────

test('T10 진행·화면 코드에 보기 ID, 판 이름, 단계 이름, 대사와 이름표가 없다', () => {
  const items = Object.keys(episode.items);
  const labels = Object.values(episode.items).map((x) => x.label);
  const exact = new Set([
    ...items, ...labels, ...episode.variantOrder, ...episode.steps, ...Object.values(episode.titles),
    ...Object.keys(episode.lines).filter((id) => /-/.test(id)), ...Object.values(episode.speakers).map((x) => x.name)
  ]);
  const inside = [
    ...labels.filter((label) => label.length > 1), episode.title, episode.check.textNotice, episode.reactions.retryText, episode.reactions.narrowText,
    ...Object.values(episode.lines).map((x) => x.text)
  ];
  for (const [file, { code, strings }] of sources) {
    if (file.startsWith('js/content/')) continue;
    assert.deepEqual(strings.filter((s) => exact.has(s) || inside.some((x) => s.includes(x))), [], `${file}: 이야기 내용`);
    assert.deepEqual([...code.matchAll(new RegExp(`(?<![\\w$])(${items.join('|')})(?![\\w$])`, 'g'))].map((m) => m[1]), [], `${file}: 보기 ID`);
  }
});

// ── 실제 조립: main.js와 browser.js ───────────────────

/** 앱 스크립트를 전부 별도 전역에서 실행한다. 화면만 기록하는 대역으로 바꾸고 금지한 전역은 만지면 실패한다. */
function boot({ storage = createStorage(), denied = false, crypto = webcrypto } = {}) {
  const clock = createClock();
  const lab = createAudioLab(clock);
  const touched = [];
  const listeners = {};
  const listen = (target) => (type, fn) => { (listeners[`${target}:${type}`] ??= []).push(fn); };
  const doc = {
    visibilityState: 'visible', addEventListener: listen('document'), documentElement: {},
    getElementById: (id) => (HTML.includes(`id="${id}"`) ? { id } : null)
  };
  const sandbox = {
    document: doc, addEventListener: listen('window'), crypto, console,
    Audio: function Audio() { return lab.create(); },
    setTimeout: clock.app.setTimeout, clearTimeout: clock.app.clearTimeout
  };
  Object.defineProperty(sandbox, 'localStorage', {
    get() {
      if (denied) throw new Error('SecurityError');
      return storage.api;
    }
  });
  for (const name of [...FORBIDDEN, 'navigator', 'location']) {
    if (name in sandbox || ['eval', 'Function'].includes(name)) continue;
    Object.defineProperty(sandbox, name, { get() { touched.push(name); } });
  }
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
  const run = (file) => vm.runInContext(read(file), context, { filename: path.join(ROOT, file) });
  const files = scriptOrder();
  assert.equal(files.at(-1), 'js/main.js');
  files.slice(0, -1).forEach(run);
  const app = { states: [], root: null };
  const NS = vm.runInContext('AnimalSchool', context);
  assert.equal(typeof NS.createView, 'function');
  NS.createView = (root, { episode: story, dispatch }) => {
    Object.assign(app, { root, story, dispatch });
    return { render: (state) => app.states.push(JSON.parse(JSON.stringify(state))) };
  };
  run('js/main.js');
  const state = () => app.states.at(-1);
  const settle = () => { while (lab.busy() || clock.appTimers()) clock.step(); };
  return {
    app, NS, clock, lab, storage, touched, state, settle,
    send: (type, more) => app.dispatch({ type, epoch: state().epoch, ...more }),
    fire(name, event = {}) { for (const fn of listeners[name] ?? []) fn({ type: name.split(':')[1], ...event }); },
    show(value) { doc.visibilityState = value; this.fire('document:visibilitychange'); },
    finish(variant) {
      const play = (type, more) => { assert.equal(this.send(type, more), true, type); settle(); };
      settle();
      play('hearYes');
      play('stamp');
      for (const step of ['prepare', 'recall', 'repair']) {
        if (state().phase === 'askGate') play('ask');
        play('choose', { id: ANSWERS[variant][step] });
        play('next');
      }
      play('place', { position: 'bottom-left' });
    }
  };
}

test('T10 실제 조립으로 두 판을 완주해도 허용한 저장소 두 키 외에는 만지지 않는다', () => {
  const b = boot();
  assert.equal(b.app.root.id, 'app');
  assert.deepEqual([b.state().screen, b.lab.elements.length], ['home', 0]);
  b.send('setTheme', { theme: 'space' });
  b.fire('document:click');
  b.send('start');
  b.fire('document:click');
  b.finish('A');
  b.send('restart');
  b.finish('B');
  const plays = b.storage.plays();
  assert.deepEqual(plays.map((p) => [p.variant, p.theme, p.endReason]), [['B', 'space', 'complete'], ['A', 'space', 'complete']]);
  for (const play of plays) assert.deepEqual(recordProblems(play, episode, b.NS.APP_VERSION), []);
  assert.notEqual(plays[0].id, plays[1].id);
  assert.ok(Math.abs(Date.now() - plays[0].at) < 60000, '시각은 UTC epoch 밀리초');
  assert.deepEqual([b.storage.violations, b.touched, b.lab.problems], [[], [], []]);
});

test('T10 파일로 열어 저장소와 randomUUID가 없어도 완주한다', () => {
  const crypto = { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) };
  const denied = boot({ denied: true, crypto });
  denied.send('start');
  denied.finish('A');
  assert.deepEqual([denied.state().screen, denied.state().storage], ['complete', { settings: 'memory', plays: 'memory' }]);
  const plain = boot({ crypto });
  plain.send('start');
  plain.finish('A');
  assert.deepEqual(recordProblems(plain.storage.plays()[0], episode), [], 'UUID 형식 포함');
});

test('T07 문서 이벤트: 가려짐·pagehide는 멈추고, 돌아와도 계속을 눌러야 이어진다', () => {
  const b = boot();
  b.send('start');
  b.clock.advance(300);
  assert.equal(b.lab.busy(), true);
  b.show('hidden');
  assert.deepEqual([b.state().overlay, b.lab.busy()], ['resume', false], 'visibilitychange만으로 멈춘다');
  b.fire('window:pagehide', { persisted: true });
  b.show('visible');
  b.fire('window:pageshow', { persisted: true });
  b.clock.advance(60000);
  assert.deepEqual([b.state().overlay, b.lab.busy(), b.storage.plays()[0].endReason], ['resume', false, 'left']);
  b.send('resume');
  assert.deepEqual([b.state().overlay, b.lab.playing()], [null, ['check']]);
  b.fire('window:pagehide', { persisted: false });
  assert.deepEqual([b.state().overlay, b.lab.busy()], ['resume', false], 'pagehide만으로 멈춘다');
});

test('T06 배경음은 문서의 첫 탭 뒤 홈에서 시작하고 놀이 중의 탭으로는 나지 않는다', () => {
  const b = boot();
  assert.equal(b.lab.elements.length, 0);
  b.fire('document:click');
  b.clock.advance(100);
  assert.equal(b.lab.musicOn(), true);
  b.send('start');
  b.fire('document:click');
  assert.equal(b.lab.musicOn(), false);
  b.settle();
  b.fire('document:click');
  assert.equal(b.lab.musicOn(), false);
  assert.deepEqual(b.lab.problems, []);
});
