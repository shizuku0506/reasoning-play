// T09·T12: 기록 형식, 보존 한도, 저장 실패의 분리, 실제 기록과 앱 버전·변경 이력의 연결.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadApp } from './support/load.mjs';
import { checkVersions } from './support/snapshot.mjs';
import {
  CORE_FILES, PLAYS_KEY, SETTINGS_KEY, createHarness, createStorage, recordProblems, scenario
} from './support/fakes.mjs';

const doc = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const example = () => JSON.parse(doc('docs/DATA.md').match(/```json\n([\s\S]+?)```/)[1]);
const { episodes: { 'art-class': episode } } = loadApp(CORE_FILES);

// ── 형식 검사 자체 ───────────────────────────────────

test('T09 형식 검사는 DATA의 예시를 통과시키고 필드 하나의 어긋남도 잡는다', () => {
  assert.deepEqual(recordProblems(example(), episode), []);
  const rejects = (name, change) => {
    const play = example();
    change(play);
    assert.notDeepEqual(recordProblems(play, episode), [], name);
  };
  for (const key of Object.keys(example())) rejects(`${key} 누락`, (p) => { delete p[key]; });
  for (const key of Object.keys(example().steps[0])) rejects(`steps.${key} 누락`, (p) => { delete p.steps[0][key]; });
  for (const key of Object.keys(example().steps[0].tries[0])) rejects(`tries.${key} 누락`, (p) => { delete p.steps[0].tries[0][key]; });
  rejects('여분 필드', (p) => { p.score = 1; });
  rejects('종료 없는 그만', (p) => { p.end = null; });
  rejects('5단계 전 완료', (p) => { p.endReason = 'complete'; p.placement = 'top-left'; });
  rejects('정오가 답과 다름', (p) => { p.steps[0].tries[0].correct = true; });
  rejects('보기에 없는 배치', (p) => { p.steps[0].order[0] = 'star'; });
  rejects('시도 수 축소', (p) => { p.steps[0].attempts = 1; });
  rejects('도움이 줄어듦', (p) => { p.steps[0].tries[0].help = 3; });
  rejects('유도 요청 오기록', (p) => { p.steps[0].guidedAsks = 1; });
  rejects('자동 재안내 수', (p) => { p.steps[0].autoReplays = 0; });
  rejects('글 이유 없음', (p) => { p.textReason = null; });
  rejects('UUID 아님', (p) => { p.id = 'play-1'; });
  rejects('단계 순서', (p) => { p.steps.reverse(); });
});

scenario('T09 예시와 같은 판을 실제로 돌리면 예시와 같은 기록이 남는다', {}, (h) => {
  h.goto('stamp');
  h.act('stamp');
  h.wait(500);
  h.send('taskDown');
  h.listen();
  h.choose('rainbow');
  h.listen();
  h.act('ask');
  h.listen();
  h.act('hint');
  h.listen();
  h.act('hint');
  h.listen();
  h.choose('pencils');
  h.lab.set('a-recall', { how: 'missing' });
  h.act('next');
  h.wait(0);
  h.act('textFromError');
  h.act('quit');
  h.act('quitConfirm');
  const vary = ({ id, at, updated, end, steps, ...rest }) => [rest, steps.map(({ order, ...step }) => [step, [...order].sort()])];
  assert.deepEqual(vary(h.record()), vary(example()));
});

// ── 저장 시점 ────────────────────────────────────────

scenario('T09 정한 시점마다 저장하고, 대기나 재생 진행만으로는 저장하지 않는다', {}, (h) => {
  const saves = (fn) => {
    const from = h.storage.writes.length;
    fn();
    return h.storage.writes.slice(from).every((w) => w.key === PLAYS_KEY) ? h.storage.writes.length - from : NaN;
  };
  const saved = (name, fn, check) => {
    assert.ok(saves(fn) > 0, `${name} 때 저장하지 않음`);
    assert.ok(check(h.record()), `${name}이 저장된 값에 없음`);
    assert.equal(h.record().updated, h.clock.now(), `${name}: updated`);
  };
  saved('시작', () => h.act('start'), (r) => r.stage === 1 && r.at === r.updated && r.endReason === 'left');
  assert.equal(saves(() => h.listen()), 0);
  saved('모드', () => h.act('hearYes'), (r) => r.mode === 'audio' && r.stage === 2);
  h.listen();
  assert.equal(saves(() => h.act('stamp')), 0, '도장은 기록 항목이 아니다');
  saved('탭 여부', () => { h.wait(500); h.send('taskDown'); }, (r) => r.steps[0].earlyTap === true);
  assert.equal(saves(() => h.send('taskDown')), 0, '최초 변경만');
  assert.deepEqual(h.step().order, []);
  saved('배치', () => { while (h.state().phase !== 'answer') h.clock.step(); }, (r) => r.steps[0].order.length === 4);
  assert.equal(saves(() => h.wait(600000)), 0);
  saved('요청', () => h.act('ask'), (r) => r.steps[0].asks === 1);
  h.listen();
  saved('힌트', () => { h.act('hint'); h.wait(20); }, (r) => r.steps[0].help === 1);
  h.listen();
  saved('오답', () => h.choose('sun'), (r) => r.steps[0].attempts === 1 && r.steps[0].autoReplays === 1);
  h.listen();
  saved('숨김', () => h.send('hidden'), (r) => r.endReason === 'left' && r.end === null);
  h.act('resume');
  saved('글 전환', () => h.act('toText'), (r) => r.mode === 'text' && r.steps[0].modeEnd === 'text');
  saved('정답', () => h.choose('pencils'), (r) => r.steps[0].tries[1].correct);
  saved('단계', () => h.act('next'), (r) => r.stage === 3);
  h.solve();
  h.act('next');
  saved('유도 요청', () => h.act('ask'), (r) => r.steps[2].guidedAsks === 1);
  h.solve();
  saved('5단계', () => h.act('next'), (r) => r.stage === 5 && r.endReason === 'left');
  saved('완료', () => h.act('place', { position: 'top-left' }), (r) => r.endReason === 'complete' && r.end === h.clock.now());
});

// ── 보존 한도 ────────────────────────────────────────

scenario('T09 101판: 가장 오래된 한 판만 잘리고 최신 시작 순으로 100판이 남는다', {}, (h) => {
  const ids = [];
  for (let i = 0; i < 101; i += 1) {
    h.act('start');
    h.wait(5);
    ids.unshift(h.record().id);
    if (i === 99) assert.equal(h.storage.plays().length, 100);
    h.act('quit');
    h.act('quitConfirm');
    h.act('home');
  }
  const plays = h.storage.plays();
  assert.deepEqual(plays.map((p) => p.id), ids.slice(0, 100));
  assert.ok(plays.every((p, i) => i === 0 || p.at < plays[i - 1].at));
});

scenario('T09 60번 틀려도 멈추지 않고 첫 시도와 최근 49개, 실제 횟수를 남긴다', {}, (h) => {
  h.goto('prepare', 'text');
  const choices = [];
  for (let i = 1; i <= 60; i += 1) {
    const id = ['sun', 'rainbow', 'brush'][i % 3];
    h.choose(id);
    choices.push(id);
    h.act('showOptions');
    if (i === 50) assert.deepEqual(h.step().tries.map((t) => t.n), Array.from({ length: 50 }, (_, k) => k + 1));
    if (i === 51) assert.deepEqual(h.step().tries.map((t) => t.n).slice(0, 3), [1, 3, 4]);
  }
  h.choose('pencils');
  choices.push('pencils');
  const rec = h.step();
  assert.deepEqual([rec.attempts, rec.tries.length, rec.autoReplays], [61, 50, 60]);
  assert.deepEqual(rec.tries.map((t) => t.n), [1, ...Array.from({ length: 49 }, (_, k) => k + 13)]);
  assert.deepEqual(rec.tries.map((t) => t.choice), [choices[0], ...choices.slice(12)]);
  assert.equal(rec.tries.at(-1).correct, true);
});

test('T09 이전 개정으로 남긴 판의 선택·정오·점수를 다시 채점하지 않는다', () => {
  // 지금의 정답과 다르게 채점된 과거 개정판과 다른 이야기의 판
  const old = { ...example(), id: '00000000-0000-4000-8000-0000000a0001', rev: 7, appVersion: '9.9.9' };
  old.steps[0].tries[0] = { ...old.steps[0].tries[0], correct: true };
  const other = { ...example(), id: '00000000-0000-4000-8000-0000000a0002', episodeId: 'music-class', endReason: 'complete', variant: 'B' };
  const storage = createStorage({ [PLAYS_KEY]: JSON.stringify([old, other]) });
  const h = createHarness({ storage });
  h.act('start');
  assert.equal(h.record().variant, 'A', '다른 이야기의 완료는 차례에 쓰지 않는다');
  h.goto('complete');
  h.act('restart');
  assert.deepEqual(storage.plays().slice(2), [old, other]);
  h.verify();
});

// ── 저장 실패 ────────────────────────────────────────

const valid = JSON.stringify([example()]);
const BROKEN_PLAYS = {
  '잘린 JSON': valid.slice(0, -5), '빈 문자열': '', 'null': 'null', '객체': '{}', '숫자 배열': '[1]', '판이 null': '[null]',
  '미지원 v 2': valid.replace('"v":1', '"v":2'), 'v 없음': valid.replace('"v":1,', ''),
  '정상 판 사이의 미지원 v': JSON.stringify([example(), { ...example(), v: 2 }])
};
const BROKEN_SETTINGS = {
  '잘린 JSON': '{"theme":"space"', '배열': '[]', 'null': 'null', '모르는 테마': '{"theme":"ocean","bgm":true,"sfx":true}',
  '문자열 값': '{"theme":"space","bgm":"on","sfx":true}', '필드 누락': '{"theme":"space"}'
};
for (const [name, raw] of Object.entries(BROKEN_PLAYS)) {
  scenario(`T09 손상·미지원 기록(${name})은 덮지 않고 메모리로 완주한다`, {
    storage: createStorage({ [PLAYS_KEY]: raw }), memory: ['plays']
  }, (h) => {
    h.act('setTheme', { theme: 'cloud' });
    assert.deepEqual(JSON.parse(h.storage.raw(SETTINGS_KEY)), { theme: 'cloud', bgm: true, sfx: true }, '다른 키는 정상 저장');
    assert.deepEqual(h.state().storage, { settings: 'ok', plays: 'memory' });
    for (const v of ['A', 'B']) {
      h.act(v === 'A' ? 'start' : 'restart');
      h.goto('prepare');
      h.act('hint');
      h.listen();
      assert.equal(h.step().help, 1);
      h.goto('complete');
      assert.deepEqual([h.record().variant, h.record().endReason], [v, 'complete'], '메모리 이력으로 판을 바꾼다');
      assert.deepEqual(recordProblems(h.record(), episode), []);
    }
    assert.equal(h.storage.raw(PLAYS_KEY), raw, '원본 보존');
    const again = createHarness({ storage: h.storage });
    again.act('start');
    assert.equal(again.record().variant, 'A', '새 문서는 메모리 이력을 모른다');
    assert.equal(h.storage.raw(PLAYS_KEY), raw);
  });
}

for (const [name, raw] of Object.entries(BROKEN_SETTINGS)) {
  scenario(`T09 손상된 설정(${name})은 덮지 않고 기본값으로 시작한다`, {
    storage: createStorage({ [SETTINGS_KEY]: raw }), memory: ['settings']
  }, (h) => {
    assert.deepEqual(h.state().settings, { theme: 'forest', bgm: true, sfx: true });
    h.act('setTheme', { theme: 'space' });
    h.act('setSfx', { on: false });
    assert.deepEqual([h.state().settings, h.state().theme], [{ theme: 'space', bgm: true, sfx: false }, 'space'], '이 화면에서는 바뀐다');
    h.goto('complete');
    assert.deepEqual([h.record().theme, h.record().endReason], ['space', 'complete'], '기록은 정상 저장');
    assert.equal(h.storage.raw(SETTINGS_KEY), raw);
  });
}

scenario('T09 용량 초과: 마지막으로 저장된 원본을 두고 메모리로 이어 간다', { memory: ['plays'] }, (h) => {
  h.goto('complete');
  h.act('restart');
  h.goto('prepare');
  const raw = h.storage.raw(PLAYS_KEY);
  h.storage.deny[PLAYS_KEY].add('set');
  h.choose('rainbow');
  assert.equal(h.state().storage.plays, 'memory');
  h.listen();
  assert.equal(h.state().overlay, null);
  h.storage.deny[PLAYS_KEY].clear(); // 자리가 다시 생겨도 이 페이지에서는 메모리다.
  h.choose('sun');
  h.goto('complete');
  h.act('restart');
  assert.deepEqual(h.store.getPlays().map((p) => [p.variant, p.endReason]), [['A', 'left'], ['B', 'complete'], ['A', 'complete']]);
  assert.deepEqual(h.store.getPlays()[1].steps[0].tries.map((t) => t.choice), ['rainbow', 'sun']);
  assert.equal(h.storage.raw(PLAYS_KEY), raw);
  h.act('quit');
  h.act('quitConfirm');
  h.act('home');
  h.act('setBgm', { on: false });
  assert.equal(JSON.parse(h.storage.raw(SETTINGS_KEY)).bgm, false, '설정은 계속 저장');
});

scenario('T09 놀이 중 기록이 손상돼도 그 원본을 덮지 않는다', { memory: ['plays'] }, (h) => {
  h.goto('prepare');
  h.storage.put(PLAYS_KEY, '{손상');
  h.choose('sun');
  h.listen();
  h.solve();
  assert.equal(h.storage.raw(PLAYS_KEY), '{손상');
  assert.deepEqual(h.record().steps[0].tries.map((t) => t.choice), ['sun', 'pencils']);
});

scenario('T09 설정만 용량 초과면 설정만 메모리로 바뀐다', { memory: ['settings'] }, (h) => {
  h.storage.deny[SETTINGS_KEY].add('set');
  h.act('setTheme', { theme: 'space' });
  assert.deepEqual([h.state().theme, h.state().storage], ['space', { settings: 'memory', plays: 'ok' }]);
  h.goto('complete');
  assert.equal(h.record().theme, 'space');
});

const DENIED = {
  '접근 자체가 예외': () => { throw new Error('SecurityError'); }, 'null 저장소': () => null, 'undefined 저장소': () => undefined
};
for (const [name, getStorage] of Object.entries(DENIED)) {
  scenario(`T09 저장소 접근 거부(${name})에도 완주한다`, { getStorage, memory: ['settings', 'plays'] }, (h) => {
    h.act('setTheme', { theme: 'cloud' });
    h.act('start');
    assert.equal(h.record().variant, 'A');
    h.goto('complete');
    assert.deepEqual([h.state().theme, h.record().endReason], ['cloud', 'complete']);
    h.act('restart');
    assert.equal(h.record().variant, 'B');
  });
}

scenario('T09 읽기만 거부돼도 쓰지 않는다', { memory: ['plays'] }, (h) => {
  h.goto('prepare');
  const raw = h.storage.raw(PLAYS_KEY);
  h.storage.deny[PLAYS_KEY].add('get');
  h.choose('sun');
  h.storage.deny[PLAYS_KEY].clear();
  h.listen();
  assert.equal(h.storage.raw(PLAYS_KEY), raw);
});

scenario('T09 설정은 정한 세 필드로 저장하고 다음 방문에 되살린다', {}, (h) => {
  h.act('setTheme', { theme: 'space' });
  h.act('setBgm', { on: false });
  assert.equal(h.storage.raw(SETTINGS_KEY), '{"theme":"space","bgm":false,"sfx":true}');
  h.refuse('setTheme', { theme: 'ocean' });
  h.refuse('setBgm', { on: 'yes' });
  assert.deepEqual(createHarness({ storage: h.storage }).state().settings, { theme: 'space', bgm: false, sfx: true });
  h.act('start');
  h.refuse('setTheme', { theme: 'cloud' });
  assert.deepEqual([h.state().theme, h.record().theme], ['space', 'space'], '진행 중에는 테마 고정');
});

scenario('T09 getState로 받은 상태를 바꿔도 엔진과 기록에 영향이 없다', {}, (h) => {
  h.goto('prepare', 'text');
  h.act('hint');
  const clean = JSON.stringify(h.state());
  const wreck = (value) => {
    for (const key of Object.keys(value)) {
      if (value[key] && typeof value[key] === 'object') wreck(value[key]);
      else value[key] = '망침';
    }
  };
  wreck(h.state());
  h.store.getPlays().forEach(wreck);
  assert.equal(JSON.stringify(h.state()), clean);
});

test('T09 저장소는 확정한 판의 뒤늦은 저장을 받지 않는다', () => {
  const NS = loadApp(CORE_FILES);
  const storage = createStorage();
  const store = NS.createStore({ getStorage: () => storage.api });
  store.savePlay(example());
  const raw = storage.raw(PLAYS_KEY);
  store.savePlay({ ...example(), endReason: 'left', end: null, stage: 4 });
  assert.equal(storage.raw(PLAYS_KEY), raw);
});

// ── T12 ─────────────────────────────────────────────

const GUARDIAN = /^보호자 화면/;
/** 보호자 화면의 글은 브라우저 검사가 넘긴다. 여기서는 넘기지 않으므로 그 한 줄만 남아야 한다. */
function versionErrors(NS) {
  const h = createHarness({ NS });
  h.goto('complete', 'text');
  const errors = checkVersions({ changelog: doc('CHANGELOG.md'), appVersion: NS.APP_VERSION, recordVersion: h.record().appVersion });
  assert.equal(errors.filter((e) => GUARDIAN.test(e)).length, 1);
  h.verify();
  return errors.filter((e) => !GUARDIAN.test(e));
}

test('T12 실제로 저장한 기록·앱 정의·변경 이력의 버전이 같다', () => {
  assert.deepEqual(versionErrors(loadApp(CORE_FILES)), []);
});

test('T12 앱 정의만 바꾸면 기록은 따라가고 변경 이력 불일치가 잡힌다', () => {
  const NS = loadApp(CORE_FILES);
  NS.APP_VERSION = '9.9.9';
  const errors = versionErrors(NS);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^변경 이력: 0\.1\.0/);
});

test('T12 기록이 다른 버전을 쓰면 잡힌다', () => {
  const NS = loadApp(CORE_FILES);
  const errors = checkVersions({ changelog: doc('CHANGELOG.md'), appVersion: NS.APP_VERSION, recordVersion: '0.0.9' });
  assert.ok(errors.some((e) => /^기록: 0\.0\.9/.test(e)));
});
