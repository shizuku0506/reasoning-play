// 진행 엔진. 상태·동작 계약은 docs/ARCHITECTURE.md, 판정과 저장은 docs/DATA.md를 따른다.
//
// NS.createGame({ episode, appId, appVersion, store, player, clock, random, uuid })
//   → { getState(), subscribe(fn), dispatch(action) }
//   clock → { now(), setTimeout(fn, ms), clearTimeout(id) }, random() → [0, 1), uuid() → 문자열
//
// 소리는 '묶음(run)' 단위로 재생한다. 창이 열리거나 화면이 가려지면 멈추고, 돌아오면 묶음 처음부터 다시 한다.
//   items   { effect } 장식 효과음 | { cue } 대본의 종 | { line, rate, early, earlyOnStart, optional } 대사
//   onStart 대사가 실제로 들리기 시작할 때    onEnd  묶음이 끝났을 때
//   toText  같은 묶음을 글로 바꿀 때          onFail 있으면 음성 오류 창 대신 부른다
(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  const SLOW_RATE = 0.85;
  const BELL_MS = 800;
  const MAX_HELP = 5;
  const MAX_TRIES = 50;

  NS.createGame = function createGame({ episode, appId, appVersion, store, player, clock, random, uuid }) {
    const { lines, reactions } = episode;
    const totalSteps = episode.steps.length + 2;
    const subscribers = new Set();

    let settings = store.getSettings();
    let screen = 'home';
    let phase = 'idle';
    let overlays = [];
    let epoch = 1;
    let play = null; // 저장하는 판 기록
    let s = blankPlay(); // 저장하지 않는 판의 진행

    // 지금 재생. turn이 바뀌면 이전 재생에서 늦게 온 알림을 버린다.
    let turn = 0;
    let current = null;
    let currentStarted = false;
    let speaking = null;
    let bell = null;
    let bellTimer = null;

    function blankPlay() {
      return {
        run: null, // 재생 중이거나 창 때문에 멈춘 묶음
        index: -1, step: null, rec: null, order: [], // 2~4단계의 순번, 이야기 데이터, 기록, 확정한 배치
        guide: null, // 안내 면의 글을 만드는 함수
        notice: false, reactionText: false,
        stamped: false, desk: null, drawing: null, paw: null, sticker: null
      };
    }

    const isText = () => play !== null && play.mode === 'text';
    const topOverlay = () => (overlays.length ? overlays[overlays.length - 1] : null);
    const at = (name, ...phases) => overlays.length === 0 && screen === name && phases.includes(phase);
    const inProgress = () => ['check', 'stamp', 'question', 'finish'].includes(screen);

    // ── 저장 ─────────────────────────────────────────────

    function save(endReason) {
      if (play.end !== null) return; // 결과를 확정한 판
      play.updated = clock.now();
      if (endReason) {
        play.endReason = endReason;
        play.end = play.updated;
      }
      store.savePlay(play);
    }

    // ── 소리 ─────────────────────────────────────────────

    const say = (line, more) => ({ line, ...more });
    const sayAll = (ids, more) => ids.map((id) => say(id, more));

    function halt() {
      turn += 1;
      player.stop();
      clock.clearTimeout(bellTimer);
      current = speaking = bell = null;
      currentStarted = false;
    }

    function startRun(run) {
      s.run = run;
      playItem(run, 0);
    }

    function dropRun() {
      halt();
      s.run = null;
    }

    function playItem(run, index) {
      halt();
      if (index === run.items.length) {
        s.run = null;
        run.onEnd();
        return;
      }
      const item = run.items[index];
      const mine = turn;
      const guard = (fn) => () => {
        if (mine === turn) transact(fn);
      };
      const next = guard(() => playItem(run, index + 1));
      current = item;

      if (item.effect) {
        if (item.used || !settings.sfx) {
          playItem(run, index + 1);
          return;
        }
        item.used = true; // 묶음을 다시 재생해도 장식음은 한 번뿐이다.
        player.play({ src: NS.assets.sfx(item.effect), role: 'effect' }, { onEnd: next, onFail: next });
      } else if (item.cue) {
        const showBell = () => {
          bell = 'visual';
          bellTimer = clock.setTimeout(next, BELL_MS);
        };
        if (!settings.sfx) {
          showBell();
          return;
        }
        bell = 'sound';
        player.play({ src: NS.assets.sfx(item.cue), role: 'cue' }, { onEnd: next, onFail: guard(showBell) });
      } else {
        speaking = lines[item.line].speaker;
        player.play({ src: NS.assets.voice(episode, item.line), rate: item.rate, role: 'voice' }, {
          onStart: guard(() => {
            currentStarted = true;
            if (run.onStart) run.onStart();
          }),
          onEnd: next,
          onFail: guard(() => failVoice(run, index))
        });
      }
    }

    // 대사 실패는 모두 센다. 제안과 반응의 실패만 진행을 막지 않는다. 확정한 판에는 쓰지 않는다.
    function failVoice(run, index) {
      halt();
      if (play.end === null) {
        play.audioErrors += 1;
        save();
      }
      if (run.items[index].optional) playItem(run, index + 1);
      else if (run.onFail) {
        s.run = null;
        run.onFail();
      } else overlays.push('audioError');
    }

    // 지시·질문 음성이 끝나기 전의 새 누름만 이른 탭이다.
    const isEarly = () => overlays.length === 0 && current !== null && Boolean(current.early) &&
      (currentStarted || !current.earlyOnStart);

    const musicAllowed = () => settings.bgm && (screen === 'home' || (screen === 'complete' && phase === 'idle' && !isText()));

    function refreshMusic() {
      if (musicAllowed()) player.playMusic(NS.assets.music());
      else player.stopMusic();
    }

    // ── 창 ───────────────────────────────────────────────

    function openOverlay(name) {
      halt();
      overlays = overlays.filter((item) => item !== name).concat(name);
    }

    function closeOverlay() {
      overlays.pop();
      if (overlays.length === 0 && s.run) playItem(s.run, 0);
    }

    // ── 판과 단계 ─────────────────────────────────────────

    function nextVariant(last) {
      const list = episode.variantOrder;
      return list[(list.indexOf(last) + 1) % list.length];
    }

    function startPlay(variant) {
      dropRun();
      // 완료 화면의 음악은 탭 없이 이어진다. iOS가 허용하도록 이 탭 안에서 음악 요소를 열고 바로 멈춘다.
      if (settings.bgm) player.playMusic(NS.assets.music());
      player.stopMusic();
      s = blankPlay();
      const now = clock.now();
      play = {
        v: 1, app: appId, appVersion,
        id: uuid(), at: now, updated: now, end: null,
        episodeId: episode.id, rev: episode.rev, variant, theme: settings.theme,
        stage: 1, endReason: 'left', soundCheck: 'pending',
        mode: 'pending', textReason: null, audioErrors: 0,
        steps: [], placement: null
      };
      save();
      screen = 'check';
      playCheck();
    }

    function playCheck() {
      phase = 'playing';
      startRun({ items: [say(episode.check.line)], onEnd: () => { phase = 'ready'; } });
    }

    function enterStep(index) {
      dropRun();
      s.index = index;
      s.step = episode.variants[play.variant][episode.steps[index]];
      s.order = shuffle(Object.values(s.step.options));
      s.guide = null;
      s.reactionText = false;
      s.desk = null;
      s.rec = {
        step: episode.steps[index], modeStart: play.mode, modeEnd: play.mode,
        order: [], help: 0, asks: 0, guidedAsks: 0, autoReplays: 0,
        earlyTap: false, attempts: 0, tries: []
      };
      play.stage = index + 2;
      play.steps.push(s.rec);
      save();
    }

    function shuffle(ids) {
      const list = ids.slice();
      for (let i = list.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    }

    // 도장은 첫 과제 단계의 시작이다.
    function startStamp() {
      enterStep(0);
      screen = 'stamp';
      const ready = () => { phase = 'ready'; };
      if (isText()) {
        ready();
        return;
      }
      phase = 'playing';
      startRun({ items: [say(episode.stamp.line)], onEnd: ready, toText: ready });
    }

    function presentStep(effects) {
      screen = 'question';
      const afterIntro = () => {
        if (s.step.needsAsk) phase = 'askGate';
        else openAnswer();
      };
      if (isText()) {
        afterIntro();
        return;
      }
      phase = 'presenting';
      // 원문 묶음에 없는 화자의 말은 지시·질문이 아니라 반응이다. 이른 탭으로 보지 않는다.
      const asking = s.step.source.map((id) => lines[id].speaker);
      const intro = s.step.intro.map((item) => ({ ...item, early: !item.line || asking.includes(lines[item.line].speaker) }));
      startRun({ items: [...effects, ...intro], onEnd: afterIntro, toText: afterIntro });
    }

    function openAnswer() {
      phase = 'answer';
      s.guide = null;
      if (s.rec.order.length) return;
      s.rec.order = s.order; // 보기를 처음 보인 때에만 배치를 기록한다.
      save();
    }

    function openGuide(buildEntries) {
      phase = 'guide';
      s.guide = buildEntries;
    }

    function startFinish() {
      dropRun();
      s.step = s.rec = null;
      s.desk = null;
      play.stage = totalSteps;
      save();
      screen = 'finish';
      const ready = () => { phase = 'ready'; };
      if (isText()) {
        ready();
        return;
      }
      phase = 'playing';
      startRun({ items: [say(episode.finish.line)], onEnd: ready, toText: ready });
    }

    // ── 과제 동작 ─────────────────────────────────────────

    // 글 경로는 안내 면으로, 듣기는 음성으로 다시 들려준다. 끝나면 답 대기로 돌아간다.
    function replay(run, guide) {
      if (isText()) {
        openGuide(guide);
        return;
      }
      phase = 'replaying';
      startRun({ onEnd: openAnswer, toText: () => openGuide(guide), ...run });
    }

    function ask() {
      if (phase === 'askGate') s.rec.guidedAsks = 1;
      else s.rec.asks += 1;
      save();
      replay(
        { items: sayAll([reactions.ask, ...s.step.source], { early: true }) },
        () => [lineEntry('request', reactions.ask), ...sourceEntries()]
      );
    }

    function choose({ id }) {
      if (!s.order.includes(id) || isHidden(id)) return false;
      const { rec, step } = s;
      const correct = id === step.options.answer;
      rec.attempts += 1;
      rec.tries.push({
        n: rec.attempts, choice: id, correct, help: rec.help, mode: play.mode, asks: rec.asks, earlyTap: rec.earlyTap
      });
      if (rec.tries.length > MAX_TRIES) rec.tries.splice(1, 1); // 첫 시도와 최근 49개
      if (correct) showResult();
      else retry();
      save();
      return true;
    }

    function showResult() {
      const { desk, drawing, sticker } = s.step.result;
      if (desk) s.desk = desk;
      if (drawing) s.drawing = drawing;
      if (sticker) s.paw = sticker;
      phase = 'reaction';
      playReaction([say(s.step.ok)], () => {});
    }

    function retry() {
      const { rec, step } = s;
      rec.autoReplays += 1;
      const offer = rec.attempts === 2 && isOffered();
      const source = sayAll(step.source, { early: true });
      source[0].earlyOnStart = true;
      const items = [say(reactions.retry), ...source];
      if (offer) items.push(say(reactions.offer, { optional: true }));
      replay({ items }, () => [
        entry('retry', lines[reactions.retry].speaker, [[{ text: reactions.retryText }]]),
        ...sourceEntries(),
        ...(offer ? [lineEntry('offer', reactions.offer)] : [])
      ]);
    }

    function hint() {
      const { rec, step } = s;
      const level = Math.min(rec.help + 1, MAX_HELP);
      const raise = () => {
        if (rec.help >= level) return;
        rec.help = level;
        save();
      };
      const showText = () => {
        raise();
        if (level === 2) openGuide(() => [lineEntry('easy', step.easy)]);
        else if (level === 5) openGuide(() => [lineEntry('model', step.model)]);
        else openAnswer();
      };
      if (isText() || level === 4) {
        showText();
        return;
      }
      if (level === 3) raise();
      const items = {
        1: () => sayAll(step.source, { early: true, rate: SLOW_RATE }),
        2: () => [say(step.easy, { early: true })],
        3: () => sayAll(step.source, { early: true }),
        5: () => [say(step.model, { early: true })]
      }[level]();
      phase = 'replaying';
      startRun({ items, onStart: raise, onEnd: openAnswer, toText: showText });
    }

    const isHidden = (id) => s.rec.help >= 4 && id !== s.step.options.answer && id !== s.step.options.same;

    function isOffered() {
      return s.rec !== null && s.rec.attempts >= 2 && s.rec.help < MAX_HELP;
    }

    // 반응 음성의 실패는 글로 보여 주고 진행을 막지 않는다.
    function playReaction(items, done) {
      s.reactionText = false;
      if (isText()) {
        done();
        return;
      }
      startRun({ items, onEnd: done, onFail: () => { s.reactionText = true; done(); } });
    }

    function next() {
      if (s.index + 1 < episode.steps.length) {
        enterStep(s.index + 1);
        presentStep([]);
      } else startFinish();
    }

    function place({ position }) {
      const chosen = episode.finish.positions.find((item) => item.id === position);
      if (!chosen) return false;
      s.sticker = s.paw;
      s.paw = null;
      play.placement = position;
      save('complete');
      screen = 'complete';
      phase = 'reaction';
      playReaction([{ effect: 'stick' }, say(chosen.line)], () => {
        phase = 'idle';
        refreshMusic();
      });
      return true;
    }

    // ── 전환 ─────────────────────────────────────────────

    function switchToText(reason) {
      const { run } = s;
      dropRun();
      play.mode = 'text';
      play.textReason = reason;
      if (s.rec) s.rec.modeEnd = 'text';
      if (screen === 'check') {
        play.soundCheck = reason === 'error' ? 'error' : 'text';
        s.notice = true;
        startStamp();
      } else if (run && run.toText) run.toText();
      save();
    }

    function leave() {
      dropRun();
      player.stopMusic();
      overlays = [];
      screen = 'ended';
      phase = 'idle';
    }

    function goHome() {
      dropRun();
      play = null;
      s = blankPlay();
      screen = 'home';
      phase = 'idle';
      refreshMusic();
    }

    function hide() {
      if (inProgress()) {
        openOverlay('resume');
        save();
        return;
      }
      if (screen === 'complete') phase = 'idle'; // 완료 반응은 돌아와도 다시 재생하지 않는다.
      dropRun();
      player.stopMusic();
    }

    function changeSettings(change) {
      const nextSettings = { ...settings, ...change };
      if (!store.saveSettings(nextSettings)) return false;
      settings = nextSettings;
      refreshMusic();
      return true;
    }

    // ── 동작 표 ──────────────────────────────────────────
    // can: 지금 받을 수 있는가. epoch: 누르기 시작한 때의 epoch가 현재와 같아야 하는가.
    // run이 false를 돌려주면 받지 않은 것이며 그때까지 아무것도 바꾸지 않는다.

    const onHome = () => screen === 'home';
    const always = () => true;
    const actions = {
      start: { can: onHome, run: () => startPlay(nextVariant(store.lastCompletedVariant(episode.id))) },
      setTheme: { can: onHome, run: ({ theme }) => changeSettings({ theme }) },
      setBgm: { can: onHome, run: ({ on }) => changeSettings({ bgm: on }) },
      setSfx: { can: onHome, run: ({ on }) => changeSettings({ sfx: on }) },
      gesture: { can: musicAllowed, run: refreshMusic },

      hearYes: {
        epoch: true,
        can: () => at('check', 'ready'),
        run() {
          play.soundCheck = 'yes';
          play.mode = 'audio';
          startStamp();
        }
      },
      hearAgain: { epoch: true, can: () => at('check', 'ready'), run: playCheck },

      stamp: {
        epoch: true,
        can: () => at('stamp', 'ready'),
        run() {
          s.stamped = true;
          presentStep([{ effect: 'stamp' }]);
        }
      },
      ask: { epoch: true, can: () => at('question', 'askGate', 'answer'), run: ask },
      hint: { epoch: true, can: () => at('question', 'answer'), run: hint },
      choose: { epoch: true, can: () => at('question', 'answer'), run: choose },
      showOptions: { epoch: true, can: () => at('question', 'guide'), run: openAnswer },
      next: { epoch: true, can: () => at('question', 'reaction'), run: next },
      place: { epoch: true, can: () => at('finish', 'ready'), run: place },

      toText: {
        can: () => overlays.length === 0 && inProgress() && !isText(),
        run: () => switchToText('user')
      },
      quit: {
        can: () => screen === 'complete' || (inProgress() && topOverlay() !== 'quit'),
        run() {
          if (screen === 'complete') leave();
          else openOverlay('quit');
        }
      },

      quitCancel: { can: () => topOverlay() === 'quit', run: closeOverlay },
      quitConfirm: {
        can: () => topOverlay() === 'quit',
        run() {
          save('quit');
          leave();
        }
      },
      resume: { can: () => topOverlay() === 'resume', run: closeOverlay },
      retryAudio: { can: () => topOverlay() === 'audioError', run: closeOverlay },
      textFromError: {
        can: () => topOverlay() === 'audioError',
        run() {
          overlays.pop();
          switchToText('error');
        }
      },

      restart: { can: () => screen === 'complete', run: () => startPlay(nextVariant(play.variant)) },
      home: { can: () => screen === 'complete' || screen === 'ended', run: goHome },

      hidden: { can: always, run: hide },
      visible: { can: always, run() {} }, // 가려질 때 이미 멈추고 복귀 창을 열어 두었다.
      taskDown: {
        can: isEarly,
        run() {
          if (s.rec.earlyTap) return;
          s.rec.earlyTap = true;
          save();
        }
      }
    };

    // ── 상태 만들기 ───────────────────────────────────────

    const entry = (kind, speaker, rows) => ({
      kind, speaker, name: speaker ? episode.speakers[speaker].name : null, rows
    });
    const lineEntry = (kind, id) => entry(kind, lines[id].speaker, [[{ text: lines[id].text }]]);

    // 도움 1부터 구절마다 줄을 바꾸고, 3부터 질문의 초점을 강조한다. 글 경로에만 적용한다.
    function sourceRows(id, help) {
      const { text } = lines[id];
      const { focus, phrases } = s.step;
      const parts = (help >= 1 && phrases && phrases[id]) || [text];
      const marked = help >= 3 && focus.line === id;
      const markFrom = marked ? text.indexOf(focus.text) : -1;
      const markTo = markFrom + (marked ? focus.text.length : 0);
      let cursor = 0;
      return parts.map((part) => {
        const from = text.indexOf(part, cursor);
        const to = (cursor = from + part.length);
        const clamp = (value) => Math.min(Math.max(value, from), to);
        const cuts = marked ? [from, clamp(markFrom), clamp(markTo), to] : [from, to];
        const row = [];
        for (let i = 0; i + 1 < cuts.length; i += 1) {
          if (cuts[i] === cuts[i + 1]) continue;
          const piece = { text: text.slice(cuts[i], cuts[i + 1]) };
          if (i === 1) piece.strong = true;
          row.push(piece);
        }
        return row;
      });
    }

    // 원문을 다시 내기 전에는 첫 제시에 나온 글만 쓴다. 3단계에 이전 정답이 남지 않게 한다.
    function sourceEntries() {
      const { rec, step } = s;
      const repeated = rec.asks || rec.guidedAsks || rec.autoReplays || rec.help;
      const ids = repeated ? step.source : step.intro.filter((item) => item.line).map((item) => item.line);
      return ids.map((id) => entry('source', lines[id].speaker, sourceRows(id, isText() ? rec.help : 0)));
    }

    function answerEntries() {
      const { help } = s.rec;
      if (!isText() && help < 3) return [];
      const list = sourceEntries();
      if (isText() && (help === 2 || help === 3)) list.push(lineEntry('easy', s.step.easy));
      if (help === 4) list.push(entry('note', null, [[{ text: reactions.narrowText }]]));
      if (help === 5) list.push(lineEntry('model', s.step.model));
      return list;
    }

    function introEntries() {
      if (!s.step.textIntro) return sourceEntries();
      return s.step.textIntro.map(({ speaker, segments }) => entry('source', speaker, [segments.map((item) => ({ ...item }))]));
    }

    function buildEntries() {
      const reactionShown = isText() || s.reactionText;
      if (screen === 'stamp' && isText()) {
        const notice = s.notice ? [entry('info', null, [[{ text: episode.check.textNotice }]])] : [];
        return [...notice, lineEntry('prompt', episode.stamp.line)];
      }
      if (screen === 'question') {
        if (phase === 'askGate' && isText()) return introEntries();
        if (phase === 'answer' || phase === 'replaying') return answerEntries();
        if (phase === 'guide') return s.guide();
        if (phase === 'reaction' && reactionShown) return [lineEntry('reaction', s.step.ok)];
      }
      if (screen === 'finish' && isText()) return [lineEntry('prompt', episode.finish.line)];
      if (screen === 'complete' && reactionShown) {
        return [lineEntry('reaction', episode.finish.positions.find((item) => item.id === play.placement).line)];
      }
      return [];
    }

    function buildOptions() {
      if (screen !== 'question' || !(phase === 'answer' || phase === 'replaying') || !s.rec.order.length) return null;
      return {
        enabled: at('question', 'answer'),
        slots: s.rec.order.map((id) => (isHidden(id) ? { hidden: true } : {
          id, label: episode.items[id].label, hidden: false,
          highlight: s.rec.help >= MAX_HELP && id === s.step.options.answer
        }))
      };
    }

    function buildStep() {
      if (screen === 'home' || screen === 'ended') return null;
      let id = 'finish';
      let number = totalSteps;
      if (screen === 'check') [id, number] = ['check', 1];
      else if (screen === 'stamp' || screen === 'question') [id, number] = [episode.steps[s.index], s.index + 2];
      return { id, number, total: totalSteps, title: episode.titles[id] };
    }

    function buildHelp() {
      const level = s.rec ? s.rec.help : 0;
      const label = level === 0 ? '힌트' : level < MAX_HELP ? '다음 힌트' : '답 다시 보기';
      return { level, label, offered: screen === 'question' && phase !== 'reaction' && isOffered() };
    }

    function buildScene(entries) {
      let teacher = null;
      let mong = s.paw ? 'paw' : 'idle';
      if (screen === 'home') teacher = 'idle';
      if (screen === 'check') [teacher, mong] = ['idle', null];
      if (screen === 'question') {
        const talks = phase === 'presenting'
          ? s.step.intro.some((item) => item.line && lines[item.line].speaker === 'teacher')
          : speaking === 'teacher' || (isText() && entries.some((item) => item.speaker === 'teacher'));
        if (talks) teacher = 'hand';
        else if (phase !== 'presenting') teacher = 'idle';
      }
      return {
        teacher, mong,
        paper: {
          stamp: s.stamped, drawing: s.drawing, sticker: s.sticker, placement: play ? play.placement : null
        },
        desk: s.desk, paw: s.paw
      };
    }

    // 부를 때마다 새로 만든다. 듣는 중의 자막, 가려진 낱말, 3단계의 지난 정답은 넣지 않는다.
    function getState() {
      const entries = buildEntries();
      const can = {};
      for (const type of Object.keys(actions)) can[type] = Boolean(actions[type].can());
      return {
        screen, phase, overlay: topOverlay(), epoch,
        settings: { ...settings }, theme: play ? play.theme : settings.theme, storage: store.getStatus(),
        step: buildStep(), mode: play ? play.mode : 'pending',
        speaking, bell, entries,
        options: buildOptions(),
        positions: screen !== 'finish' ? null : {
          enabled: at('finish', 'ready'),
          items: episode.finish.positions.map(({ id, label }) => ({ id, label }))
        },
        help: buildHelp(), can, scene: buildScene(entries)
      };
    }

    // ── 알림 ─────────────────────────────────────────────

    let depth = 0;
    let emitting = false;
    let emitAgain = false;

    const meaning = () => [
      play && play.id, screen, phase, s.index, play && play.mode, topOverlay(), s.rec && s.rec.help
    ].join('|');
    let lastMeaning = meaning();

    // 동작 하나 또는 소리 알림 하나를 끝까지 처리한 뒤 한 번만 알린다.
    function transact(fn) {
      let accepted = false;
      depth += 1;
      try {
        accepted = fn() !== false;
      } finally {
        depth -= 1;
      }
      if (accepted && depth === 0) {
        if (meaning() !== lastMeaning) {
          lastMeaning = meaning();
          epoch += 1;
        }
        emit();
      }
      return accepted;
    }

    function emit() {
      emitAgain = true;
      if (emitting) return;
      emitting = true;
      try {
        while (emitAgain) {
          emitAgain = false;
          for (const fn of [...subscribers]) fn(getState());
        }
      } finally {
        emitting = false;
      }
    }

    function dispatch(action) {
      const rule = Object.prototype.hasOwnProperty.call(actions, action.type) ? actions[action.type] : null;
      if (!rule || !rule.can()) return false;
      if (rule.epoch && action.epoch !== epoch) return false;
      return transact(() => {
        if (rule.run(action) === false) return false;
        if (rule.epoch) epoch += 1; // 같은 누름이 두 번 와도 한 번만 받는다.
        return true;
      });
    }

    return {
      getState,
      dispatch,
      subscribe(fn) {
        subscribers.add(fn);
        return () => subscribers.delete(fn);
      }
    };
  };
})(globalThis);
