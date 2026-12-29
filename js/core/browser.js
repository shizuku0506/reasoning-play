// 실제 브라우저 의존성. 진행 코드가 직접 만지지 않는 것을 여기서만 꺼낸다.
//
// NS.createBrowserDeps(window) → { getStorage, createAudio, clock, random, uuid }
//   store  = NS.createStore({ getStorage })
//   player = NS.createPlayer({ createAudio, clock })
//   game   = NS.createGame({ episode, appId, appVersion, store, player, clock, random, uuid })
(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  // http LAN 주소나 file://에는 randomUUID가 없을 수 있다. 같은 v4 형식을 직접 만든다.
  function createUuid(crypto) {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  NS.createBrowserDeps = function createBrowserDeps(window) {
    return {
      // 접근만으로 예외가 날 수 있어 쓰는 쪽에서 감싸 부른다.
      getStorage: () => window.localStorage,
      createAudio() {
        const element = new window.Audio();
        element.preload = 'auto';
        return element;
      },
      clock: {
        now: () => Date.now(),
        setTimeout: (fn, ms) => window.setTimeout(fn, ms),
        clearTimeout: (id) => window.clearTimeout(id)
      },
      random: () => Math.random(),
      uuid: () => createUuid(window.crypto)
    };
  };
})(globalThis);
