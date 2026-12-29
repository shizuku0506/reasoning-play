// T06: 음성 실패와 시간 경계, 늦은 이벤트, 배경음·효과음 규칙. 모의 재생이며 실제 오디오 검증이 아니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './support/load.mjs';
import { CORE_FILES, createClock, createHarness, createStorage, randomFrom, scenario } from './support/fakes.mjs';

const line = (h, id) => h.episode.lines[id].text;
const ERROR_CHOICES = ['quit', 'retryAudio', 'textFromError'];

function assertErrorWindow(h, count = 1) {
  const state = h.state();
  assert.equal(state.overlay, 'audioError');
  assert.deepEqual(ERROR_CHOICES.filter((type) => state.can[type]), ERROR_CHOICES);
  assert.deepEqual([state.can.choose, state.can.hint, state.can.ask, state.can.next, state.can.stamp, state.can.place], Array(6).fill(false));
  assert.equal(h.record().audioErrors, count);
  assert.equal(h.lab.busy(), false);
  assert.equal(h.clock.appTimers(), 0);
}

// ── 시간 경계 ────────────────────────────────────────

for (const how of ['reject', 'missing', 'throw']) {
  scenario(`T06 ${{ reject: '재생 거부', missing: '404', throw: 'play() 예외' }[how]}는 기다리지 않고 오류 창`, { files: { check: { how } } }, (h) => {
    h.act('start');
    h.wait(0);
    assertErrorWindow(h);
  });
}

scenario('T06 시작 4초: 3999ms까지 기다리고 4000ms에 오류', { files: { check: { how: 'silent' } } }, (h) => {
  h.act('start');
  h.wait(3999);
  assert.equal(h.state().overlay, null);
  h.wait(1);
  assertErrorWindow(h);
});

scenario('T06 3999ms에 시작한 음성은 정상', { files: { check: { delay: 3999 } } }, (h) => {
  h.act('start');
  h.listen();
  assert.deepEqual([h.state().phase, h.state().overlay, h.record().audioErrors], ['ready', null, 0]);
});

for (const ms of [0, 1000]) {
  scenario(`T06 정체 3초: ${ms}ms까지 나온 뒤 2999ms는 기다리고 3000ms에 오류`, { files: { check: { how: 'stall', ms: ms || 1 } } }, (h) => {
    h.act('start');
    h.wait(20 + (ms && ms - 200)); // 시작 지연 20ms, 마지막으로 진행을 알린 때
    h.wait(2999);
    assert.equal(h.state().overlay, null);
    h.wait(1);
    assertErrorWindow(h);
  });
}

scenario('T06 길이 15초: 시작 뒤 14999ms까지 두고 15000ms에 오류', { files: { check: { how: 'endless' } } }, (h) => {
  h.act('start');
  h.wait(20 + 14999);
  assert.equal(h.state().overlay, null);
  h.wait(1);
  assertErrorWindow(h);
});

scenario('T06 14.9초 음성은 끝까지 재생된다', { files: { check: { ms: 14900 } } }, (h) => {
  h.act('start');
  h.listen();
  assert.deepEqual([h.state().phase, h.record().audioErrors], ['ready', 0]);
});

scenario('T06 약속 객체를 주지 않는 옛 브라우저에서도 진행한다', { files: { check: { how: 'legacy' } } }, (h) => {
  h.begin();
  assert.equal(h.state().phase, 'ready');
});

scenario('T06 아이의 대기에는 시간제한이 없다', {}, (h) => {
  const still = (where) => {
    const before = JSON.stringify([h.state(), h.record(), h.lab.log.length]);
    assert.equal(h.clock.appTimers(), 0, `${where}: 남은 타이머`);
    h.wait(3600000);
    assert.equal(JSON.stringify([h.state(), h.record(), h.lab.log.length]), before, where);
  };
  h.act('start');
  h.listen();
  still('소리 확인');
  h.act('hearYes');
  h.listen();
  still('도장');
  for (const step of ['prepare', 'recall', 'repair']) {
    if (step === 'repair') { h.listen(); still('요청 대기'); }
    h.open();
    still(step);
    h.choose(h.wrong());
    h.listen();
    still(`${step} 오답 뒤`);
    h.solve();
    still(`${step} 반응 뒤`);
    h.act('next');
  }
  h.listen();
  still('위치');
});

// ── 복구 ────────────────────────────────────────────

/** 필수 음성이 나오는 모든 자리: [이름, 실패할 파일, 거기까지 가기, 다시 재생할 묶음, 글로 계속한 뒤의 화면·단계·글] */
const REQUIRED = [
  ['시험 음성', 'check', (h) => h.act('start'), ['check'], 'stamp/ready', (h) => ['이제 글로 볼 수 있어.', line(h, 'stamp')]],
  ['지시', 'a-plan', (h) => { h.goto('stamp'); h.act('stamp'); }, ['a-plan', 'a-prepare'], 'question/answer', (h) => [line(h, 'a-plan'), line(h, 'a-prepare')]],
  ['2단계 질문', 'a-prepare', (h) => { h.goto('stamp'); h.act('stamp'); }, ['a-plan', 'a-prepare'], 'question/answer', (h) => [line(h, 'a-plan'), line(h, 'a-prepare')]],
  ['3단계 질문', 'a-recall', (h) => { h.goto('prepare'); h.solve(); h.act('next'); }, ['a-recall'], 'question/answer', (h) => [line(h, 'a-recall')]],
  ['종소리 앞', 'a-gap', (h) => { h.goto('recall'); h.solve(); h.act('next'); }, ['a-gap', 'bell', 'gap-end', 'lost'], 'question/askGate', () => ['무지개 옆에 [딩동!] 스티커를 붙여 주세요.', '어떤 스티커지? 선생님께 다시 물어보자.']],
  ['종소리 뒤 반응', 'lost', (h) => { h.goto('recall'); h.solve(); h.act('next'); }, ['a-gap', 'bell', 'gap-end', 'lost'], 'question/askGate', () => ['무지개 옆에 [딩동!] 스티커를 붙여 주세요.', '어떤 스티커지? 선생님께 다시 물어보자.']],
  ['첫 요청', 'a-full', (h) => { h.goto('gate'); h.act('ask'); }, ['ask', 'a-full'], 'question/guide', (h) => [line(h, 'ask'), line(h, 'a-full')]],
  ['자발 요청', 'ask', (h) => { h.goto('prepare'); h.act('ask'); }, ['ask', 'a-plan', 'a-prepare'], 'question/guide', (h) => [line(h, 'ask'), line(h, 'a-plan'), line(h, 'a-prepare')]],
  ['오답 재안내', 'retry', (h) => { h.goto('prepare'); h.choose(h.wrong()); }, ['retry', 'a-plan', 'a-prepare'], 'question/guide', (h) => ['어라? 다시 읽어 보자.', line(h, 'a-plan'), line(h, 'a-prepare')]],
  ['쉬운 말', 'a-prepare-easy', (h) => { h.goto('prepare'); h.act('hint'); h.listen(); h.act('hint'); }, ['a-prepare-easy'], 'question/guide', (h) => [line(h, 'a-prepare-easy')]],
  ['모범 답', 'a-prepare-model', (h) => { h.goto('prepare'); for (let i = 0; i < 5; i += 1) { h.act('hint'); if (i < 4) h.listen(); } }, ['a-prepare-model'], 'question/guide', (h) => [line(h, 'a-prepare-model')]],
  ['위치 질문', 'place', (h) => { h.goto('repair'); h.solve(); h.act('next'); }, ['place'], 'finish/ready', (h) => [line(h, 'place')]]
];

const counts = (rec) => (rec ? [rec.asks, rec.guidedAsks, rec.autoReplays, rec.attempts, rec.order] : null);

for (const [name, file, go, bundle, after, text] of REQUIRED) {
  scenario(`T06 ${name} 실패 → 몇 번이고 다시 재생 → 묶음 처음부터`, { files: { [file]: { how: 'missing' } } }, (h) => {
    go(h);
    const rec = counts(h.step());
    h.listen();
    assertErrorWindow(h);
    for (let i = 2; i <= 5; i += 1) {
      h.act('retryAudio');
      h.listen();
      assertErrorWindow(h, i);
    }
    h.lab.heal();
    assert.deepEqual(h.sounds(() => { h.act('retryAudio'); h.listen(); }), bundle);
    assert.deepEqual([h.state().overlay, h.record().mode, h.record().audioErrors], [null, h.record().stage === 1 ? 'pending' : 'audio', 5]);
    if (rec) assert.deepEqual(counts(h.step()).slice(0, 4), rec.slice(0, 4), '재시도는 요청·재안내·시도로 세지 않는다');
  });

  scenario(`T06 ${name} 실패 → 글로 계속`, { files: { [file]: { how: 'reject' } } }, (h) => {
    go(h);
    const rec = counts(h.step());
    h.listen();
    assertErrorWindow(h);
    const quiet = h.lab.log.length;
    h.act('textFromError');
    assert.equal(`${h.state().screen}/${h.state().phase}`, after);
    assert.deepEqual(h.text(), text(h));
    const play = h.record();
    assert.deepEqual([play.mode, play.textReason, play.soundCheck], ['text', 'error', file === 'check' ? 'error' : 'yes']);
    if (rec) assert.deepEqual(counts(h.step()).slice(0, 4), rec.slice(0, 4));
    if (h.state().screen === 'question') assert.equal(h.step().modeEnd, 'text');
    // 끝까지 글로 완주하고 소리는 더 나지 않는다.
    while (h.state().screen !== 'finish') {
      h.solve();
      h.act('next');
    }
    h.act('place', { position: 'top-right' });
    assert.equal(h.record().endReason, 'complete');
    assert.equal(h.lab.log.length, quiet);
    assert.equal(h.lab.musicOn(), false, '완료 화면에서도 배경음 없음');
    h.act('home');
    assert.equal(h.lab.musicOn(), true, '홈에서는 설정대로');
  });

  scenario(`T06 ${name} 실패 → 그만`, { files: { [file]: { how: 'silent' } } }, (h) => {
    go(h);
    h.listen();
    h.act('quit');
    assert.equal(h.state().overlay, 'quit');
    h.act('quitCancel');
    assertErrorWindow(h);
    h.act('quit');
    h.act('quitConfirm');
    assert.deepEqual([h.state().screen, h.record().endReason, h.record().audioErrors], ['ended', 'quit', 1]);
  });
}

scenario('T06 도장 권유 대사 실패도 복구한다', {}, (h) => {
  // 대사 stamp와 효과음 stamp는 파일명이 같아 따로 본다.
  h.act('start');
  h.listen();
  h.lab.set('stamp', { how: 'missing' });
  h.act('hearYes');
  h.wait(0);
  assertErrorWindow(h);
  h.act('textFromError');
  assert.deepEqual([h.state().screen, h.state().phase, h.text()], ['stamp', 'ready', [line(h, 'stamp')]]);
});

scenario('T06 시험 음성 오류 뒤 재시도에 성공하면 듣기로 갈 수 있다', { files: { check: { how: 'reject' } } }, (h) => {
  h.act('start');
  h.wait(0);
  h.lab.heal();
  h.act('retryAudio');
  h.listen();
  h.act('hearYes');
  const play = h.record();
  assert.deepEqual([play.soundCheck, play.mode, play.textReason, play.audioErrors], ['yes', 'audio', null, 1]);
});

// ── 힌트와 오류 ──────────────────────────────────────

scenario('T06 들리기 전에 실패한 힌트는 단계를 올리지 않는다', {}, (h) => {
  h.goto('prepare');
  h.lab.set('a-plan', { how: 'silent' });
  h.act('hint');
  h.listen();
  assertErrorWindow(h);
  assert.equal(h.step().help, 0);
  h.act('retryAudio');
  h.listen();
  assert.equal(h.step().help, 0, '실패를 되풀이해도 0');
  h.lab.heal();
  h.act('retryAudio');
  h.listen();
  assert.deepEqual([h.step().help, h.state().help.level, h.record().audioErrors], [1, 1, 2]);
});

scenario('T06 힌트 1 음성 오류는 같은 도움의 글로 대신한다', {}, (h) => {
  h.goto('prepare');
  h.lab.set('a-plan', { how: 'missing' });
  h.act('hint');
  h.listen();
  h.act('textFromError');
  assert.deepEqual([h.step().help, h.state().phase], [1, 'answer']);
  assert.deepEqual(h.text(), ['오늘은 색연필로 / 무지개를 그릴 거예요.', line(h, 'a-prepare')]);
});

for (const level of [1, 2, 3, 5]) {
  for (const at of [5, 300]) {
    scenario(`T06 힌트 ${level} 재생 ${at}ms에 글로 전환해도 두 단계 오르지 않는다`, {}, (h) => {
      h.goto('prepare');
      h.choose('sun');
      h.listen();
      const tries = JSON.stringify(h.step().tries);
      const { order } = h.step();
      for (let i = 1; i < level; i += 1) { h.act('hint'); h.listen(); }
      h.act('hint');
      h.wait(at);
      h.act('toText');
      assert.equal(h.step().help, level);
      if (h.state().phase === 'guide') h.act('showOptions');
      assert.equal(h.state().phase, 'answer');
      const { order: after, tries: kept, modeEnd } = h.step();
      assert.deepEqual([after, JSON.stringify(kept), modeEnd, h.record().mode], [order, tries, 'text', 'text']);
      h.wait(60000);
      assert.equal(h.step().help, level);
      h.solve();
      assert.deepEqual(h.step().tries.map((t) => [t.mode, t.help]), [['audio', 0], ['text', level]]);
    });
  }
}

scenario('T06 들리기 전에 그만두면 힌트로 세지 않는다', {}, (h) => {
  h.goto('prepare');
  h.act('hint');
  h.wait(5);
  h.act('quit');
  h.act('quitConfirm');
  assert.equal(h.step().help, 0);
});

// ── 늦은 이벤트 ──────────────────────────────────────

scenario('T06 이전 재생의 늦은 종료·실패가 다음 대사를 건너뛰거나 오류를 내지 않는다', {}, (h) => {
  h.goto('stamp');
  h.act('stamp');
  h.wait(300);
  const voice = h.lab.voice();
  assert.deepEqual(h.lab.playing(), ['a-plan']);
  for (const type of ['ended', 'error']) voice.emit(type); // 새 파일의 ended·error 값은 그대로인 늦은 이벤트
  assert.deepEqual([h.lab.playing(), h.state().phase, h.state().overlay], [['a-plan'], 'presenting', null]);
  h.act('quit');
  for (const type of ['ended', 'error', 'playing', 'timeupdate']) voice.emit(type);
  h.wait(60000);
  assert.deepEqual([h.state().overlay, h.state().phase, h.lab.busy()], ['quit', 'presenting', false]);
  h.act('quitCancel');
  h.listen();
  assert.deepEqual([h.state().phase, h.record().audioErrors], ['answer', 0]);
});

scenario('T06 성공 반응을 건너뛴 뒤의 늦은 종료는 다음 단계에 영향이 없다', { files: { 'a-prepare-ok': { ms: 5000 } } }, (h) => {
  h.goto('prepare');
  h.choose('pencils');
  h.wait(500);
  const voice = h.lab.voice();
  const names = h.sounds(() => {
    h.act('next');
    voice.emit('ended');
    voice.emit('error');
    h.wait(0);
  });
  assert.deepEqual([names, h.state().phase], [['a-recall'], 'presenting']);
  h.listen();
  assert.deepEqual([h.state().phase, h.record().audioErrors], ['answer', 0]);
});

test('T06 재생기가 취소한 재생의 알림을 뒤늦게 보내도 엔진이 버린다', () => {
  const NS = loadApp(CORE_FILES);
  const calls = [];
  const player = { play: (item, on) => calls.push(on), stop() {}, playMusic() {}, stopMusic() {} };
  const storage = createStorage();
  const game = NS.createGame({
    episode: NS.episodes['art-class'], appId: NS.APP_ID, appVersion: NS.APP_VERSION, player,
    store: NS.createStore({ getStorage: () => storage.api }), clock: createClock().app, random: Math.random, uuid: () => 'test'
  });
  const send = (type) => game.dispatch({ type, epoch: game.getState().epoch });
  send('start');
  send('hidden');
  const before = JSON.stringify([game.getState(), storage.plays()]);
  for (const how of ['onStart', 'onEnd', 'onFail']) calls[0][how]();
  assert.equal(JSON.stringify([game.getState(), storage.plays()]), before);
  send('resume');
  calls[0].onEnd();
  assert.equal(game.getState().phase, 'playing');
  calls[1].onStart();
  calls[1].onEnd();
  assert.equal(game.getState().phase, 'ready');
});

scenario('T06 취소·숨김은 음성 오류로 세지 않는다', { files: { check: { how: 'silent' } } }, (h) => {
  h.act('start');
  h.wait(3000);
  h.send('hidden');
  h.wait(60000);
  assert.deepEqual([h.state().overlay, h.record().audioErrors], ['resume', 0]);
  h.act('resume');
  h.wait(3999);
  assert.equal(h.state().overlay, null, '복귀 뒤 4초를 새로 센다');
  h.wait(1);
  assertErrorWindow(h);
});

// ── 반응 대사와 장식음 ───────────────────────────────

for (const how of ['missing', 'silent', 'stall']) {
  scenario(`T06 성공·완료 반응 음성 실패(${how})는 글로 보여 주고 이동을 막지 않는다`, {
    files: { 'a-prepare-ok': { how, ms: 300 }, 'top-left': { how, ms: 300 } }
  }, (h) => {
    h.goto('prepare');
    h.choose('pencils');
    assert.equal(h.state().can.next, true, '끝까지 듣지 않아도 다음');
    h.listen();
    assert.deepEqual([h.state().overlay, h.state().phase, h.text()], [null, 'reaction', [line(h, 'a-prepare-ok')]]);
    assert.equal(h.record().mode, 'audio', '모드는 듣기 그대로');
    h.act('next');
    h.listen();
    assert.deepEqual(h.text(), []);
    h.solve();
    h.act('next');
    h.solve();
    h.act('next');
    h.listen();
    h.act('place', { position: 'top-left' });
    h.listen();
    assert.deepEqual([h.state().screen, h.state().overlay, h.text()], ['complete', null, [line(h, 'top-left')]]);
    assert.deepEqual([h.state().can.restart, h.state().can.home, h.state().can.quit], [true, true, true]);
    assert.equal(h.record().endReason, 'complete');
  });
}

scenario('T06 제안·정답 반응 음성의 실패는 세되 막지 않고, 확정한 판에는 쓰지 않는다', {
  files: { offer: { how: 'missing' }, 'a-prepare-ok': { how: 'missing' }, 'top-left': { how: 'missing' } }
}, (h) => {
  h.goto('prepare');
  for (let i = 0; i < 2; i += 1) { h.choose(h.wrong()); h.listen(); }
  assert.deepEqual([h.state().phase, h.state().overlay, h.state().help.offered, h.record().audioErrors], ['answer', null, true, 1]);
  h.solve();
  assert.deepEqual([h.state().phase, h.state().overlay, h.record().audioErrors], ['reaction', null, 2]);
  h.act('next');
  h.goto('complete');
  assert.deepEqual([h.state().screen, h.state().overlay, h.record().audioErrors], ['complete', null, 2]);
});

for (const how of ['missing', 'reject', 'throw', 'silent', 'endless']) {
  scenario(`T06 장식음 실패(${how})는 조용히 넘어간다`, { files: { stick: { how } } }, (h) => {
    h.goto('finish');
    const at = h.clock.now();
    h.act('place', { position: 'bottom-left' });
    h.listen();
    const [effect, voice] = h.lab.log.slice(-2);
    assert.deepEqual([effect.name, voice.name], ['stick', 'bottom-left']);
    assert.ok(voice.at - at <= 500, `장식음이 대사를 ${voice.at - at}ms 늦춤`);
    assert.deepEqual([h.state().overlay, h.record().audioErrors], [null, 0]);
  });
}

scenario('T06 장식음은 파일이 길어도 250ms 안에 끝낸다', { files: { stick: { how: 'endless' } } }, (h) => {
  h.goto('finish');
  h.act('place', { position: 'bottom-left' });
  h.listen();
  const [effect, voice] = h.lab.log.slice(-2);
  assert.ok(voice.at - effect.started <= 250, `${voice.at - effect.started}ms 동안 남`);
});

scenario('T06 도장 소리가 응답하지 않으면 250ms 안에 생략한다', {}, (h) => {
  h.goto('stamp');
  h.lab.set('stamp', { how: 'silent' });
  const at = h.clock.now();
  h.act('stamp');
  h.listen();
  assert.equal(h.lab.log.find((x) => x.name === 'a-plan').at - at, 250);
  assert.equal(h.record().audioErrors, 0);
});

const bellTimeline = (h) => {
  const bells = [];
  h.game.subscribe((s) => {
    if (s.bell !== bells.at(-1)?.[1]) bells.push([h.clock.now(), s.bell]);
  });
  h.goto('recall');
  h.solve();
  bells.length = 0;
  h.act('next');
  h.listen();
  return bells;
};

scenario('T06 종 파일이 있으면 소리와 종 표시가 함께 나온다', {}, (h) => {
  const shown = bellTimeline(h).map(([, how]) => how).filter(Boolean);
  assert.deepEqual(shown, ['sound']);
  const [gap, bell, end] = ['a-gap', 'bell', 'gap-end'].map((name) => h.lab.log.find((x) => x.name === name));
  assert.ok(gap.ended <= bell.started && bell.ended <= end.started, '대사와 종이 겹치지 않는다');
});

for (const [name, files, sfx] of [['효과음 끔', {}, false], ['파일 누락', { bell: { how: 'missing' } }, true], ['재생 거부', { bell: { how: 'reject' } }, true]]) {
  scenario(`T06 ${name}: 종 표시를 0.8초 보이고 이어 간다`, { files }, (h) => {
    h.act('setSfx', { on: sfx });
    const bells = bellTimeline(h);
    const from = bells.find(([, how]) => how === 'visual')[0];
    const to = bells.find(([at, how]) => at >= from && how === null)[0];
    assert.equal(to - from, 800);
    assert.equal(h.lab.log.find((x) => x.name === 'gap-end').at, to);
    assert.deepEqual([h.state().phase, h.record().audioErrors], ['askGate', 0]);
    assert.equal(h.lab.log.some((x) => x.path.includes('/sfx/') && x.name !== 'bell'), sfx, '효과음을 끄면 도장 소리도 없다');
  });
}

// ── 배경음악 ─────────────────────────────────────────

scenario('T06 배경음은 첫 탭 전과 놀이 중에 없고, 홈의 탭 뒤와 완료 대사 뒤에만 난다', {}, (h) => {
  h.send('visible');
  assert.equal(h.lab.elements.length, 0, '조작 전에는 무음');
  h.act('gesture');
  assert.equal(h.lab.musicOn(), true);
  assert.equal(h.lab.music().loop, true);
  h.act('setBgm', { on: false });
  assert.equal(h.lab.musicOn(), false);
  h.act('setBgm', { on: true });
  assert.equal(h.lab.musicOn(), true);
  const during = [];
  h.game.subscribe((s) => { if (h.lab.musicOn()) during.push(`${s.screen}/${s.phase}`); });
  h.goto('finish');
  h.act('place', { position: 'top-left' });
  assert.equal(h.lab.musicOn(), false, '완료 대사 중');
  h.refuse('gesture');
  assert.deepEqual(during, []);
  h.listen();
  assert.equal(h.lab.musicOn(), true);
  h.act('restart');
  assert.equal(h.lab.musicOn(), false);
  h.listen();
  h.act('quit');
  h.act('quitConfirm');
  assert.equal(h.lab.musicOn(), false, '종료 화면');
});

scenario('T06 배경음 실패는 알리지 않고 다음 허용된 탭에서 다시 시도한다', { files: { 'art-room': { how: 'reject' } } }, (h) => {
  h.act('gesture');
  h.wait(10);
  assert.deepEqual([h.lab.musicOn(), h.state().overlay], [false, null]);
  h.lab.set('art-room', { how: 'missing' });
  h.act('setTheme', { theme: 'cloud' });
  h.wait(10);
  assert.equal(h.state().overlay, null);
  h.lab.heal();
  h.act('gesture');
  h.wait(50);
  assert.equal(h.lab.musicOn(), true);
});

scenario('T06 배경음을 끄면 어디에서도 나지 않는다', {}, (h) => {
  h.act('setBgm', { on: false });
  h.refuse('gesture');
  h.goto('complete');
  h.act('home');
  assert.equal(h.lab.music(), undefined);
});

test('T06 대사·효과음은 요소 하나로 차례로 재생한다', () => {
  const h = createHarness();
  h.goto('complete');
  assert.equal(h.lab.elements.length, 2, '음성 하나와 음악 하나');
  for (let i = 1; i < h.lab.log.length; i += 1) {
    const [before, now] = [h.lab.log[i - 1], h.lab.log[i]];
    assert.ok(before.ended <= now.started, `${before.name}과 ${now.name}이 겹침`);
  }
  h.verify();
});

// ── 무작위 조작 ───────────────────────────────────────

test('T06·T07 음성 실패·숨김·연타를 무작위로 섞어도 막히지 않고 기록이 어긋나지 않는다', () => {
  const FILES = ['check', 'a-plan', 'a-prepare', 'a-recall', 'a-gap', 'bell', 'lost', 'ask', 'a-full', 'retry', 'offer', 'place', 'stick', 'a-prepare-ok', 'b-plan', 'b-full', 'b-repair-model'];
  const FAULTS = ['reject', 'missing', 'throw', 'silent', 'stall', 'endless', 'legacy'];
  const MOVES = [
    'start', 'hearYes', 'hearAgain', 'toText', 'stamp', 'ask', 'hint', 'hint', 'showOptions', 'next', 'quit', 'quitCancel', 'quitConfirm',
    'resume', 'retryAudio', 'textFromError', 'restart', 'home', 'hidden', 'visible', 'taskDown', 'gesture'
  ];
  const ways = ['hearYes', 'stamp', 'ask', 'choose', 'showOptions', 'next', 'place', 'restart', 'home', 'start', 'resume', 'quitCancel', 'retryAudio'];
  const reached = {};
  for (let seed = 1; seed <= 150; seed += 1) {
    const random = randomFrom(seed);
    const any = (list) => list[Math.floor(random() * list.length)];
    const h = createHarness({ seed });
    let old = 0;
    for (let i = 0; i < 160; i += 1) {
      const state = h.state();
      const { epoch } = state;
      const stale = random() < 0.1 ? { epoch: old } : {};
      const roll = random();
      if (roll < 0.06) h.lab.set(any(FILES), { how: any(FAULTS) });
      else if (roll < 0.12) h.lab.heal();
      else if (roll < 0.45) h.wait(any([0, 10, 250, 900, 3000, 16000]));
      else if (roll < 0.65 && state.options) h.send('choose', { id: any([...state.options.slots.map((s) => s.id), h.answer()]), ...stale });
      else if (roll < 0.7 && state.positions) h.send('place', { position: any(state.positions.items).id, ...stale });
      else {
        // 그만 확정과 홈은 드물게 해서 뒤 단계까지 간다.
        const open = ways.filter((type) => state.can[type] && !['choose', 'place'].includes(type));
        const move = random() < 0.5 && open.length ? any(open) : any(MOVES);
        if (!['quitConfirm', 'home'].includes(move) || random() < 0.1) h.send(move, stale);
      }
      old = epoch;
      const now = h.state();
      reached[`${now.screen}/${now.phase}/${now.overlay}`] = true;
      if (!h.lab.busy() && !h.clock.appTimers()) assert.ok(ways.some((type) => now.can[type]), `판 ${seed}: ${now.screen}/${now.phase}에서 막힘`);
    }
    // 어디서 멈췄든 소리가 돌아오면 끝까지 갈 수 있다.
    h.lab.heal();
    while (h.listen().overlay) h.act({ resume: 'resume', quit: 'quitCancel', audioError: 'retryAudio' }[h.state().overlay]);
    if (h.state().screen === 'ended') h.act('home');
    if (h.state().screen === 'complete') h.act('restart');
    h.goto('complete');
    assert.equal(h.record().endReason, 'complete');
    h.verify();
  }
  for (const place of [
    'question/replaying/audioError', 'question/guide/null', 'question/askGate/resume', 'question/reaction/quit', 'finish/ready/resume', 'complete/idle/null'
  ]) assert.ok(reached[place], `무작위 조작이 ${place}에 닿지 않음`);
});
