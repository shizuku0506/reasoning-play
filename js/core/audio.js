// 음성·종·효과음과 배경음악 재생. 화면과 진행은 모른다.
//
// NS.createPlayer({ createAudio, clock })
//   createAudio(kind) → 오디오 요소. kind는 'voice' 또는 'music'이고 각각 처음 쓸 때 한 번만 부른다.
//     쓰는 것: src loop playbackRate defaultPlaybackRate preservesPitch currentTime paused ended error,
//     play() pause() addEventListener(type, fn) removeEventListener(type, fn).
//     듣는 이벤트: playing(실제 시작) timeupdate(진행) ended error.
//     ended가 false이거나 error가 null인 채 온 이벤트는 이전 재생의 늦은 이벤트로 보고 버린다.
//   clock → { setTimeout(fn, ms), clearTimeout(id) }
// 반환
//   play({ src, rate, role }, { onStart, onEnd, onFail })
//     role은 'voice' 'cue' 'effect'. 새 재생은 이전 재생을 취소한다.
//     onEnd와 onFail 가운데 하나만 한 번 온다. 취소하면 아무것도 오지 않는다.
//   stop()               재생 취소
//   playMusic(src)       반복 재생. 거절·오류는 조용히 두고 다음 호출에서 다시 시도한다
//   stopMusic()
//
// iOS Safari는 사용자 탭 안에서 재생을 시작한 요소만 이후 자동 재생을 허용한다.
// 그래서 음성·종·효과음은 요소 하나를 돌려 쓰고, play()는 호출한 자리에서 바로 시작한다.
(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  // start: 호출 뒤 시작까지, stall: 진행이 멈춘 시간, total: 시작 뒤 전체 길이(ms)
  const LIMITS = {
    voice: { start: 4000, stall: 3000, total: 15000 },
    cue: { start: 800, stall: 1000, total: 3000 },
    effect: { start: 250, stall: 250, total: 250 }
  };

  function setRate(element, rate) {
    element.preservesPitch = true;
    element.webkitPreservesPitch = true;
    element.defaultPlaybackRate = rate; // src를 바꾸면 playbackRate가 이 값으로 돌아간다.
    element.playbackRate = rate;
  }

  // 재생을 요청하고 거절을 한곳으로 모은다. 옛 브라우저는 약속 객체를 주지 않는다.
  function request(element, onReject) {
    try {
      const promise = element.play();
      if (promise && typeof promise.catch === 'function') promise.catch(onReject);
    } catch (error) {
      onReject(error);
    }
  }

  NS.createPlayer = function createPlayer({ createAudio, clock }) {
    let voice = null;
    let cancel = null; // 지금 재생을 치우는 함수. 없으면 재생 중이 아니다.

    function stop() {
      if (!cancel) return;
      cancel();
      voice.pause();
    }

    function play({ src, rate = 1, role = 'voice' }, { onStart, onEnd, onFail }) {
      stop();
      voice = voice || createAudio('voice');
      const element = voice;
      const limit = LIMITS[role];
      const timers = {};
      let started = false;
      let position = 0;

      const arm = (name, ms, fn) => {
        clock.clearTimeout(timers[name]);
        timers[name] = clock.setTimeout(fn, ms);
      };
      const cleanUp = () => {
        cancel = null;
        for (const name of Object.keys(timers)) clock.clearTimeout(timers[name]);
        for (const type of Object.keys(listeners)) element.removeEventListener(type, listeners[type]);
      };
      const isCurrent = () => cancel === cleanUp;

      function begin() {
        if (started) return;
        started = true;
        clock.clearTimeout(timers.start);
        setRate(element, rate);
        arm('total', limit.total, fail);
        arm('stall', limit.stall, checkStall);
        if (onStart) onStart();
      }
      function progress() {
        if (element.currentTime === position) return false;
        position = element.currentTime;
        begin();
        if (isCurrent()) arm('stall', limit.stall, checkStall);
        return true;
      }
      function checkStall() {
        if (!progress()) fail();
      }
      function fail() {
        if (!isCurrent()) return; // 취소한 재생의 늦은 거절
        cleanUp();
        element.pause();
        onFail();
      }
      const listeners = {
        playing: begin,
        timeupdate: progress,
        ended() {
          if (element.ended === false) return;
          begin();
          if (!isCurrent()) return;
          cleanUp();
          onEnd();
        },
        error() {
          if (element.error !== null) fail();
        }
      };

      cancel = cleanUp;
      for (const type of Object.keys(listeners)) element.addEventListener(type, listeners[type]);
      arm('start', limit.start, fail);
      setRate(element, rate);
      element.src = src;
      setRate(element, rate);
      request(element, fail);
    }

    let music = null;
    let musicSrc = null;
    let musicTurn = 0; // 요청마다 바뀐다. 이전 요청의 늦은 거절을 버린다.
    let musicOn = false;

    function playMusic(src) {
      if (musicOn && !music.paused) return;
      if (!music) {
        music = createAudio('music');
        music.loop = true;
        music.addEventListener('error', () => {
          if (music.error === null) return;
          musicOn = false;
          musicSrc = null; // 다음 허용된 동작에서 파일부터 다시 읽는다.
        });
      }
      if (musicSrc !== src) {
        musicSrc = src;
        music.src = src;
      }
      const turn = (musicTurn += 1);
      musicOn = true;
      request(music, () => {
        if (turn === musicTurn) musicOn = false;
      });
    }

    function stopMusic() {
      musicOn = false;
      musicTurn += 1;
      if (music) music.pause();
    }

    return { play, stop, playMusic, stopMusic };
  };
})(globalThis);
