(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});
  // docs/ASSETS.md의 파일 계약. 문서 기준 상대 경로만 만든다.
  NS.assets = Object.freeze({
    voice: (episode, lineId) => `assets/audio/ko/${episode.id}/r${episode.rev}/${lineId}.m4a`,
    music: () => 'assets/audio/music/art-room.m4a',
    sfx: (id) => `assets/audio/sfx/${id}.m4a`,
    cast: (id) => `assets/img/cast/${id}.png`,
    item: (id) => `assets/img/items/${id}.png`,
    theme: (id) => `assets/img/theme/${id}.webp`
  });
})(globalThis);
