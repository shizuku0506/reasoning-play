// T01~T05·T08: 다섯 단계의 진행, 연타, 다시 듣기, 도움, 종소리, 또 하기. 기대값은 SPEC·SCRIPT의 표에서 옮겼다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWERS, POSITIONS, createHarness, scenario, written } from './support/fakes.mjs';

const VARIANTS = ['A', 'B'];
const STEPS = ['prepare', 'recall', 'repair'];
const MODES = ['audio', 'text'];
const line = (h, id) => h.episode.lines[id].text;
/** 대본의 원문 묶음. */
const source = (v, step) => {
  const p = v.toLowerCase();
  return step === 'repair' ? [`${p}-full`] : [`${p}-plan`, `${p}-${step}`];
};
/** B는 A를 완료한 뒤 '또 하기'로 연다. */
function variantHarness(v, options = {}) {
  const h = createHarness(options);
  if (v === 'B') {
    h.goto('complete', 'text');
    h.act('restart');
  } else h.act('start');
  h.lab.log.length = 0;
  return h;
}
function each(name, fn) {
  for (const v of VARIANTS) {
    test(`${name} · ${v}`, () => {
      const h = variantHarness(v);
      fn(h, v);
      assert.equal(h.record().variant, v);
      h.verify();
    });
  }
}

// ── T01 ─────────────────────────────────────────────

for (const v of VARIANTS) {
  for (const theme of ['forest', 'cloud', 'space']) {
    for (const mode of MODES) {
      test(`T01 완주 · ${v} · ${theme} · ${mode === 'audio' ? '듣기' : '글'} · 네 위치`, () => {
        for (const position of POSITIONS) {
          const h = createHarness({ seed: POSITIONS.indexOf(position) + 1 });
          h.act('setTheme', { theme });
          if (v === 'B') {
            h.goto('complete', 'text');
            h.act('restart');
          }
          const p = v.toLowerCase();
          const titles = [];
          const seen = (state) => titles.push([state.step.number, state.step.total, state.step.title]);
          const from = h.lab.log.length - (v === 'B' ? 1 : 0); // 또 하기에서 이미 요청한 시험 음성부터
          const { id } = v === 'B' ? h.record() : (h.act('start'), h.record());
          seen(h.state());
          h.begin(mode);
          for (const step of STEPS) {
            h.open();
            seen(h.state());
            assert.equal(h.state().theme, theme);
            h.choose(ANSWERS[v][step]);
            h.listen();
            h.act('next');
          }
          h.listen();
          seen(h.state());
          assert.deepEqual(h.state().positions.items.map((x) => x.id), POSITIONS);
          assert.deepEqual(h.state().positions.items.map((x) => x.label), ['왼쪽 위', '오른쪽 위', '왼쪽 아래', '오른쪽 아래']);
          h.act('place', { position });
          assert.equal(h.record().endReason, 'complete', '위치를 고르는 즉시 완료로 저장');
          h.listen();

          assert.deepEqual(titles, [[1, 5, '소리 확인'], [2, 5, '미술 준비'], [3, 5, '몽이의 질문'], [4, 5, '다시 묻기'], [5, 5, '내 그림']]);
          const rec = h.record();
          assert.equal(h.storage.plays().filter((x) => x.id === id).length, 1);
          assert.deepEqual(
            [rec.id, rec.variant, rec.theme, rec.stage, rec.endReason, rec.placement, rec.mode, rec.soundCheck],
            [id, v, theme, 5, 'complete', position, mode, mode === 'text' ? 'text' : 'yes']
          );
          assert.deepEqual(rec.steps.map((s) => s.tries.map((t) => [t.choice, t.correct])), STEPS.map((s) => [[ANSWERS[v][s], true]]));
          assert.deepEqual(rec.steps.map((s) => [s.guidedAsks, s.asks]), [[0, 0], [0, 0], [1, 0]]);
          assert.deepEqual([h.state().screen, h.state().phase], ['complete', 'idle']);
          assert.deepEqual(h.state().scene.paper, {
            stamp: true, drawing: v === 'A' ? 'rainbow' : 'sun', sticker: ANSWERS[v].repair, placement: position
          });

          const heard = h.lab.log.slice(from).map((x) => x.name);
          assert.deepEqual(heard, mode === 'text' ? ['check'] : [
            'check', 'stamp', 'stamp', `${p}-plan`, `${p}-prepare`, `${p}-prepare-ok`,
            `${p}-recall`, `${p}-recall-ok`,
            `${p}-gap`, 'bell', 'gap-end', 'lost', 'ask', `${p}-full`, `${p}-repair-ok`,
            'place', 'stick', position
          ]);
          // 완료한 ID는 뒤에 무엇이 와도 다시 쓰지 않는다.
          const done = h.storage.raw('reasoning-play:plays:v1');
          h.refuse('place', { position });
          h.send('hidden');
          h.send('visible');
          h.act('home');
          assert.equal(h.storage.raw('reasoning-play:plays:v1'), done);
          h.verify();
        }
      });
    }
  }
}

each('T01 글 경로는 대본의 글을 그 순서로 보여 준다', (h, v) => {
  const p = v.toLowerCase();
  h.listen();
  h.act('toText');
  assert.deepEqual(h.text(), ['이제 글로 볼 수 있어.', line(h, 'stamp')]);
  h.act('stamp');
  assert.deepEqual(h.text(), [line(h, `${p}-plan`), line(h, `${p}-prepare`)]);
  assert.equal(h.state().phase, 'answer');
  h.choose(ANSWERS[v].prepare);
  assert.deepEqual(h.text(), [line(h, `${p}-prepare-ok`)]);
  assert.equal(h.state().scene.desk, ANSWERS[v].prepare);
  h.act('next');
  assert.deepEqual(h.text(), [line(h, `${p}-recall`)], '3단계의 첫 화면은 질문만');
  h.choose(ANSWERS[v].recall);
  assert.deepEqual(h.text(), [line(h, `${p}-recall-ok`)]);
  h.act('next');
  assert.deepEqual(h.text(), [
    `${v === 'A' ? '무지개' : '해'} 옆에 [딩동!] 스티커를 붙여 주세요.`, '어떤 스티커지? 선생님께 다시 물어보자.'
  ]);
  h.act('ask');
  assert.equal(h.state().phase, 'guide');
  assert.deepEqual(h.text(), [line(h, 'ask'), line(h, `${p}-full`)]);
  h.act('showOptions');
  assert.deepEqual(h.text(), [line(h, `${p}-full`)]);
  h.choose(ANSWERS[v].repair);
  assert.deepEqual(h.text(), [line(h, `${p}-repair-ok`)]);
  assert.deepEqual([h.state().scene.paw, h.state().scene.mong], [ANSWERS[v].repair, 'paw']);
  h.act('next');
  assert.deepEqual(h.text(), [line(h, 'place')]);
  h.act('place', { position: 'bottom-right' });
  assert.deepEqual(h.text(), [line(h, 'bottom-right')]);
  assert.equal(h.lab.busy() || h.lab.musicOn(), false);
});

scenario('T01 제시 장면: 지시는 손을 든 선생님, 3단계 질문은 몽이만, 결과는 종이에 쌓인다', {}, (h) => {
  const scenes = {};
  h.game.subscribe((s) => { if (s.phase === 'presenting' || s.phase === 'reaction') scenes[`${s.step.id}/${s.phase}`] = s.scene; });
  h.goto('complete');
  assert.deepEqual(['prepare', 'recall', 'repair'].map((x) => scenes[`${x}/presenting`].teacher), ['hand', null, 'hand']);
  assert.deepEqual(scenes['recall/presenting'], {
    teacher: null, mong: 'idle', paper: { stamp: true, drawing: null, sticker: null, placement: null }, desk: null, paw: null
  }, '3단계에는 지난 정답이 없다');
  assert.equal(scenes['prepare/reaction'].desk, 'pencils');
  assert.equal(scenes['recall/reaction'].paper.drawing, 'rainbow');
  assert.deepEqual([scenes['repair/reaction'].paw, scenes['repair/reaction'].mong], ['star', 'paw']);
});

test('T01 도움과 모드가 달라도 결말이 같다', () => {
  const ending = (mode, helped) => {
    const h = createHarness();
    h.begin(mode);
    const reactions = [];
    for (const step of STEPS) {
      h.open();
      if (helped) {
        h.choose(h.wrong());
        h.open();
        for (let i = 0; i < 5; i += 1) {
          h.act('hint');
          h.open();
        }
      }
      reactions.push(...h.sounds(() => h.solve()), h.state().scene);
      h.act('next');
    }
    h.listen();
    const last = h.sounds(() => { h.act('place', { position: 'top-right' }); h.listen(); });
    h.verify();
    return JSON.stringify([reactions, last, h.state().scene, h.state().can, h.state().step]);
  };
  for (const mode of MODES) assert.equal(ending(mode, true), ending(mode, false), mode);
});

// ── T02 ─────────────────────────────────────────────

scenario('T02 도장 연타는 도장 하나, 소리도 한 번', {}, (h) => {
  h.begin();
  const { epoch } = h.state();
  const names = h.sounds(() => {
    assert.equal(h.game.dispatch({ type: 'stamp', epoch }), true);
    for (let i = 0; i < 5; i += 1) assert.equal(h.game.dispatch({ type: 'stamp', epoch }), false);
    h.refuse('stamp');
    h.listen();
  });
  assert.deepEqual(names, ['stamp', 'a-plan', 'a-prepare']);
  assert.equal(h.state().scene.paper.stamp, true);
  assert.equal(h.step().attempts, 0, '도장은 시도가 아니다');
});

scenario('T02 질문이 끝나기 전에 누르기 시작한 답은 끝난 뒤 떼어도 버린다', {}, (h) => {
  h.goto('stamp');
  h.act('stamp');
  h.wait(1500); // 두 번째 대사 도중
  assert.equal(h.state().phase, 'presenting');
  assert.equal(h.state().options, null);
  const { epoch } = h.state();
  h.listen();
  assert.equal(h.state().options.enabled, true);
  for (const { id } of h.state().options.slots) assert.equal(h.game.dispatch({ type: 'choose', id, epoch }), false);
  assert.equal(h.step().attempts, 0);
  // 재안내 중에도 같다.
  h.act('ask');
  h.wait(100);
  const during = h.state();
  assert.equal(during.options.enabled, false);
  h.refuse('choose', { id: h.answer() });
  h.listen();
  assert.equal(h.game.dispatch({ type: 'choose', id: h.answer(), epoch: during.epoch }), false);
  assert.equal(h.step().attempts, 0);
});

scenario('T02 같은 누름의 중복과 반응 중 연타는 한 번만 센다', {}, (h) => {
  h.goto('prepare');
  const { epoch } = h.state();
  const wrong = h.wrong();
  assert.equal(h.game.dispatch({ type: 'choose', id: wrong, epoch }), true);
  assert.equal(h.game.dispatch({ type: 'choose', id: wrong, epoch }), false);
  h.refuse('choose', { id: wrong });
  h.open();
  const second = h.state().epoch;
  assert.equal(h.game.dispatch({ type: 'choose', id: h.answer(), epoch: second }), true);
  assert.equal(h.state().phase, 'reaction');
  assert.equal(h.game.dispatch({ type: 'choose', id: 'pencils', epoch: second }), false);
  h.refuse('choose', { id: 'pencils' });
  assert.equal(h.step().attempts, 2);
  // 반응 중 '다음' 연타: 한 단계만 넘어간다.
  const third = h.state().epoch;
  assert.equal(h.game.dispatch({ type: 'next', epoch: third }), true);
  assert.equal(h.game.dispatch({ type: 'next', epoch: third }), false);
  h.refuse('next');
  assert.equal(h.state().step.id, 'recall');
  assert.equal(h.record().steps.length, 2);
});

scenario('T02 글 경로에서도 연타가 다음 화면의 답을 고르지 못한다', {}, (h) => {
  h.goto('prepare', 'text');
  h.choose('pencils');
  const { epoch } = h.state();
  h.act('next');
  assert.equal(h.state().phase, 'answer');
  for (const id of ['rainbow', 'sun', 'pencils', 'brush']) assert.equal(h.game.dispatch({ type: 'choose', id, epoch }), false);
  assert.equal(h.step().attempts, 0);
});

scenario('T02 earlyTap은 지시·질문이 끝나기 전 과제 영역의 새 입력만', {}, (h) => {
  const tap = () => h.send('taskDown');
  const early = () => Boolean(h.record()?.steps.length && h.step().earlyTap);
  const ignored = (where) => {
    tap();
    assert.equal(early(), false, where);
  };
  ignored('홈');
  h.act('start');
  h.wait(100);
  ignored('시험 음성');
  h.listen();
  h.act('hearYes');
  h.wait(100);
  ignored('도장 권유 대사');
  h.listen();
  ignored('도장 대기');
  h.act('stamp');
  ignored('도장 소리');
  h.wait(500);
  assert.deepEqual(h.lab.playing(), ['a-plan']);
  h.act('quit');
  ignored('그만 확인 창');
  h.act('quitCancel');
  h.send('hidden');
  ignored('복귀 창');
  h.act('resume');
  h.listen();
  ignored('답 대기');
  h.choose('sun');
  h.wait(100);
  assert.deepEqual(h.lab.playing(), ['retry']);
  ignored('오답 반응 대사');
  h.wait(1000);
  assert.deepEqual(h.lab.playing(), ['a-plan']);
  const before = h.state().epoch;
  tap();
  assert.equal(early(), true, '재안내 음성 도중');
  assert.equal(h.state().epoch, before, '표시만 하고 누름의 의미는 그대로');
  h.open();
  h.choose('pencils');
  h.wait(100);
  tap();
  assert.deepEqual(h.step().tries.map((t) => t.earlyTap), [false, true], '시도에는 접수한 때의 값');
  h.listen();
  h.act('next');
  assert.equal(early(), false, '새 단계는 처음부터');
  h.wait(100);
  tap();
  assert.equal(early(), true, '첫 질문 도중');
});

scenario('T02 종에 가린 지시 중의 탭은 earlyTap이고, 못 들었다는 몽이의 반응 중 탭은 아니다', {}, (h) => {
  const until = (name) => { while (h.lab.log.at(-1).name !== name) h.wait(50); h.wait(50); };
  h.goto('recall');
  h.solve();
  h.act('next');
  until('lost');
  h.send('taskDown');
  assert.equal(h.step().earlyTap, false);
  h.act('quit');
  h.act('quitCancel'); // 묶음 처음부터 다시
  until('gap-end');
  h.send('taskDown');
  assert.equal(h.step().earlyTap, true);
});

scenario('T02 성공 반응 중의 탭은 earlyTap이 아니다', {}, (h) => {
  h.goto('recall');
  h.choose('rainbow');
  h.wait(100);
  assert.deepEqual(h.lab.playing(), ['a-recall-ok']);
  h.send('taskDown');
  h.listen();
  h.send('taskDown');
  assert.equal(h.step().earlyTap, false);
});

// ── T03 ─────────────────────────────────────────────

each('T03 3단계의 첫 제시는 질문만, 재안내는 지시와 질문', (h, v) => {
  const p = v.toLowerCase();
  h.goto('prepare');
  h.solve();
  h.act('next');
  assert.deepEqual(h.lab.log.at(-1).name, `${p}-recall`);
  h.lab.log.length = 0;
  h.wait(100);
  // 첫 제시 도중 가려졌다 돌아와도 질문만 처음부터
  h.send('hidden');
  assert.deepEqual(h.sounds(() => { h.act('resume'); h.listen(); }), [`${p}-recall`]);
  assert.deepEqual(h.text(), []);
  const { order } = h.step();
  const slots = JSON.stringify(h.state().options.slots);
  const again = [`${p}-plan`, `${p}-recall`];
  const paths = (fn) => {
    const from = h.lab.log.length;
    fn();
    h.listen();
    return h.lab.log.slice(from).map((x) => x.path);
  };
  const full = (ids) => ids.map((id) => `assets/audio/ko/art-class/r1/${id}.m4a`);
  assert.deepEqual(paths(() => h.act('ask')), full(['ask', ...again]));
  assert.equal(h.state().help.offered, false);
  assert.deepEqual(paths(() => h.choose(h.wrong())), full(['retry', ...again]));
  assert.equal(h.state().help.offered, false, '첫 오답에는 제안이 없다');
  assert.deepEqual(paths(() => h.choose(h.wrong())), full(['retry', ...again, 'offer']));
  assert.equal(h.state().help.offered, true);
  assert.deepEqual(paths(() => h.choose(h.wrong())), full(['retry', ...again]), '제안 대사는 두 번째 오답에 한 번');
  assert.deepEqual([h.state().help.offered, h.state().help.level, h.state().help.label], [true, 0, '힌트'], '제안만 표시');
  // 재안내 도중 복귀
  h.act('ask');
  h.wait(1200);
  h.send('hidden');
  assert.deepEqual(paths(() => h.act('resume')), full(['ask', ...again]), '중단된 묶음 처음부터');
  const rec = h.step();
  assert.deepEqual([rec.asks, rec.guidedAsks, rec.autoReplays, rec.attempts, rec.help], [2, 0, 3, 3, 0]);
  assert.deepEqual(rec.order, order);
  assert.equal(JSON.stringify(h.state().options.slots), slots);
  assert.deepEqual(rec.tries.map((t) => t.asks), [1, 1, 1]);
});

each('T03 2·4단계의 다시 묻기와 오답 재안내 순서', (h, v) => {
  h.goto('prepare');
  for (const step of ['prepare', 'repair']) {
    h.open();
    assert.deepEqual(h.sounds(() => { h.act('ask'); h.listen(); }), ['ask', ...source(v, step)]);
    assert.deepEqual(h.sounds(() => { h.choose(h.wrong()); h.listen(); }), ['retry', ...source(v, step)]);
    assert.ok(h.lab.log.every((x) => x.rate === 1), '보통 속도');
    h.solve();
    if (step === 'prepare') { h.act('next'); h.solve(); h.act('next'); }
  }
});

each('T03 글 경로의 다시 묻기와 오답', (h, v) => {
  h.goto('recall', 'text');
  const again = source(v, 'recall').map((id) => line(h, id));
  h.act('ask');
  assert.deepEqual([h.state().phase, h.state().options, h.text()], ['guide', null, [line(h, 'ask'), ...again]]);
  h.act('showOptions');
  assert.deepEqual(h.text(), again);
  h.choose(h.wrong());
  assert.deepEqual([h.state().phase, h.text()], ['guide', ['어라? 다시 읽어 보자.', ...again]]);
  h.act('showOptions');
  h.choose(h.wrong());
  assert.deepEqual(h.text(), ['어라? 다시 읽어 보자.', ...again, line(h, 'offer')]);
  h.act('showOptions');
  assert.equal(h.state().help.offered, true);
  h.choose(h.wrong());
  assert.deepEqual(h.text(), ['어라? 다시 읽어 보자.', ...again]);
  const rec = h.step();
  assert.deepEqual([rec.asks, rec.autoReplays, rec.attempts, rec.help], [1, 3, 3, 0]);
});

// ── T04 ─────────────────────────────────────────────

const PHRASES = {
  A: { plan: '오늘은 색연필로 / 무지개를 그릴 거예요.', full: '무지개 옆에 / 별 스티커를 붙여 주세요.' },
  B: { plan: '오늘은 붓으로 / 해를 그릴 거예요.', full: '해 옆에 / 하트 스티커를 붙여 주세요.' }
};
const FOCUS = {
  A: { prepare: '먼저 *그릴 때 쓸 걸* 꺼내자. 뭘 꺼낼까?', recall: '그런데 우리, *뭘* 그리기로 했지?', repair: '무지개 옆에 / 별 *스티커를* 붙여 주세요.' },
  B: { prepare: '먼저 *그림부터* 골라 두자. 뭘 그릴까?', recall: '잠깐, 우리 *뭘로* 그리기로 했지?', repair: '해 옆에 / 하트 *스티커를* 붙여 주세요.' }
};
const SAME = {
  A: { prepare: 'brush', recall: 'sun', repair: 'heart' }, B: { prepare: 'rainbow', recall: 'pencils', repair: 'star' }
};
const LABELS = ['힌트', '다음 힌트', '다음 힌트', '다음 힌트', '다음 힌트', '답 다시 보기'];

/** 도움 단계의 칸: 4부터 정답과 same만 제자리에, 5는 정답만 강조. */
function checkSlots(h, v, step, level, full) {
  const { options, help } = h.state();
  assert.deepEqual([help.level, help.label], [level, LABELS[level]]);
  const keep = [ANSWERS[v][step], SAME[v][step]];
  assert.deepEqual(options.slots, full.map((slot) => {
    if (level < 4) return slot;
    return keep.includes(slot.id) ? { ...slot, highlight: level === 5 && slot.id === keep[0] } : { hidden: true };
  }));
  if (level >= 4) {
    for (const { id } of full.filter((slot) => !keep.includes(slot.id))) h.refuse('choose', { id });
  }
}

for (const step of STEPS) {
  each(`T04 듣기 도움 1→5 · ${step}`, (h, v) => {
    const id = (kind) => `${v.toLowerCase()}-${step}-${kind}`;
    h.goto(step);
    const full = h.state().options.slots;
    const original = source(v, step).map((x) => line(h, x));
    const expected = [
      null,
      { files: source(v, step), rate: 0.85, text: [] },
      { files: [id('easy')], rate: 1, text: [] },
      { files: source(v, step), rate: 1, text: original },
      { files: [], text: [...original, '둘 중에서 골라 봐.'] },
      { files: [id('model')], rate: 1, text: [...original, line(h, id('model'))] },
      { files: [id('model')], rate: 1, text: [...original, line(h, id('model'))] }
    ];
    for (let i = 1; i <= 6; i += 1) {
      const level = Math.min(i, 5);
      const from = h.lab.log.length;
      h.act('hint');
      if (expected[i].files.length) {
        assert.equal(h.state().options.enabled, false, '재생 중에는 답 잠금');
        assert.equal(h.step().help, i === 3 || i === 6 ? level : level - 1, '들리기 시작해야 도움으로 센다');
      }
      h.listen();
      const files = h.lab.log.slice(from);
      assert.deepEqual(files.map((x) => x.name), expected[i].files, `도움 ${i}`);
      for (const file of files) assert.deepEqual([file.rate, file.pitch], [expected[i].rate, true], `도움 ${i} 속도·음높이`);
      assert.deepEqual([h.state().phase, h.text()], ['answer', expected[i].text], `도움 ${i} 글`);
      checkSlots(h, v, step, level, full);
      assert.deepEqual([h.step().help, h.step().attempts, h.state().step.id], [level, 0, step]);
    }
    // 재안내 뒤에도 글·축소·강조가 돌아온다.
    h.act('ask');
    h.listen();
    assert.deepEqual(h.text(), expected[5].text);
    checkSlots(h, v, step, 5, full);
    h.choose(SAME[v][step]);
    h.listen();
    assert.deepEqual(h.text(), expected[5].text);
    checkSlots(h, v, step, 5, full);
    h.solve();
    assert.deepEqual(h.step().tries.map((t) => [t.correct, t.help]), [[false, 5], [true, 5]]);
    h.act('next');
    if (step !== 'repair') assert.deepEqual([h.step().help, h.state().help.level], [0, 0], '다음 단계는 도움 없이');
  });

  each(`T04 글 도움 1→5 · ${step}`, (h, v) => {
    const id = (kind) => line(h, `${v.toLowerCase()}-${step}-${kind}`);
    h.goto(step, 'text');
    const full = h.state().options.slots;
    const phrased = step === 'repair' ? [PHRASES[v].full] : [PHRASES[v].plan, line(h, source(v, step)[1])];
    const focused = step === 'repair' ? [FOCUS[v].repair] : [PHRASES[v].plan, FOCUS[v][step]];
    const quiet = h.lab.log.length;
    const answerText = [null, phrased, [...phrased, id('easy')], [...focused, id('easy')], [...focused, '둘 중에서 골라 봐.'], [...focused, id('model')]];
    for (let i = 1; i <= 6; i += 1) {
      const level = Math.min(i, 5);
      h.act('hint');
      if (level === 2 || level === 5) {
        assert.deepEqual([h.state().phase, h.state().options, h.text()], ['guide', null, [id(level === 2 ? 'easy' : 'model')]]);
        h.act('showOptions');
      }
      assert.deepEqual([h.state().phase, h.text()], ['answer', answerText[level]], `도움 ${i}`);
      checkSlots(h, v, step, level, full);
      assert.deepEqual([h.step().help, h.step().attempts], [level, 0]);
    }
    h.choose(ANSWERS[v][step]);
    assert.equal(h.state().phase, 'reaction');
    assert.deepEqual(h.step().tries, [{ n: 1, choice: ANSWERS[v][step], correct: true, help: 5, mode: 'text', asks: h.step().asks, earlyTap: false }]);
    assert.equal(h.lab.log.length, quiet);
  });
}

scenario('T04 독립·재시도·힌트 후·예시 후 답이 기록에서 구분된다', {}, (h) => {
  h.goto('prepare');
  h.choose('sun');
  h.listen();
  h.act('hint');
  h.listen();
  h.choose('brush');
  h.listen();
  h.act('hint');
  h.listen();
  h.solve();
  assert.deepEqual(h.step().tries.map((t) => [t.n, t.choice, t.correct, t.help]), [
    [1, 'sun', false, 0], [2, 'brush', false, 1], [3, 'pencils', true, 2]
  ]);
  h.act('next');
  h.solve();
  assert.deepEqual(h.step().tries.map((t) => [t.n, t.correct, t.help]), [[1, true, 0]], '앞 단계의 도움이 섞이지 않는다');
});

scenario('T04 도움 5를 본 뒤에는 힌트를 제안하지 않는다', {}, (h) => {
  h.goto('prepare');
  for (let i = 0; i < 5; i += 1) { h.act('hint'); h.listen(); }
  h.choose('brush');
  h.listen();
  const names = h.sounds(() => { h.choose('brush'); h.listen(); });
  assert.deepEqual(names, ['retry', 'a-plan', 'a-prepare']);
  assert.equal(h.state().help.offered, false);
});

scenario('T04 듣기에서 글로 바꿔도 도움 단계는 오르지 않고 같은 도움의 글이 나온다', {}, (h) => {
  h.goto('prepare');
  h.act('toText');
  assert.deepEqual([h.step().help, h.text()], [0, [line(h, 'a-plan'), line(h, 'a-prepare')]]);
  h.act('hint');
  assert.equal(h.step().help, 1);
  assert.deepEqual([h.step().modeStart, h.step().modeEnd, h.record().textReason], ['audio', 'text', 'user']);
  h.refuse('toText');
});

// ── T05 ─────────────────────────────────────────────

/** 다시 묻기 전까지의 모든 상태를 모은다. */
function beforeAsk(h, v) {
  const word = { A: ['별', '"star"'], B: ['하트', '"heart"'] }[v];
  const states = [];
  h.game.subscribe((s) => states.push(s));
  return () => {
    for (const s of [...states, h.state()]) {
      const json = JSON.stringify(s);
      for (const w of word) assert.equal(json.includes(w), false, `${s.phase}: '${w}'이 상태에 있음`);
      assert.equal(s.options, null);
      assert.deepEqual([s.can.hint, s.can.choose, s.can.showOptions], [false, false, false]);
    }
    states.length = 0;
  };
}
const SOUND_CASES = {
  '종 파일 있음': [{}, true, ['bell']], '종 파일 누락': [{ bell: { how: 'missing' } }, true, ['bell']], '효과음 끔': [{}, false, []]
};
for (const [name, [files, sfx, bell]] of Object.entries(SOUND_CASES)) {
  for (const v of VARIANTS) {
    test(`T05 묻기 전에는 가린 낱말·보기·힌트가 없다 · 듣기 · ${name} · ${v}`, () => {
      const h = createHarness({ files });
      h.act('setSfx', { on: sfx });
      if (v === 'B') { h.goto('complete', 'text'); h.act('restart'); }
      const p = v.toLowerCase();
      h.goto('recall');
      h.solve();
      const check = beforeAsk(h, v);
      const opening = [`${p}-gap`, ...bell, 'gap-end', 'lost'];
      assert.deepEqual(h.sounds(() => { h.act('next'); h.listen(); }), opening);
      assert.equal(h.state().phase, 'askGate');
      check();
      // 어느 순간에 가려져도 처음부터, 요청으로 세지 않는다.
      h.send('hidden');
      h.act('resume');
      check();
      assert.deepEqual([h.step().guidedAsks, h.step().asks, h.step().order], [0, 0, []]);
      for (const type of ['hint', 'showOptions']) h.refuse(type);
      for (const id of [ANSWERS[v].repair, 'flower']) h.refuse('choose', { id });
      check();
      assert.deepEqual(h.sounds(() => { h.act('ask'); h.listen(); }), ['ask', `${p}-full`]);
      assert.deepEqual([h.step().guidedAsks, h.step().asks], [1, 0], '첫 요청은 유도 요청');
      assert.equal(h.state().options.slots.length, 4);
      h.act('ask');
      h.listen();
      h.act('ask');
      h.listen();
      h.solve();
      const rec = h.step();
      assert.deepEqual([rec.guidedAsks, rec.asks, rec.tries[0].asks, rec.autoReplays, rec.help], [1, 2, 2, 0, 0]);
      h.verify();
    });
  }
}

for (const at of [100, 1100, 1300, 2000, 3000]) {
  scenario(`T05 종소리 제시 ${at}ms에 가려졌다 돌아오면 묶음 처음부터`, {}, (h) => {
    h.goto('recall');
    h.solve();
    const check = beforeAsk(h, 'A');
    h.act('next');
    h.wait(at);
    h.send('hidden');
    h.wait(60000);
    assert.equal(h.lab.busy(), false);
    assert.deepEqual(h.sounds(() => { h.act('resume'); h.listen(); }), ['a-gap', 'bell', 'gap-end', 'lost']);
    check();
    assert.equal(h.step().guidedAsks, 0);
  });
}

each('T05 글 경로의 종소리 단계', (h, v) => {
  h.goto('recall', 'text');
  h.choose(ANSWERS[v].recall);
  const check = beforeAsk(h, v);
  h.act('next');
  assert.equal(h.state().phase, 'askGate');
  check();
  h.send('hidden');
  h.act('resume');
  check();
  assert.deepEqual(h.state().entries.map((e) => e.name), ['부엉이 선생님', '몽이']);
  h.act('ask');
  assert.deepEqual([h.step().guidedAsks, h.step().asks, h.step().order], [1, 0, []], '안내 면에서는 아직 보기 전');
  h.act('showOptions');
  h.act('ask');
  h.act('showOptions');
  assert.deepEqual([h.step().guidedAsks, h.step().asks], [1, 1]);
});

scenario('T05 제시 도중 글로 바꿔도 가린 채 요청을 기다린다', {}, (h) => {
  h.goto('recall');
  h.solve();
  const check = beforeAsk(h, 'A');
  h.act('next');
  h.wait(300);
  h.act('toText');
  assert.equal(h.state().phase, 'askGate');
  assert.deepEqual(h.text(), ['무지개 옆에 [딩동!] 스티커를 붙여 주세요.', '어떤 스티커지? 선생님께 다시 물어보자.']);
  check();
});

// ── T08 ─────────────────────────────────────────────

scenario('T08 A 완료 → 또 하기 → B 완료 → 또 하기: 판의 진행만 초기화된다', {}, (h) => {
  h.act('setTheme', { theme: 'space' });
  h.act('setSfx', { on: false });
  const settings = JSON.stringify(h.state().settings);
  const ids = [];
  const orders = [];
  let previous = null;
  for (const v of ['A', 'B', 'A', 'B', 'A']) {
    if (previous) h.act('restart');
    else h.act('start');
    const fresh = h.record();
    assert.deepEqual([fresh.variant, fresh.theme, fresh.stage, fresh.soundCheck, fresh.mode], [v, 'space', 1, 'pending', 'pending']);
    assert.deepEqual([fresh.steps, fresh.audioErrors, fresh.placement, fresh.textReason], [[], 0, null, null]);
    assert.deepEqual([h.state().screen, h.lab.playing()], ['check', ['check']], '소리를 다시 확인한다');
    assert.deepEqual(h.state().scene.paper, { stamp: false, drawing: null, sticker: null, placement: null });
    assert.deepEqual([h.state().scene.desk, h.state().scene.paw, h.state().entries], [null, null, []]);
    assert.deepEqual(h.state().help, { level: 0, label: '힌트', offered: false });
    assert.equal(JSON.stringify(h.state().settings), settings);
    ids.push(fresh.id);

    // 오답·도움·글 전환을 남긴 채 끝낸다.
    h.goto('prepare');
    assert.deepEqual([h.step().help, h.step().attempts, h.step().asks, h.step().earlyTap], [0, 0, 0, false]);
    orders.push(h.step().order.join());
    h.choose(h.wrong());
    h.listen();
    h.act('hint');
    h.listen();
    h.act('toText');
    h.solve();
    h.act('next');
    h.solve();
    h.act('next');
    h.solve();
    h.act('next');
    h.act('place', { position: 'bottom-left' });
    assert.deepEqual(h.record().steps.map((s) => s.step), STEPS);
    previous = v;
  }
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(h.storage.plays().map((x) => x.id), ids.reverse());
  assert.ok(new Set(orders).size > 1, '판마다 다시 섞는다');
});

scenario('T08 시작하기는 최근 완료판의 반대이고, 그만한 판은 변형을 쓰지 않는다', {}, (h) => {
  const quit = () => { h.act('quit'); h.act('quitConfirm'); h.act('home'); };
  h.act('start');
  assert.equal(h.record().variant, 'A');
  quit();
  h.act('start');
  assert.equal(h.record().variant, 'A', '완료 이력이 없으면 다시 A');
  h.goto('complete', 'text');
  h.act('home');
  h.act('start');
  assert.equal(h.record().variant, 'B');
  quit();
  h.act('start');
  assert.equal(h.record().variant, 'B', '그만해도 순서가 넘어가지 않는다');
  h.goto('complete', 'text');
  h.act('home');
  h.act('start');
  assert.equal(h.record().variant, 'A');
});

test('T08 배치는 단계마다 한 번 고르게 섞는다', () => {
  const seen = new Set();
  const places = [0, 0, 0, 0];
  for (let seed = 1; seed <= 400; seed += 1) {
    const h = createHarness({ seed });
    h.goto('prepare', 'text');
    const { order } = h.step();
    seen.add(order.join());
    places[order.indexOf('pencils')] += 1;
  }
  assert.equal(seen.size, 24, '가능한 배치 24가지');
  for (const n of places) assert.ok(n > 70 && n < 130, `정답 자리 ${places}`);
});

test('written 도우미는 종과 강조를 구분해 적는다', () => {
  assert.deepEqual(written({ entries: [{ rows: [[{ text: '가 ' }, { text: '딩', bell: true }], [{ text: '나', strong: true }]] }] }), ['가 [딩] / *나*']);
});
