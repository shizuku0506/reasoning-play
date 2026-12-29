// T07: 다음·숨김·복귀·그만 확인·완료 뒤 나가기·새로고침. 회전은 엔진에 동작이 없어 화면 검사에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYS_KEY, createHarness, createStorage, scenario } from './support/fakes.mjs';

/** 진행 중의 모든 자리: [이름, 거기까지 가기, 복귀하면 다시 나올 묶음(대기 중이었다면 빈 배열)] */
const hints = (h, n) => { for (let i = 0; i < n; i += 1) { h.act('hint'); h.open(); } };
const PLACES = [
  ['시험 음성 중', (h) => { h.act('start'); h.wait(300); }, ['check']],
  ['소리 확인 대기', (h) => { h.act('start'); h.listen(); }, []],
  ['도장 권유 중', (h) => { h.act('start'); h.listen(); h.act('hearYes'); h.wait(300); }, ['stamp']],
  ['도장 대기', (h) => { h.goto('stamp'); }, []],
  ['첫 제시 중', (h) => { h.goto('stamp'); h.act('stamp'); h.wait(1600); }, ['a-plan', 'a-prepare']],
  ['답 대기', (h) => { h.goto('prepare'); }, []],
  ['다시 묻기 중', (h) => { h.goto('prepare'); h.act('ask'); h.wait(1300); }, ['ask', 'a-plan', 'a-prepare']],
  ['두 번째 오답 재안내 중', (h) => { h.goto('prepare'); h.choose('sun'); h.listen(); h.choose('sun'); h.wait(2500); }, ['retry', 'a-plan', 'a-prepare', 'offer']],
  ['힌트 1 중', (h) => { h.goto('prepare'); h.act('hint'); h.wait(300); }, ['a-plan', 'a-prepare']],
  ['힌트 5 중', (h) => { h.goto('prepare'); hints(h, 4); h.act('hint'); h.wait(300); }, ['a-prepare-model']],
  ['힌트 4 뒤 대기', (h) => { h.goto('recall'); hints(h, 4); }, []],
  ['성공 반응 중', (h) => { h.goto('recall'); h.choose('rainbow'); h.wait(300); }, ['a-recall-ok']],
  ['성공 반응 뒤', (h) => { h.goto('recall'); h.solve(); }, []],
  ['종소리 중', (h) => { h.goto('recall'); h.solve(); h.act('next'); h.wait(1300); }, ['a-gap', 'bell', 'gap-end', 'lost']],
  ['요청 대기', (h) => { h.goto('gate'); }, []],
  ['첫 요청 중', (h) => { h.goto('gate'); h.act('ask'); h.wait(300); }, ['ask', 'a-full']],
  ['위치 질문 중', (h) => { h.goto('repair'); h.solve(); h.act('next'); h.wait(300); }, ['place']],
  ['위치 대기', (h) => { h.goto('finish'); }, []],
  ['글: 답 대기', (h) => { h.goto('prepare', 'text'); hints(h, 3); }, []],
  ['글: 안내 면', (h) => { h.goto('prepare', 'text'); h.choose('sun'); }, []],
  ['글: 요청 대기', (h) => { h.goto('gate', 'text'); }, []],
  ['글: 반응', (h) => { h.goto('prepare', 'text'); h.solve(); }, []]
];
/** 창·저장 시각·말하는 자세를 뺀 진행. 복귀와 취소 뒤에 같아야 한다. */
const progress = (h) => {
  const { epoch, overlay, speaking, bell, can, ...state } = h.state();
  const { updated, ...record } = h.record();
  return JSON.stringify([{
    ...state, options: state.options && state.options.slots, positions: null, scene: { ...state.scene, teacher: null }
  }, record]);
};
const ending = (h) => JSON.stringify([h.state().phase, h.text(), h.state().options, h.state().scene, h.state().can]);

for (const [name, go, bundle] of PLACES) {
  scenario(`T07 숨김 → 복귀 · ${name}`, {}, (h) => {
    go(h);
    const before = progress(h);
    h.send('hidden');
    h.send('hidden'); // visibilitychange와 pagehide가 함께 와도 창은 하나
    assert.deepEqual([h.state().overlay, h.lab.busy(), h.clock.appTimers()], ['resume', false, 0]);
    const saved = h.record();
    assert.deepEqual([saved.endReason, saved.end], ['left', null], '숨김은 이탈로 확정하지 않는다');
    h.wait(600000);
    h.send('visible');
    h.wait(600000);
    assert.deepEqual([h.state().overlay, h.lab.busy()], ['resume', false], '계속을 누르기 전에는 무음');
    for (const type of ['stamp', 'ask', 'hint', 'next', 'showOptions', 'hearYes', 'toText', 'start']) h.refuse(type);
    h.refuse('choose', { id: 'pencils' });
    h.refuse('place', { position: 'top-left' });
    assert.equal(progress(h), before);
    assert.deepEqual(h.sounds(() => {
      h.act('resume');
      assert.equal(h.state().overlay, null, '한 번에 닫힌다');
      h.refuse('resume');
      if (!bundle.length) assert.equal(progress(h), before);
      h.listen();
    }), bundle);
  });

  scenario(`T07 그만 확인 → 계속하기 · ${name}`, {}, (h) => {
    const twin = createHarness();
    go(twin);
    twin.listen();
    go(h);
    const before = progress(h);
    h.act('quit');
    h.refuse('quit');
    assert.deepEqual([h.state().overlay, h.lab.busy(), h.clock.appTimers()], ['quit', false, 0]);
    h.wait(60000);
    assert.equal(progress(h), before);
    assert.equal(h.record().endReason, 'left');
    assert.deepEqual(h.sounds(() => { h.act('quitCancel'); h.listen(); }), bundle);
    assert.equal(ending(h), ending(twin), '중단이 없던 판과 같은 상태로 이어진다');
  });

  scenario(`T07 그만 확인 → 끝내기 · ${name}`, {}, (h) => {
    go(h);
    const { stage } = h.record();
    h.act('quit');
    h.wait(1000);
    h.act('quitConfirm');
    h.refuse('quitConfirm');
    const rec = h.record();
    assert.deepEqual([rec.endReason, rec.end, rec.stage, rec.placement], ['quit', h.clock.now(), stage, null]);
    assert.deepEqual([h.state().screen, h.state().overlay], ['ended', null]);
    const raw = h.storage.raw(PLAYS_KEY);
    for (const type of ['hidden', 'visible', 'taskDown', 'quit', 'resume', 'restart', 'toText']) h.send(type);
    h.wait(60000);
    assert.equal(h.storage.raw(PLAYS_KEY), raw, '끝낸 판에는 다시 쓰지 않는다');
    assert.equal(h.lab.busy() || h.lab.musicOn(), false);
    h.act('home');
    assert.equal(h.state().screen, 'home');
  });
}

scenario('T07 성공 대사 중 다음: 남은 소리를 멈추고 한 번만 넘어간다', { files: { 'a-prepare-ok': { ms: 9000 } } }, (h) => {
  h.goto('prepare');
  h.choose('pencils');
  h.wait(500);
  assert.deepEqual(h.lab.playing(), ['a-prepare-ok']);
  h.act('next');
  assert.deepEqual(h.lab.playing(), ['a-recall']);
  assert.equal(h.record().steps.length, 2);
  assert.equal(h.state().scene.desk, null, '지난 정답을 치운다');
  h.listen();
  assert.equal(h.state().step.id, 'recall');
});

scenario('T07 겹친 창은 아래 창으로 하나씩 돌아간다', {}, (h) => {
  h.goto('prepare');
  h.lab.set('ask', { how: 'missing' });
  h.act('ask');
  h.listen();
  const top = () => h.state().overlay;
  assert.equal(top(), 'audioError');
  h.send('hidden');
  assert.equal(top(), 'resume');
  h.act('quit');
  assert.equal(top(), 'quit');
  h.act('quitCancel');
  assert.equal(top(), 'resume');
  h.act('resume');
  assert.equal(top(), 'audioError');
  h.act('quit');
  h.send('hidden');
  assert.equal(top(), 'resume', '그만 확인 중에 가려져도 복귀부터');
  h.act('resume');
  assert.equal(top(), 'quit');
  h.act('quitCancel');
  assert.equal(top(), 'audioError');
  assert.deepEqual([h.record().audioErrors, h.step().asks], [1, 1]);
  h.lab.heal();
  assert.deepEqual(h.sounds(() => { h.act('retryAudio'); h.listen(); }), ['ask', 'a-plan', 'a-prepare']);
  assert.deepEqual([top(), h.state().phase], [null, 'answer']);
});

scenario('T07 복귀 창에서 그만하기를 취소하고 계속하면 같은 묶음으로 돌아간다', {}, (h) => {
  h.goto('stamp');
  h.act('stamp');
  h.wait(300);
  h.send('hidden');
  h.act('quit');
  h.send('hidden');
  h.wait(10000);
  assert.equal(h.lab.busy(), false);
  for (let i = 0; h.state().overlay; i += 1) {
    assert.ok(i < 5);
    h.act(h.state().overlay === 'quit' ? 'quitCancel' : 'resume');
  }
  h.listen();
  assert.equal(h.state().phase, 'answer');
  assert.equal(h.step().attempts, 0);
});

for (const [name, wait] of [['완료 대사 중', false], ['완료 대사 뒤', true]]) {
  scenario(`T07 ${name} 숨김·그만하기는 완료 기록을 바꾸지 않는다`, {}, (h) => {
    h.goto('finish');
    h.act('place', { position: 'bottom-right' });
    if (wait) h.listen(); else h.wait(500);
    const raw = h.storage.raw(PLAYS_KEY);
    const [{ endReason, end, updated }] = h.storage.plays();
    assert.deepEqual([endReason, end], ['complete', updated]);
    h.send('hidden');
    h.wait(60000);
    h.send('visible');
    h.wait(60000);
    assert.deepEqual([h.state().screen, h.state().overlay, h.lab.busy(), h.lab.musicOn()], ['complete', null, false, false], '돌아와도 저절로 소리 내지 않는다');
    assert.deepEqual(h.state().scene.paper, { stamp: true, drawing: 'rainbow', sticker: 'star', placement: 'bottom-right' });
    h.act('quit');
    assert.deepEqual([h.state().screen, h.state().overlay], ['ended', null], '확인 없이 바로 종료');
    h.refuse('place', { position: 'top-left' });
    h.act('home');
    assert.equal(h.storage.raw(PLAYS_KEY), raw);
  });
}

for (const place of ['home', 'ended']) {
  scenario(`T07 ${place} 화면은 복귀해도 새 판이나 소리가 없다`, {}, (h) => {
    if (place === 'ended') { h.goto('complete'); h.act('quit'); } else h.act('gesture');
    const count = h.storage.raw(PLAYS_KEY);
    h.send('hidden');
    assert.equal(h.lab.musicOn(), false);
    h.send('visible');
    h.wait(60000);
    assert.deepEqual([h.state().screen, h.state().overlay, h.lab.busy() || h.lab.musicOn()], [place, null, false]);
    assert.equal(h.storage.raw(PLAYS_KEY), count);
  });
}

test('T07 새로고침: 남은 중간 기록은 이탈로 두고 홈에서 새 판을 시작한다', () => {
  const storage = createStorage();
  const first = createHarness({ storage });
  first.goto('recall');
  first.choose('sun');
  first.wait(200);
  first.send('hidden');
  first.verify();
  const left = first.record();
  assert.deepEqual([left.endReason, left.end, left.stage], ['left', null, 3]);

  const raw = storage.raw(PLAYS_KEY);
  const second = createHarness({ storage });
  assert.deepEqual([second.state().screen, second.state().overlay, second.lab.elements.length], ['home', null, 0]);
  assert.equal(storage.raw(PLAYS_KEY), raw, '여는 것만으로는 쓰지 않는다');
  second.goto('complete');
  assert.deepEqual(storage.plays().map((p) => [p.variant, p.endReason]), [['A', 'complete'], ['A', 'left']], '이탈은 변형을 쓰지 않는다');
  assert.deepEqual(storage.plays()[1], left, '이전 판은 그대로');
  second.verify();
  const third = createHarness({ storage });
  third.act('start');
  assert.equal(third.record().variant, 'B', '새 문서에서도 최근 완료판의 반대');
  third.verify();
});

scenario('T07 창 동작의 중복 수신은 한 번만 반영한다', {}, (h) => {
  h.act('start');
  h.refuse('start');
  h.listen();
  h.act('hearYes');
  h.refuse('hearYes');
  h.goto('complete');
  const plays = h.storage.plays().length;
  h.act('restart');
  h.refuse('restart');
  h.refuse('home');
  assert.equal(h.storage.plays().length, plays + 1);
});
