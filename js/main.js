(function (root) {
  'use strict';
  const NS = root.AnimalSchool;
  const doc = root.document;
  const episode = NS.episodes['art-class'];
  const deps = NS.createBrowserDeps(root);

  const store = NS.createStore({ getStorage: deps.getStorage });
  const player = NS.createPlayer({ createAudio: deps.createAudio, clock: deps.clock });
  const game = NS.createGame({
    episode, appId: NS.APP_ID, appVersion: NS.APP_VERSION,
    store, player, clock: deps.clock, random: deps.random, uuid: deps.uuid
  });
  const view = NS.createView(doc.getElementById('app'), { episode, dispatch: game.dispatch });

  game.subscribe(view.render);
  view.render(game.getState());

  // 음악은 홈·완료 화면의 사용자 탭 뒤에만 허용된다. 버튼의 동작이 먼저 처리된 뒤의 화면을 기준으로 한다.
  doc.addEventListener('click', () => {
    const { screen } = game.getState();
    if (screen === 'home' || screen === 'complete') game.dispatch({ type: 'gesture' });
  });

  const sync = () => game.dispatch({ type: doc.visibilityState === 'hidden' ? 'hidden' : 'visible' });
  doc.addEventListener('visibilitychange', sync);
  root.addEventListener('pagehide', () => game.dispatch({ type: 'hidden' }));
  root.addEventListener('pageshow', (ev) => { if (ev.persisted) sync(); });
})(globalThis);
