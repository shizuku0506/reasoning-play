// 기기 내 설정과 기록 v1 (docs/DATA.md).
//
// NS.createStore({ getStorage })
//   getStorage() → { getItem(key), setItem(key, text) }. 던지거나 null이어도 된다.
//   허용된 두 키만 이름을 지정해 읽고 쓴다. 열거·삭제·clear는 하지 않는다.
// 반환
//   getSettings()                → { theme, bgm, sfx } 사본
//   saveSettings(settings)       → 형식이 맞으면 true (메모리 전환 때도 true)
//   savePlay(play)               같은 ID는 교체, 새 ID는 맨 앞에 추가. 확정된 ID는 바꾸지 않는다
//   lastCompletedVariant(id)     → 그 이야기의 가장 최근 완료판 변형 또는 null
//   getPlays()                   → 최신 시작 순 사본
//   getStatus()                  → { settings, plays } 각각 'ok' 또는 'memory'
(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  const SETTINGS_KEY = 'reasoning-play:settings:v1';
  const PLAYS_KEY = 'reasoning-play:plays:v1';
  const THEMES = ['forest', 'cloud', 'space'];
  const DEFAULT_SETTINGS = { theme: 'forest', bgm: true, sfx: true };
  const MAX_PLAYS = 100;
  const END_REASONS = ['complete', 'quit', 'left'];

  const copy = (value) => JSON.parse(JSON.stringify(value));
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

  function isSettings(value) {
    return isObject(value) && Object.keys(value).length === 3 && THEMES.includes(value.theme) &&
      typeof value.bgm === 'boolean' && typeof value.sfx === 'boolean';
  }

  function isPlay(value) {
    return isObject(value) && value.v === 1 && typeof value.id === 'string' &&
      typeof value.episodeId === 'string' && typeof value.variant === 'string' &&
      Number.isFinite(value.at) && (value.end === null || Number.isFinite(value.end)) &&
      END_REASONS.includes(value.endReason) && Array.isArray(value.steps);
  }

  const isPlays = (value) => Array.isArray(value) && value.every(isPlay);

  // 키 하나를 맡는다. 한 번이라도 실패하면 원본을 두고 이 페이지에서는 메모리만 쓴다.
  function createSlot(getStorage, key, isValid, initial) {
    let memory = copy(initial);
    let status = 'ok';

    function read() {
      if (status === 'memory') return copy(memory);
      try {
        const text = getStorage().getItem(key);
        const value = text === null ? initial : JSON.parse(text);
        if (!isValid(value)) throw new Error('알 수 없는 형식');
        memory = copy(value);
      } catch (error) {
        status = 'memory';
      }
      return copy(memory);
    }

    function write(value) {
      memory = copy(value);
      if (status === 'memory') return;
      try {
        getStorage().setItem(key, JSON.stringify(value));
      } catch (error) {
        status = 'memory';
      }
    }

    read();
    return { read, write, getStatus: () => status };
  }

  NS.createStore = function createStore({ getStorage }) {
    const settings = createSlot(getStorage, SETTINGS_KEY, isSettings, DEFAULT_SETTINGS);
    const plays = createSlot(getStorage, PLAYS_KEY, isPlays, []);

    return {
      getSettings: () => settings.read(),

      saveSettings(next) {
        if (!isSettings(next)) return false;
        settings.read(); // 그사이 원본이 손상됐으면 덮지 않는다.
        settings.write(next);
        return true;
      },

      savePlay(play) {
        const list = plays.read();
        const index = list.findIndex((item) => item.id === play.id);
        if (index < 0) list.unshift(play);
        else if (list[index].end !== null) return;
        else list[index] = play;
        plays.write(list.slice(0, MAX_PLAYS));
      },

      lastCompletedVariant(episodeId) {
        const last = plays.read().find((item) => item.episodeId === episodeId && item.endReason === 'complete');
        return last ? last.variant : null;
      },

      getPlays: () => plays.read(),
      getStatus: () => ({ settings: settings.getStatus(), plays: plays.getStatus() })
    };
  };
})(globalThis);
