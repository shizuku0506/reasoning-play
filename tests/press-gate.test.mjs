// T02: press-gate와 엔진을 이어 누른 때와 뗀 때가 다른 입력을 검사한다. 실제 터치 이벤트는 브라우저·실기기 검사에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './support/load.mjs';
import { CORE_FILES, createFinger, createHarness } from './support/fakes.mjs';

const NS = loadApp([...CORE_FILES, 'js/ui/press-gate.js']);
const pick = (id) => ({ type: 'choose', id });

function touch(name, fn) {
  test(`T02 ${name}`, () => {
    const h = createHarness({ NS });
    const gate = NS.createPressGate();
    fn(h, createFinger(h, gate), gate);
    h.verify();
  });
}

touch('첫 제시 중 이야기 면을 누르고 보기가 나온 뒤 보기 위에서 떼면 버린다', (h, finger) => {
  h.goto('stamp');
  assert.equal(finger.tap({ type: 'stamp' }), true);
  h.wait(500);
  finger.down(null);
  h.send('taskDown'); // 화면이 과제 영역의 새 누름으로 알린다.
  h.listen();
  assert.equal(h.state().options.enabled, true);
  assert.equal(finger.up(pick('pencils')), false);
  assert.deepEqual([h.step().attempts, h.step().earlyTap, h.state().phase], [0, true, 'answer']);
  assert.equal(finger.tap(pick('pencils')), true, '다음 새 누름은 받는다');
  assert.equal(h.step().tries[0].earlyTap, true);
});

touch('재안내 중 잠긴 보기를 누르고 풀린 뒤 같은 보기에서 떼면 버린다', (h, finger) => {
  h.goto('prepare');
  h.act('ask');
  h.wait(200);
  finger.down(pick('pencils'));
  h.listen();
  assert.equal(finger.up(pick('pencils')), false);
  assert.equal(h.step().attempts, 0);
});

touch('시험 음성·요청 대기 전에 누른 버튼도 열린 뒤 떼면 버린다', (h, finger) => {
  h.act('start');
  h.wait(100);
  finger.down({ type: 'hearYes' });
  h.listen();
  assert.equal(finger.up({ type: 'hearYes' }), false);
  assert.equal(h.state().screen, 'check');
  h.goto('recall');
  h.solve();
  h.act('next');
  h.wait(100);
  finger.down({ type: 'ask' });
  h.listen();
  assert.equal(finger.up({ type: 'ask' }), false);
  assert.deepEqual([h.state().phase, h.step().guidedAsks], ['askGate', 0]);
});

touch('누르고 있는 사이 화면이 바뀌면 같은 보기에서 떼어도 버린다', (h, finger) => {
  h.goto('prepare');
  finger.down(pick('pencils'));
  h.act('toText');
  assert.equal(finger.up(pick('pencils')), false, '글로 전환');
  finger.down(pick('pencils'));
  h.send('hidden');
  h.act('resume');
  assert.equal(finger.up(pick('pencils')), false, '숨김과 복귀');
  finger.down(pick('sun'));
  h.act('hint');
  assert.equal(finger.up(pick('sun')), false, '힌트로 바뀐 화면');
  assert.equal(h.step().attempts, 0);
});

touch('다른 버튼에서 떼거나 밖에서 떼면 아무 일도 없다', (h, finger) => {
  h.goto('prepare');
  finger.down(pick('pencils'));
  assert.equal(finger.up(pick('sun')), false);
  finger.down(pick('pencils'));
  assert.equal(finger.up(null), false);
  assert.equal(h.step().attempts, 0);
  assert.equal(finger.tap(pick('pencils')), true);
});

touch('빠른 두 번 탭은 답 하나, 반응 중의 탭은 다음 단계의 답이 되지 않는다', (h, finger) => {
  h.goto('prepare');
  assert.equal(finger.tap(pick('sun')), true);
  assert.equal(finger.tap(pick('sun')), false);
  h.listen();
  assert.equal(h.step().attempts, 1);
  assert.equal(finger.tap(pick('pencils')), true);
  assert.equal(finger.tap(pick('pencils')), false);
  assert.equal(finger.tap({ type: 'next' }), true);
  assert.equal(finger.tap({ type: 'next' }), false);
  assert.deepEqual([h.state().step.id, h.step().attempts], ['recall', 0]);
});

touch('스크롤로 취소된 누름 뒤에도 다음 탭은 정상이다', (h, finger, gate) => {
  h.goto('prepare');
  finger.down(pick('sun'));
  gate.cancel({ pointerId: 1 });
  assert.equal(finger.tap(pick('pencils')), true);
  assert.equal(h.step().tries[0].choice, 'pencils');
});

touch('키보드·보조 기술의 선택은 받고, 누르고 있는 키의 반복은 받지 않는다', (h, finger, gate) => {
  h.goto('prepare', 'text');
  const press = () => {
    const hit = gate.click({ target: JSON.stringify({ type: 'hint' }), epoch: h.state().epoch, enabled: h.state().can.hint, time: h.clock.now() });
    return hit ? h.game.dispatch({ type: 'hint', epoch: hit.epoch }) : false;
  };
  gate.keyDown({ repeat: false });
  assert.equal(press(), true);
  gate.keyDown({ repeat: true });
  assert.equal(press(), false);
  gate.keyUp();
  assert.equal(press(), true, '보조 기술의 click만 오는 경우');
  assert.equal(h.step().help, 2);
});
