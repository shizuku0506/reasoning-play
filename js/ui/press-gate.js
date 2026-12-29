(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  // 손을 뗀 뒤 click이 따라오는 최대 간격. 넘으면 버려진 누름으로 보고 다음 click과 짝짓지 않는다.
  const RELEASE_MS = 1000;

  /**
   * 누름(pointerdown)과 뗌(click)의 짝을 검사한다. DOM을 모르는 순수 로직이다.
   * target은 비교 가능한 값(문자열 키), time은 이벤트의 timeStamp다.
   * click은 받아들이면 { epoch, pointer }, 버리면 null을 돌려준다.
   */
  NS.createPressGate = function createPressGate() {
    const presses = new Map(); // pointerId → { target, epoch, enabled, releasedAt }
    let lastId = null;
    let repeating = false;

    function take(pointerId, time) {
      for (const [id, p] of presses) {
        if (p.releasedAt !== null && time - p.releasedAt > RELEASE_MS) presses.delete(id);
      }
      if (!presses.size) return null;
      const id = presses.has(pointerId) ? pointerId : presses.has(lastId) ? lastId : [...presses.keys()].pop();
      const press = presses.get(id);
      presses.delete(id);
      return press;
    }

    return {
      /** 버튼이 아닌 곳을 눌렀으면 target을 null로 보낸다. 그 누름의 click이 다른 버튼에 떨어져도 버리기 위해서다. */
      down({ pointerId = 0, target = null, epoch, enabled = false, primary = true }) {
        if (primary) presses.clear();
        presses.set(pointerId, { target, epoch, enabled: !!enabled, releasedAt: null });
        lastId = pointerId;
      },
      up({ pointerId = 0, time = 0 } = {}) {
        const press = presses.get(pointerId);
        if (press) press.releasedAt = time;
      },
      cancel({ pointerId = 0 } = {}) { presses.delete(pointerId); },
      keyDown({ repeat = false } = {}) { presses.clear(); repeating = !!repeat; },
      keyUp() { repeating = false; },
      click({ pointerId, target = null, epoch, enabled = false, time = 0 }) {
        const press = take(pointerId, time);
        if (target === null || !enabled) return null;
        if (press) return press.enabled && press.target === target ? { epoch: press.epoch, pointer: true } : null;
        // 짝이 되는 누름이 없으면 키보드·보조 기술이다. 누르고 있는 키의 반복은 받지 않는다.
        return repeating ? null : { epoch, pointer: false };
      }
    };
  };
})(globalThis);
