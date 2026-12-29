(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  /**
   * 그림 파일의 유무를 한 문서에서 한 번씩만 확인한다. 파일이 있으면 그림을, 없으면 대체 표현을 보인다.
   * 칸의 크기는 CSS가 먼저 정하므로 어느 쪽이든 배치가 같다.
   */
  NS.createPictures = function createPictures() {
    const { h, attr, children } = NS.dom;
    const known = new Map(); // url → { state: 'wait' | 'ok' | 'fail', waiting: Set }

    function look(url) {
      let entry = known.get(url);
      if (!entry) {
        entry = { state: 'wait', waiting: new Set() };
        known.set(url, entry);
        const probe = new root.Image();
        const settle = (state) => {
          entry.state = state;
          for (const fn of entry.waiting) fn();
          entry.waiting.clear();
        };
        probe.onload = () => settle(probe.naturalWidth ? 'ok' : 'fail');
        probe.onerror = () => settle('fail');
        probe.src = url;
        entry.probe = probe; // 요청이 끝날 때까지 붙들어 둔다
      }
      return entry;
    }

    /** set(url, 대체 표현을 만드는 함수). 설명은 감싸는 쪽이 맡으므로 그림 자체는 장식으로 둔다. */
    function frame(className) {
      const box = h('span', { class: 'pic ' + className, 'aria-hidden': 'true' });
      let url = null; let makeFallback = null; let shown = null;
      function paint() {
        if (!url) { shown = null; children(box, []); attr(box, 'data-pic', null); return; }
        const entry = look(url);
        if (entry.state === 'wait') entry.waiting.add(paint);
        const key = url + '|' + entry.state;
        if (key === shown) return;
        shown = key;
        attr(box, 'data-pic', entry.state);
        if (entry.state === 'ok') {
          const img = h('img', { alt: '', draggable: 'false', decoding: 'sync', src: url });
          children(box, [img]);
        } else {
          children(box, [makeFallback ? makeFallback() : null]);
        }
      }
      return { el: box, set(nextUrl, fallback) { url = nextUrl; makeFallback = fallback; paint(); } };
    }

    return { frame, preload: (urls) => urls.forEach(look) };
  };
})(globalThis);
