// 테스트 대역: 가상 시계·Audio·저장소와 한 판을 조작하는 도우미. 앱에는 포함되지 않는다.
//
// createHarness()가 만든 판은 알림마다 화면 불변식을, 저장마다 DATA.md 전체 형식을 검사해 모은다.
// 앱이 예외를 삼켜도 놓치지 않도록 위반은 기록해 두고 verify()에서 한꺼번에 실패시킨다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadApp } from './load.mjs';

export const SETTINGS_KEY = 'reasoning-play:settings:v1';
export const PLAYS_KEY = 'reasoning-play:plays:v1';
export const CORE_FILES = [
  'js/version.js', 'js/core/assets.js', 'js/content/validate.js', 'js/content/art-class.js',
  'js/core/store.js', 'js/core/audio.js', 'js/core/game.js', 'js/core/browser.js'
];
/** 대본의 정답 표. 이야기 데이터에서 읽지 않는다. */
export const ANSWERS = {
  A: { prepare: 'pencils', recall: 'rainbow', repair: 'star' },
  B: { prepare: 'sun', recall: 'brush', repair: 'heart' }
};
export const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

// ── 시계 ────────────────────────────────────────────

export function createClock(start = 1798761600000) {
  let now = start;
  let lastId = 0;
  const timers = new Map();
  const add = (fn, ms, owner) => {
    lastId += 1;
    timers.set(lastId, { id: lastId, at: now + Math.ceil(Math.max(0, ms)), fn, owner }); // Date.now처럼 정수
    return lastId;
  };
  const due = () => [...timers.values()].sort((a, b) => a.at - b.at || a.id - b.id)[0];
  function fire(timer) {
    now = timer.at;
    timers.delete(timer.id);
    timer.fn();
  }
  return {
    now: () => now,
    after: (ms, fn) => add(fn, ms, 'fake'),
    cancel: (id) => timers.delete(id),
    /** 앱에 주는 시계. 앱이 남긴 타이머만 따로 센다. */
    app: {
      now: () => now,
      setTimeout: (fn, ms) => add(fn, ms, 'app'),
      clearTimeout: (id) => { timers.delete(id); }
    },
    appTimers: () => [...timers.values()].filter((t) => t.owner === 'app').length,
    advance(ms) {
      const until = now + ms;
      for (let t = due(); t && t.at <= until; t = due()) fire(t);
      now = until;
    },
    step() {
      const t = due();
      if (t) fire(t);
      return Boolean(t);
    }
  };
}

// ── 소리 ────────────────────────────────────────────

/** 시계로 움직이는 약속 객체. 실제 대기 없이 거절 순서를 정확히 재현한다. */
function clockPromise(clock) {
  let state = null;
  let value;
  const waiting = [];
  const run = ({ ok, no, next }) => clock.after(0, () => {
    const fn = state === 'ok' ? ok : no;
    if (typeof fn === 'function') next.settle('ok', fn(value));
    else next.settle(state, value);
  });
  const settle = (how, result) => {
    if (state) return;
    [state, value] = [how, result];
    waiting.splice(0).forEach(run);
  };
  const then = (ok, no) => {
    const next = clockPromise(clock);
    const job = { ok, no, next };
    if (state) run(job);
    else waiting.push(job);
    return next.promise;
  };
  return { settle, promise: { then, catch: (no) => then(undefined, no), finally: (fn) => then(fn, fn) } };
}

const TICK_MS = 200;
const nameOf = (path) => path.split('/').pop().replace(/\.\w+$/, '');

/**
 * 브라우저 미디어 요소의 동작만 흉내 낸 Audio. 파일별 동작은 set(이름, { how, ms, delay })로 바꾼다.
 *   ok       delay 뒤 시작해 ms 동안 재생      reject   정책 거절          throw  play()가 바로 던짐
 *   missing  404 (error 이벤트와 거절)         silent   아무 응답 없음     legacy 약속 객체 없이 정상 재생
 *   stall    ms까지 진행하다 멈춤               endless  끝나지 않고 진행
 */
export function createAudioLab(clock) {
  const files = new Map();
  const elements = [];
  const log = [];
  const problems = [];
  const isMusic = (el) => el.path.includes('/music/');
  const sounding = () => elements.filter((el) => el.path && !el.paused);

  function behaviour(path) {
    const name = nameOf(path);
    const ms = path.includes('/sfx/') ? (name === 'bell' ? 800 : 200) : 1000;
    return { how: 'ok', delay: 20, ms, ...files.get(name) };
  }

  class FakeAudio {
    #timers = [];
    #promise = null;
    #listeners = new Map();
    path = '';
    paused = true;
    ended = false;
    error = null;
    currentTime = 0;
    loop = false;
    playbackRate = 1;
    defaultPlaybackRate = 1;
    preservesPitch = undefined;

    constructor() { elements.push(this); }
    get src() { return this.path && `http://localhost/sub/${this.path}`; }
    set src(path) {
      this.#halt();
      Object.assign(this, { path, ended: false, error: null, currentTime: 0, playbackRate: this.defaultPlaybackRate });
    }
    addEventListener(type, fn) {
      if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
      this.#listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.#listeners.get(type)?.delete(fn); }
    emit(type) { for (const fn of [...(this.#listeners.get(type) ?? [])]) fn({ type, target: this }); }

    #later(ms, fn) { this.#timers.push(clock.after(ms, fn)); }
    #halt() {
      this.#timers.splice(0).forEach(clock.cancel);
      this.paused = true;
      this.#promise?.settle('no', new Error('AbortError'));
      this.#promise = null;
    }
    pause() { this.#halt(); }
    play() {
      const file = behaviour(this.path);
      const entry = {
        name: nameOf(this.path), path: this.path, at: clock.now(), rate: this.playbackRate,
        pitch: this.preservesPitch, started: null, ended: null
      };
      if (!isMusic(this)) log.push(entry);
      else if (sounding().some((el) => !isMusic(el))) problems.push(`${entry.name}: 대사 중에 배경음을 재생함`);
      if (file.how === 'throw') throw new Error('NotAllowedError');
      this.#halt();
      const promise = clockPromise(clock);
      this.#promise = promise;
      this.paused = false;
      if (this.ended) [this.ended, this.currentTime] = [false, 0];
      const refuse = (reason) => {
        this.#promise = null;
        this.#halt();
        promise.settle('no', new Error(reason));
      };
      if (file.how === 'reject') this.#later(0, () => refuse('NotAllowedError'));
      else if (file.how === 'missing') {
        this.#later(0, () => {
          this.error = { code: 4 };
          refuse('NotSupportedError');
          this.emit('error');
        });
      } else if (file.how !== 'silent') this.#later(file.delay, () => this.#begin(file, entry, promise));
      return file.how === 'legacy' ? undefined : promise.promise;
    }
    #begin(file, entry, promise) {
      entry.started = clock.now();
      this.#promise = null;
      promise.settle('ok');
      const others = sounding().filter((el) => el !== this);
      if (others.length) problems.push(`${entry.name}: ${others.map((el) => nameOf(el.path)).join(', ')}와 겹쳐 재생됨`);
      this.emit('playing');
      if (this.paused || isMusic(this)) return;
      const length = file.how === 'endless' ? Infinity : file.ms;
      const tick = () => {
        const done = (clock.now() - entry.started) * this.playbackRate;
        if (done >= length) {
          if (file.how === 'stall') return;
          this.#timers = [];
          Object.assign(this, { ended: true, paused: true, currentTime: length / 1000 });
          entry.ended = clock.now();
          this.emit('ended');
          return;
        }
        this.currentTime = done / 1000;
        this.emit('timeupdate');
        if (!this.paused) this.#later(Math.min(TICK_MS, (length - done) / this.playbackRate), tick);
      };
      this.#later(Math.min(TICK_MS, length / this.playbackRate), tick);
    }
  }

  return {
    create: () => new FakeAudio(),
    set(name, file) { files.set(name, file); },
    heal(name) { if (name) files.delete(name); else files.clear(); },
    log, elements, problems,
    voice: () => elements.find((el) => el.path && !isMusic(el)),
    music: () => elements.find((el) => isMusic(el)),
    busy: () => sounding().some((el) => !isMusic(el)),
    musicOn: () => sounding().some(isMusic),
    playing: () => sounding().filter((el) => !isMusic(el)).map((el) => nameOf(el.path))
  };
}

// ── 저장소 ──────────────────────────────────────────

/** 허용된 두 키의 getItem·setItem 외에는 모두 던지고 위반으로 남긴다. deny에 'get'·'set'을 넣으면 그 키가 실패한다. */
export function createStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const violations = [];
  const writes = [];
  const deny = { [SETTINGS_KEY]: new Set(), [PLAYS_KEY]: new Set() };
  const violate = (what) => {
    violations.push(what);
    throw new Error(`허용하지 않은 저장소 사용: ${what}`);
  };
  const guard = (key, how) => {
    if (key !== SETTINGS_KEY && key !== PLAYS_KEY) violate(`${how}(${String(key)})`);
    if (deny[key].has(how)) throw new Error(how === 'set' ? 'QuotaExceededError' : 'SecurityError');
  };
  const methods = {
    getItem(key) {
      guard(key, 'get');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, text) {
      guard(key, 'set');
      if (typeof text !== 'string') violate(`setItem(${key}, ${typeof text})`);
      data.set(key, text);
      writes.push({ key, text });
    }
  };
  const trap = (how) => (_, prop) => violate(`${how} ${String(prop ?? '')}`.trim());
  const api = new Proxy({}, {
    get: (_, prop) => (Object.hasOwn(methods, prop) ? methods[prop] : violate(`.${String(prop)}`)),
    set: trap('대입'), has: trap('in'), deleteProperty: trap('delete'), ownKeys: trap('열거'),
    getOwnPropertyDescriptor: trap('속성 조회'), defineProperty: trap('속성 정의')
  });
  return {
    api, deny, violations, writes,
    raw: (key) => (data.has(key) ? data.get(key) : null),
    put: (key, text) => { data.set(key, text); },
    plays: () => JSON.parse(data.get(PLAYS_KEY) ?? '[]')
  };
}

// ── 기록 형식(DATA.md의 두 필드 표와 판정 규칙) ───────

const PLAY_KEYS = [
  'v', 'app', 'appVersion', 'id', 'at', 'updated', 'end', 'episodeId', 'rev', 'variant', 'theme',
  'stage', 'endReason', 'soundCheck', 'mode', 'textReason', 'audioErrors', 'steps', 'placement'
];
const STEP_KEYS = [
  'step', 'modeStart', 'modeEnd', 'order', 'help', 'asks', 'guidedAsks', 'autoReplays', 'earlyTap', 'attempts', 'tries'
];
const TRY_KEYS = ['n', 'choice', 'correct', 'help', 'mode', 'asks', 'earlyTap'];

/** 저장된 판 하나의 문제 목록. 빈 배열이면 정상. episode는 그 판의 이야기 데이터다. */
export function recordProblems(play, episode, appVersion = '0.1.0') {
  const found = [];
  const need = (ok, message) => { if (!ok) found.push(message); };
  const count = (value) => Number.isInteger(value) && value >= 0;
  const oneOf = (value, ...list) => list.includes(value);
  const keys = (value, expected, where) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      found.push(`${where}: 객체가 아님`);
      return false;
    }
    const actual = Object.keys(value);
    for (const key of expected) need(actual.includes(key), `${where}: ${key} 없음`);
    for (const key of actual) need(expected.includes(key), `${where}: 정하지 않은 필드 ${key}`);
    return expected.every((key) => actual.includes(key));
  };

  if (!keys(play, PLAY_KEYS, '판') || !Array.isArray(play.steps)) return found.concat('판을 더 볼 수 없음');
  need(play.v === 1 && play.app === 'reasoning-play' && play.appVersion === appVersion, 'v·app·appVersion');
  need(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(play.id), 'id가 UUID가 아님');
  need(count(play.at) && count(play.updated) && play.at <= play.updated, 'at·updated');
  need(play.end === null || (count(play.end) && play.end >= play.at && play.end <= play.updated), 'end');
  need(play.episodeId === episode.id && play.rev === episode.rev, 'episodeId·rev');
  need(episode.variantOrder.includes(play.variant), 'variant');
  need(oneOf(play.theme, 'forest', 'cloud', 'space'), 'theme');
  need(Number.isInteger(play.stage) && play.stage >= 1 && play.stage <= 5, 'stage');
  need(oneOf(play.endReason, 'complete', 'quit', 'left'), 'endReason');
  need((play.end === null) === (play.endReason === 'left'), 'end는 complete·quit에서만 기록');
  need((play.placement !== null) === (play.endReason === 'complete'), 'placement는 완료에서만 기록');
  need(play.placement === null || POSITIONS.includes(play.placement), 'placement 값');
  need(play.endReason !== 'complete' || play.stage === 5, '완료는 5단계에서만');
  need(oneOf(play.soundCheck, 'pending', 'yes', 'text', 'error'), 'soundCheck');
  need((play.soundCheck === 'pending') === (play.stage === 1), 'soundCheck는 1단계를 나갈 때 정해짐');
  need((play.mode === 'pending') === (play.stage === 1) && oneOf(play.mode, 'pending', 'audio', 'text'), 'mode');
  need(play.mode === 'text' ? oneOf(play.textReason, 'user', 'error') : play.textReason === null, 'textReason');
  if (play.soundCheck === 'text') need(play.textReason === 'user', '직접 고른 글의 이유는 user');
  if (play.soundCheck === 'error') need(play.textReason === 'error' && play.audioErrors > 0, '시험 음성 오류의 이유는 error');
  need(count(play.audioErrors), 'audioErrors');
  need(
    JSON.stringify(play.steps.map((s) => s?.step)) === JSON.stringify(episode.steps.slice(0, Math.max(0, play.stage - 1))),
    'steps는 진입한 과제 단계를 순서대로'
  );

  let mode = play.soundCheck === 'yes' ? 'audio' : 'text';
  play.steps.forEach((step, index) => {
    const where = `${step?.step}`;
    if (!keys(step, STEP_KEYS, where) || !Array.isArray(step.order) || !Array.isArray(step.tries)) return;
    const task = episode.variants[play.variant][step.step];
    const options = Object.values(task.options);
    const say = (ok, message) => need(ok, `${where}: ${message}`);
    say(step.modeStart === mode, 'modeStart가 앞 단계의 끝과 다름');
    say(oneOf(step.modeEnd, 'audio', 'text') && !(step.modeStart === 'text' && step.modeEnd === 'audio'), 'modeEnd');
    mode = step.modeEnd;
    const shown = step.order.length > 0;
    say(!shown || (step.order.length === 4 && options.every((id) => step.order.includes(id))), 'order가 보기 네 개가 아님');
    say(Number.isInteger(step.help) && step.help >= 0 && step.help <= 5, 'help');
    say(count(step.asks) && count(step.autoReplays) && oneOf(step.guidedAsks, 0, 1), 'asks·guidedAsks·autoReplays');
    say(shown || (step.help === 0 && step.asks === 0 && step.attempts === 0), '보기 전에는 도움·자발 요청·시도가 없음');
    say(task.needsAsk ? !shown || step.guidedAsks === 1 : step.guidedAsks === 0, 'guidedAsks는 요청 단계의 첫 요청');
    say(typeof step.earlyTap === 'boolean', 'earlyTap');
    say(count(step.attempts) && step.tries.length === Math.min(step.attempts, 50), 'attempts와 tries 수');
    const solved = step.tries.at(-1)?.correct === true;
    say(step.autoReplays === step.attempts - (solved ? 1 : 0), 'autoReplays가 오답 수와 다름');
    say(solved || index === play.steps.length - 1, '정답 없이 다음 단계로 감');
    say(solved || play.stage < 5, '정답 없이 5단계로 감');
    let before = { help: 0, asks: 0, earlyTap: false, mode: step.modeStart };
    step.tries.forEach((item, i) => {
      if (!keys(item, TRY_KEYS, `${where} 시도 ${i + 1}`)) return;
      say(item.n === (i === 0 ? 1 : step.attempts - step.tries.length + 1 + i), `시도 ${i + 1}의 n`);
      say(step.order.includes(item.choice), `시도 ${i + 1}의 choice`);
      say(item.correct === (item.choice === task.options.answer), `시도 ${i + 1}의 correct`);
      say(!item.correct || i === step.tries.length - 1, '정답 뒤에 시도가 더 있음');
      say(Number.isInteger(item.help) && item.help >= before.help && item.help <= step.help, `시도 ${i + 1}의 help`);
      say(count(item.asks) && item.asks >= before.asks && item.asks <= step.asks, `시도 ${i + 1}의 asks`);
      say(typeof item.earlyTap === 'boolean' && item.earlyTap >= before.earlyTap && item.earlyTap <= step.earlyTap, `시도 ${i + 1}의 earlyTap`);
      say(oneOf(item.mode, 'audio', 'text') && !(before.mode === 'text' && item.mode === 'audio'), `시도 ${i + 1}의 mode`);
      before = item;
    });
  });
  if (play.steps.length && play.stage < 5) need(play.steps.at(-1).modeEnd === play.mode, '마지막 modeEnd와 mode가 다름');
  return found;
}

/** 같은 판을 다시 저장할 때 되돌아가면 안 되는 값. */
export function rewriteProblems(before, after) {
  const found = [];
  const need = (ok, message) => { if (!ok) found.push(message); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  need(before.end === null || same(before, after), '확정한 판을 다시 씀');
  for (const key of ['id', 'at', 'episodeId', 'rev', 'variant', 'theme']) need(before[key] === after[key], `${key}가 바뀜`);
  for (const key of ['updated', 'stage', 'audioErrors']) need(before[key] <= after[key], `${key}가 줄어듦`);
  before.steps.forEach((old, i) => {
    const now = after.steps[i];
    for (const key of ['help', 'asks', 'guidedAsks', 'autoReplays', 'attempts', 'earlyTap']) need(old[key] <= now?.[key], `${old.step}: ${key}가 줄어듦`);
    need(!old.order.length || same(old.order, now?.order), `${old.step}: 배치가 바뀜`);
    need(i === before.steps.length - 1 || same(old, now), `${old.step}: 지난 단계의 기록이 바뀜`);
    need(!old.tries.length || same(old.tries[0], now?.tries[0]), `${old.step}: 첫 시도가 바뀜`);
  });
  return found;
}

// ── 한 판의 조작 ─────────────────────────────────────

export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 화면에 보이는 글. 종 표시는 [딩동!], 줄은 /, 강조는 *로 적는다. */
export const written = (state) => state.entries.map((e) => e.rows
  .map((row) => row.map((seg) => (seg.bell ? `[${seg.text}]` : seg.strong ? `*${seg.text}*` : seg.text)).join('')).join(' / '));

let issued = 0;

export function createHarness({
  NS = loadApp(CORE_FILES), episode = NS.episodes['art-class'], answers = ANSWERS,
  storage = createStorage(), getStorage = () => storage.api, clock = createClock(), files = {}, seed = 7, memory = []
} = {}) {
  deepFreeze(episode);
  const lab = createAudioLab(clock);
  for (const [name, file] of Object.entries(files)) lab.set(name, file);
  const problems = [];
  const mine = new Set();
  const uuid = () => {
    issued += 1;
    const id = `00000000-0000-4000-8000-${issued.toString(16).padStart(12, '0')}`;
    mine.add(id);
    return id;
  };
  const store = NS.createStore({ getStorage });
  const player = NS.createPlayer({ createAudio: lab.create, clock: clock.app });
  const game = NS.createGame({
    episode, appId: NS.APP_ID, appVersion: NS.APP_VERSION, store, player, clock: clock.app, random: randomFrom(seed), uuid
  });

  let checkedWrites = storage.writes.length;
  let lastWritten = null;
  function checkWrites() {
    for (; checkedWrites < storage.writes.length; checkedWrites += 1) {
      const { key, text } = storage.writes[checkedWrites];
      if (key !== PLAYS_KEY) continue;
      const [latest] = JSON.parse(text);
      if (!mine.has(latest?.id)) problems.push('저장한 배열의 맨 앞이 지금 판이 아님');
      else problems.push(...recordProblems(latest, episode, NS.APP_VERSION).map((p) => `저장: ${p}`));
      if (lastWritten?.id === latest?.id) problems.push(...rewriteProblems(lastWritten, latest).map((p) => `다시 저장: ${p}`));
      lastWritten = latest;
    }
  }

  /** 어떤 시나리오에서든 지켜야 하는 화면 규칙. */
  function checkState(state) {
    const at = `${state.step?.id ?? state.screen}/${state.phase}`;
    const need = (ok, message) => { if (!ok) problems.push(`${at}: ${message}`); };
    const json = JSON.stringify(state);
    need(!state.overlay || !lab.busy(), '창이 열렸는데 소리가 남');
    need(state.mode !== 'text' || !lab.busy(), '글 경로에서 소리가 남');
    need(!state.options || ['answer', 'replaying'].includes(state.phase), '보기를 낼 때가 아님');
    need(!state.options?.enabled || (state.phase === 'answer' && !lab.busy()), '소리가 끝나기 전에 보기를 염');
    need(state.can.choose === Boolean(state.options?.enabled), 'can.choose와 보기 상태가 다름');
    if (state.mode !== 'text' && state.help.level < 3 && ['playing', 'presenting', 'replaying'].includes(state.phase)) {
      need(state.entries.length === 0, `듣는 중에 자막이 상태에 있음 ${written(state)}`);
    }
    if (state.screen !== 'question') return;
    const play = store.getPlays()[0];
    const rec = play.steps.at(-1);
    const task = episode.variants[play.variant][rec.step];
    if (state.options) {
      state.options.slots.forEach((slot, i) => need(slot.hidden || slot.id === rec.order[i], '보기 자리가 기록한 배치와 다름'));
    }
    if (task.needsAsk && rec.guidedAsks === 0) {
      const { answer } = task.options;
      need(!json.includes(`"${answer}"`) && !json.includes(episode.items[answer].label), '묻기 전에 가린 낱말이 상태에 있음');
      need(!state.can.hint && !state.can.choose, '묻기 전에 보기·힌트를 받음');
    }
  }
  game.subscribe((state) => { checkState(state); checkWrites(); });

  const h = {
    NS, episode, clock, lab, storage, store, game,
    state: () => game.getState(),
    /** 저장소의 원시 JSON을 직접 읽은 지금 판. 저장에 실패한 뒤에만 앱의 메모리를 본다. */
    record: () => (store.getStatus().plays === 'ok' ? storage.plays() : store.getPlays())[0],
    step: () => h.record().steps.at(-1),
    text: () => written(game.getState()),
    /** 지금 누르기 시작해 바로 뗀 것처럼 보낸다. */
    send: (type, more) => game.dispatch({ type, epoch: game.getState().epoch, ...more }),
    act(type, more) {
      assert.equal(game.getState().can[type], true, `${type}을 누를 수 없음 (${JSON.stringify([h.state().screen, h.state().phase, h.state().overlay])})`);
      assert.equal(h.send(type, more), true, `${type}을 받지 않음`);
      return h.state();
    },
    /** 거절해야 하는 동작. 상태도 기록도 그대로여야 한다. */
    refuse(type, more) {
      const before = JSON.stringify([game.getState(), storage.raw(PLAYS_KEY), lab.log.length]);
      assert.equal(h.send(type, more), false, `${type}을 받음`);
      assert.equal(JSON.stringify([game.getState(), storage.raw(PLAYS_KEY), lab.log.length]), before, `${type}이 상태를 바꿈`);
    },
    wait: (ms) => clock.advance(ms),
    /** 이어지는 소리와 앱 타이머가 모두 끝날 때까지 시계를 돌린다. */
    listen() {
      for (let i = 0; lab.busy() || clock.appTimers() > 0; i += 1) {
        assert.ok(i < 5000 && clock.step(), '소리가 끝나지 않음');
      }
      return h.state();
    },
    /** fn 동안 재생을 요청한 파일 이름(음성·효과음). */
    sounds(fn) {
      const from = lab.log.length;
      fn();
      return lab.log.slice(from).map((e) => e.name);
    },
    answer: () => answers[h.record().variant][h.state().step.id],
    wrong: () => h.state().options.slots.find((slot) => !slot.hidden && slot.id !== h.answer()).id,
    choose: (id) => h.act('choose', { id }),

    begin(mode = 'audio') {
      if (h.state().screen === 'home') h.act('start');
      h.listen();
      if (h.state().screen === 'check') h.act(mode === 'text' ? 'toText' : 'hearYes');
      return h.listen();
    },
    /** 도장·요청·안내 면을 지나 답 대기까지. */
    open() {
      h.listen();
      if (h.state().screen === 'stamp') h.act('stamp');
      h.listen();
      if (h.state().phase === 'askGate') h.act('ask');
      h.listen();
      if (h.state().phase === 'guide') h.act('showOptions');
      assert.equal(h.state().phase, 'answer');
      return h.state();
    },
    solve() {
      h.open();
      h.choose(h.answer());
      return h.listen();
    },
    /** 지금 자리에서 단계 이름의 답 대기, 'stamp' 'gate' 'finish' 'complete'까지 정답으로 진행한다. */
    goto(place, mode = 'audio') {
      h.begin(mode);
      if (place === 'stamp') return h.state();
      while (h.state().screen !== 'finish') {
        const { phase } = h.listen();
        if (place === 'gate' && phase === 'askGate') return h.state();
        if (place === h.state().step.id) return h.open();
        if (phase !== 'reaction') h.solve();
        h.act('next');
      }
      h.listen();
      if (place === 'complete') h.act('place', { position: 'top-left' });
      return h.listen();
    },
    verify() {
      checkWrites();
      const status = h.state().storage;
      assert.deepEqual(Object.keys(status).filter((key) => status[key] !== 'ok'), memory, '저장소가 메모리로 바뀜');
      if (!memory.includes('plays')) {
        for (const play of storage.plays().filter((p) => mine.has(p.id))) {
          problems.push(...recordProblems(play, episode, NS.APP_VERSION).map((p) => `기록: ${p}`));
        }
      }
      assert.deepEqual([...storage.violations, ...lab.problems, ...problems], []);
      assert.ok(lab.elements.length <= 2, `소리 요소가 ${lab.elements.length}개`);
    }
  };
  return h;
}

/** 불변식·형식·저장소 검사를 항상 함께 하는 테스트. */
export function scenario(name, options, fn) {
  test(name, () => {
    const h = createHarness(options);
    fn(h);
    h.verify();
  });
}

/**
 * 손가락 하나. 화면처럼 누르기 시작한 때의 상태를 press-gate에 넘기고, 뗄 때 놓인 버튼으로 동작을 보낸다.
 * 버튼은 { type, ... } 동작으로 나타낸다. null이면 버튼이 아닌 곳이다.
 */
export function createFinger(h, gate) {
  const key = (act) => (act ? JSON.stringify(act) : null);
  const enabled = (act) => {
    const state = h.state();
    if (!act || !state.can[act.type]) return false;
    return act.type !== 'choose' || state.options.slots.some((slot) => slot.id === act.id);
  };
  const pointerId = 1;
  return {
    down(act) { gate.down({ pointerId, target: key(act), epoch: h.state().epoch, enabled: enabled(act) }); },
    /** 뗀 자리에 지금 보이는 버튼. 받아들였으면 true. */
    up(act) {
      const time = h.clock.now();
      gate.up({ pointerId, time });
      const hit = gate.click({ pointerId, target: key(act), epoch: h.state().epoch, enabled: enabled(act), time });
      return hit ? h.game.dispatch({ ...act, epoch: hit.epoch }) : false;
    },
    tap(act) {
      this.down(act);
      return this.up(act);
    }
  };
}
