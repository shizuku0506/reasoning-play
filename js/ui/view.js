(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  const THEMES = [['forest', '숲속'], ['cloud', '구름'], ['space', '우주']];
  const LISTENING = '듣는 중';
  const LISTENING_TO = '이야기 듣는 중'; // 이름 뒤에 붙는다. ‘몽이 듣는 중’이면 몽이가 듣는 것으로 읽힌다
  // 스크롤이 될 수 있는 화면에서 손가락이 누름인지 스크롤인지 가리는 시간
  const SCROLL_WAIT_MS = 160;

  NS.createView = function createView(rootEl, { episode, dispatch }) {
    const { h, text, attr, children } = NS.dom;
    const { drawings, assets } = NS;
    const doc = rootEl.ownerDocument;
    const win = doc.defaultView;
    const pictures = NS.createPictures();
    const gate = NS.createPressGate();
    const specs = new WeakMap(); // 버튼 → { key, act }

    let state = null;
    let guardianOpen = false;
    let opener = null;        // 창을 연 버튼. 닫히면 초점을 돌려준다
    let lastPressed = null;
    let shownPlace = null;    // 마지막으로 그린 화면·단계
    let shownOverlay = null;

    pictures.preload([
      ...['teacher', 'teacher-hand', 'mong', 'mong-paw'].map(assets.cast),
      ...Object.keys(episode.items).map(assets.item), assets.item('paw')
    ]);

    /* ── 버튼 ─────────────────────────────────── */

    /** act는 보낼 동작 { type, … } 또는 화면 안에서만 도는 함수다. */
    function button(className, act, ...content) {
      const el = h('button', { type: 'button', class: 'btn ' + className }, h('span', { class: 'face' }, ...content));
      bind(el, act);
      return el;
    }
    function bind(el, act) {
      specs.set(el, { act, key: typeof act === 'function' ? className(el) : JSON.stringify(act) });
    }
    const className = (el) => 'local:' + el.getAttribute('class');
    // disabled 속성을 쓰면 누름 이벤트가 사라지는 브라우저가 있어 aria-disabled로만 잠근다.
    const enable = (el, on) => attr(el, 'aria-disabled', on ? null : 'true');
    const isEnabled = (el) => el.getAttribute('aria-disabled') !== 'true' && !el.closest('[inert]');
    const can = (type) => !!(state.can && state.can[type]);
    const label = (value) => h('span', { class: 'label' }, value);

    const simple = (cls, type, value) => button(cls, { type }, label(value));
    const castPic = (cls, id) => {
      const pic = pictures.frame(cls);
      pic.set(assets.cast(id), () => drawings.cast(id));
      return pic.el;
    };

    /* ── 진행 화면의 뼈대 ─────────────────────── */

    const title = h('h1', { class: 'title', tabindex: '-1' });
    const countNow = h('span', { 'aria-hidden': 'true' });
    const countSay = h('span', { class: 'sr' });
    const count = h('span', { class: 'count' }, countNow, countSay);
    const toTextTop = simple('small', 'toText', '글로 전환');
    const textMode = h('span', { class: 'text-mode' }, '글로 보는 중');
    const quitTop = simple('small quit', 'quit', '그만하기');
    const topbar = h('header', { class: 'topbar' });
    const heading = h('div', { class: 'heading' }, title, count);
    const tools = h('div', { class: 'tools' });

    const cueWho = h('b', { class: 'cue-who' });
    const cueText = h('span', { class: 'cue-text' });
    const cueIcon = h('span', { class: 'cue-icon' });
    const cue = h('p', { class: 'cue' }, cueIcon, cueWho, cueText);
    const scene = NS.createScene({ pictures, episode });
    const lines = h('div', { class: 'lines' });
    const talk = h('section', { class: 'talk', 'aria-label': '이야기' });
    const task = h('section', { class: 'task' });
    const dock = h('div', { class: 'dock' });
    const page = h('main', { class: 'page play' }, topbar, talk);

    const stampPic = pictures.frame('mini-paw');
    stampPic.set(assets.item('paw'), drawings.paw);
    const stampBtn = button('primary stamp-btn', { type: 'stamp' }, stampPic.el, label('도장 찍기'));
    const askBtn = button('ask', { type: 'ask' }, castPic('mini', 'teacher'), label('선생님께 다시 묻기'));
    const hintOffer = h('span', { class: 'offer' });
    const hintLabel = label('');
    const hintBtn = button('hint', { type: 'hint' }, h('span', { class: 'stack' }, hintOffer, hintLabel));
    const hearYes = simple('primary', 'hearYes', '잘 들려요');
    const hearAgain = simple('plain', 'hearAgain', '한 번 더');
    const toTextCheck = simple('plain', 'toText', '글로 할래요');
    const showOptions = simple('primary', 'showOptions', '보기로');
    const next = simple('primary', 'next', '다음');
    const restart = simple('primary', 'restart', '또 하기');
    const goHome = simple('plain', 'home', '처음으로');
    const quitDock = simple('plain quit-dock', 'quit', '그만하기');

    /* ── 보기 네 칸과 위치 네 칸 ──────────────── */

    const cells = [0, 1, 2, 3].map(() => ({ el: h('div', { class: 'cell' }), id: null, btn: null }));
    const optionGrid = h('div', { class: 'grid options', role: 'group', 'aria-label': '보기' }, ...cells.map((x) => x.el));

    function drawOptions(options) {
      options.slots.forEach((slot, i) => {
        const cell = cells[i];
        const id = slot.hidden ? null : slot.id;
        if (id !== cell.id) {
          cell.id = id;
          cell.btn = null;
          if (id) {
            const pic = pictures.frame('item');
            // 이름표가 늘 옆에 있으므로 그림이 없으면 칸을 비우고 이름표를 키운다.
            pic.set(assets.item(id), null);
            cell.mark = h('span', { class: 'mark' }, drawings.paw());
            cell.note = h('span', { class: 'sr' });
            cell.btn = button('card', { type: 'choose', id }, pic.el, label(slot.label), cell.mark, cell.note);
          }
          children(cell.el, [cell.btn]);
        }
        if (cell.btn) {
          enable(cell.btn, options.enabled);
          attr(cell.btn, 'data-lit', slot.highlight ? '' : null);
          text(cell.note, slot.highlight ? ', 알려 준 답' : '');
        }
      });
    }

    const places = new Map();
    const placeGrid = h('div', { class: 'grid places', role: 'group', 'aria-label': '스티커 자리' });
    function drawPlaces(positions) {
      children(placeGrid, positions.items.map((item) => {
        if (!places.has(item.id)) {
          const btn = button('place', { type: 'place', position: item.id }, h('span', { class: 'spot', 'aria-hidden': 'true' }), label(item.label));
          attr(btn, 'data-at', item.id);
          places.set(item.id, btn);
        }
        const btn = places.get(item.id);
        enable(btn, positions.enabled);
        return btn;
      }));
    }

    /* ── 말풍선 ───────────────────────────────── */

    let linesKey = '[]';
    let balloons = [];
    function drawLines(entries) {
      const key = JSON.stringify(entries);
      if (key !== linesKey) {
        linesKey = key;
        balloons = [];
        let last = null;
        for (const entry of entries) {
          if (!last || last.speaker !== entry.speaker) {
            const body = h('div', { class: 'balloon' });
            const el = entry.speaker
              ? h('div', { class: 'say', 'data-who': entry.speaker },
                h('div', { class: 'who' }, castPic('mini', entry.speaker), h('span', { class: 'who-name' }, entry.name || episode.speakers[entry.speaker].name)), body)
              : h('div', { class: 'say narration' }, body);
            last = { speaker: entry.speaker, el, body };
            balloons.push(last);
          }
          last.body.append(h('p', { class: 'line', 'data-kind': entry.kind }, ...entry.rows.map((row) =>
            h('span', { class: 'row' }, ...row.map((seg) => {
              if (seg.bell) return h('span', { class: 'bell-chip' }, drawings.icon('bell'), seg.text);
              return seg.strong ? h('strong', { class: 'focus' }, seg.text) : seg.text;
            })))));
        }
        children(lines, balloons.map((b) => b.el));
      }
      for (const b of balloons) attr(b.el, 'data-speaking', state.speaking && b.speaker === state.speaking ? '' : null);
    }

    /* ── 지금 할 일 한 줄 ─────────────────────── */

    /** 듣는 중에는 누가 말하는지, 아니면 무엇을 하면 되는지. 답의 종류를 짐작하게 하는 말은 쓰지 않는다. */
    function cueOf(s) {
      if (s.bell) return { icon: 'bell', text: '딩동!' };
      if (s.speaking) return { icon: 'sound', who: s.speaking, text: LISTENING_TO };
      if (['playing', 'presenting', 'replaying'].includes(s.phase)) return { icon: 'sound', text: LISTENING };
      if (s.screen === 'check') return { text: '잘 들렸어? 아래에서 골라 줘.' };
      if (s.screen === 'stamp') return { text: '도장을 콕 찍어 봐!' };
      if (s.screen === 'finish') return { text: '어디에 붙일까?' };
      if (s.screen === 'complete') return { text: '내 그림이 다 됐어!' };
      if (s.screen === 'question') {
        if (s.phase === 'askGate') return { icon: 'bell', text: '종소리에 한마디가 가렸어' };
        if (s.phase === 'answer') return { text: '하나를 골라 눌러 봐.' };
        if (s.phase === 'guide') return { text: '다 읽으면 ‘보기로’를 눌러 봐.' };
        if (s.phase === 'reaction') return { text: '다 됐으면 ‘다음’을 눌러 봐.' };
      }
      return null;
    }
    /** 글이 이미 같은 일을 하고 있으면 한 줄을 겹쳐 띄우지 않는다. */
    function cueShown(s, now) {
      if (!now) return false;
      if (!s.entries.length) return true;
      if (s.bell || s.phase === 'askGate' || s.screen === 'finish') return true;
      return !!s.speaking && !s.entries.some((x) => x.speaker === s.speaking);
    }
    let cueKey = null;
    function drawCue(now) {
      const key = JSON.stringify(now);
      if (key === cueKey || !now) return;
      cueKey = key;
      children(cueIcon, [now.icon ? drawings.icon(now.icon) : null]);
      text(cueWho, now.who ? episode.speakers[now.who].name : '');
      text(cueText, now.text);
      attr(cue, 'data-who', now.who || null);
      attr(cue, 'data-icon', now.icon || null);
    }

    const live = h('div', { class: 'sr', 'aria-live': 'polite', role: 'status' });

    /* ── 홈 ───────────────────────────────────── */

    const start = simple('primary start', 'start', '시작하기');
    const themeBtns = THEMES.map(([id, name]) => {
      const btn = button('theme-btn', { type: 'setTheme', theme: id }, drawings.chip(id), label(name), h('span', { class: 'tick' }, drawings.icon('check')));
      return { id, btn };
    });
    function toggle(name, type) {
      const word = h('span', { class: 'onoff', 'aria-hidden': 'true' });
      const btn = button('toggle ' + type, { type, on: true }, label(name), word);
      attr(btn, 'role', 'switch');
      return (on) => {
        attr(btn, 'aria-checked', on ? 'true' : 'false');
        text(word, on ? '켬' : '끔');
        bind(btn, { type, on: !on });
        enable(btn, can(type));
        return btn;
      };
    }
    const bgm = toggle('배경음악', 'setBgm');
    const sfx = toggle('효과음', 'setSfx');
    const guardianBtn = button('plain guardian-btn', () => { guardianOpen = true; opener = guardianBtn; render(state); }, label('보호자'));
    const settingsRow = h('div', { class: 'settings' });
    const homeTitle = h('h1', { class: 'home-title', tabindex: '-1' }, h('span', { class: 'sr' }, '두근두근 동물학교'),
      ...['두근두근', '동물학교'].map((part) => h('span', { class: 'bunting', 'aria-hidden': 'true' }, ...[...part].map((ch) => h('span', { class: 'flag' }, ch)))));
    const homeScene = NS.createScene({ pictures, episode });
    const homePage = h('main', { class: 'page home' },
      h('div', { class: 'cover' }, homeTitle, homeScene.el),
      h('div', { class: 'home-side' },
        h('p', { class: 'chapter' }, episode.title), start,
        h('div', { class: 'themes', role: 'group', 'aria-label': '테마' }, ...themeBtns.map((t) => t.btn)),
        settingsRow,
        h('p', { class: 'ai-note' }, '그림·목소리·음악은 AI로 만들었어요.')));

    function drawHome(s) {
      homeScene.update({ teacher: 'idle', mong: 'idle', paper: {} }, { mode: 'people', theme: s.theme, live: false });
      enable(start, can('start'));
      for (const t of themeBtns) {
        attr(t.btn, 'aria-pressed', t.id === s.settings.theme ? 'true' : 'false');
        enable(t.btn, can('setTheme'));
      }
      children(settingsRow, [bgm(s.settings.bgm), sfx(s.settings.sfx), guardianBtn]);
      return homePage;
    }

    /* ── 종료 ─────────────────────────────────── */

    const endTitle = h('h1', { class: 'end-title', tabindex: '-1' }, '오늘은 여기까지');
    const endScene = NS.createScene({ pictures, episode });
    const endHome = simple('primary', 'home', '처음으로');
    const endPage = h('main', { class: 'page ended' }, endTitle, endScene.el, h('div', { class: 'dock' }, endHome));
    function drawEnded(s) {
      endScene.update({ teacher: 'idle', mong: 'idle', paper: { stamp: true } }, { mode: 'people', theme: s.theme, live: false });
      enable(endHome, can('home'));
      return endPage;
    }

    /* ── 진행 화면 ────────────────────────────── */

    function drawPlay(s, samePlace) {
      const complete = s.screen === 'complete';
      text(title, complete ? `${episode.title} 완료` : s.step ? s.step.title : '');
      if (!complete && s.step) {
        text(countNow, `${s.step.number}/${s.step.total}`);
        text(countSay, `${s.step.total}단계 중 ${s.step.number}단계`);
      }
      children(heading, [title, complete ? null : count]);
      // 소리 확인은 아래쪽에, 완료는 아래쪽 ‘그만하기’에 같은 동작이 있다.
      const readable = s.screen !== 'check' && !complete;
      children(tools, [
        readable && s.mode === 'text' ? textMode : null,
        readable && s.mode !== 'text' && can('toText') ? toTextTop : null,
        complete ? null : quitTop
      ]);
      children(topbar, [heading, tools]);
      enable(quitTop, can('quit'));

      const now = cueOf(s);
      drawCue(now);
      drawLines(s.entries);
      attr(lines, 'aria-live', s.mode === 'text' ? 'polite' : 'off');
      const sc = s.scene || {};
      const paperFirst = ['stamp', 'finish', 'complete'].includes(s.screen)
        || (s.phase === 'reaction' && sc.paper && sc.paper.drawing && !sc.paw);
      scene.update(sc, { mode: paperFirst ? 'paper' : 'people', theme: s.theme, live: samePlace || complete });
      const showCue = cueShown(s, now);
      children(talk, [showCue ? cue : null, scene.el, s.entries.length ? lines : null]);

      let grid = null;
      if (s.options) { drawOptions(s.options); grid = optionGrid; }
      else if (s.positions) { drawPlaces(s.positions); grid = placeGrid; }
      children(task, [grid]);

      const buttons = dockOf(s);
      children(dock, buttons);
      attr(dock, 'data-count', buttons.length);
      children(page, [topbar, talk, grid ? task : null, buttons.length ? dock : null]);
      attr(page, 'data-layout', grid ? 'cards' : 'scene');
      attr(page, 'data-text', s.entries.length ? '' : null);
      return page;
    }

    function dockOf(s) {
      const on = (el, type) => { enable(el, can(type)); return el; };
      if (s.screen === 'check') return [on(hearYes, 'hearYes'), on(hearAgain, 'hearAgain'), on(toTextCheck, 'toText')];
      if (s.screen === 'stamp') return [on(stampBtn, 'stamp')];
      if (s.screen === 'complete') return [on(restart, 'restart'), on(goHome, 'home'), on(quitDock, 'quit')];
      if (s.screen !== 'question') return [];
      if (s.options) {
        text(hintLabel, s.help.label);
        const offered = s.help.offered;
        text(hintOffer, offered ? episode.lines[episode.reactions.offer].text + ' ' : '');
        attr(hintBtn, 'data-offered', offered ? '' : null);
        return [on(askBtn, 'ask'), on(hintBtn, 'hint')];
      }
      if (s.phase === 'askGate') return [on(askBtn, 'ask')];
      if (s.phase === 'guide') return [on(showOptions, 'showOptions')];
      if (s.phase === 'reaction') return [on(next, 'next')];
      return [];
    }

    /* ── 창 ───────────────────────────────────── */

    const dialogs = {
      quit: () => dialog('quit', '여기서 그만할까?', null, [simple('primary', 'quitCancel', '계속하기'), simple('plain', 'quitConfirm', '끝내기')], 'mong'),
      audioError: () => dialog('error', '소리가 안 나요', null, [simple('primary', 'retryAudio', '다시 재생'), simple('primary', 'textFromError', '글로 계속'), simple('plain', 'quit', '그만하기')], 'teacher'),
      resume: () => dialog('resume', '이어서 해 볼까?', null, [simple('primary', 'resume', '계속'), simple('plain', 'quit', '그만하기')], 'mong'),
      guardian: () => dialog('guardian', '보호자', [
        `앱 ${NS.APP_VERSION} · ${episode.title} 개정 ${episode.rev}`,
        '그림·목소리·음악은 AI로 만들었어요.',
        '최근 100판을 이 브라우저에 저장해요. 외부로 보내지 않아요.'
      ], [button('primary close-guardian', () => { guardianOpen = false; render(state); }, label('닫기'))])
    };
    const built = {};
    function dialog(kind, heading, notes, buttons, who) {
      const head = h('h2', { id: 'dialog-' + kind, tabindex: '-1' }, heading);
      const storage = h('p', { class: 'warn', hidden: true }, '이번 변경은 이 화면을 닫으면 사라져요.');
      const el = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': head.id, 'data-kind': kind },
        who ? castPic('dialog-face', who) : null, head, ...(notes || []).map((note) => h('p', { class: 'note' }, note)), storage,
        h('div', { class: 'dialog-buttons' }, ...buttons));
      return { el, buttons, storage };
    }
    const overlay = h('div', { class: 'overlay' });

    function drawOverlay(s) {
      const kind = s.overlay || (guardianOpen && s.screen === 'home' ? 'guardian' : null);
      if (kind) {
        const box = built[kind] || (built[kind] = dialogs[kind]());
        if (kind === 'guardian') attr(box.storage, 'hidden', s.storage.settings === 'memory' || s.storage.plays === 'memory' ? null : '');
        else for (const btn of box.buttons) enable(btn, can(specs.get(btn).act.type));
        children(overlay, [box.el]);
      }
      return kind;
    }

    /* ── 그리기 ───────────────────────────────── */

    const desk = h('div', { class: 'desk' });
    const farWall = pictures.frame('far');
    const stage = h('div', { class: 'stage' }, h('div', { class: 'far-wall', 'aria-hidden': 'true' }, farWall.el), desk);
    children(rootEl, [stage, live]);

    const focusable = (el) => !!(el && el.isConnected && !el.closest('[inert]'));
    function focusTitle() {
      const head = desk.querySelector('h1');
      if (head) head.focus({ preventScroll: true });
    }

    let says = null;
    function render(nextState) {
      const first = state === null;
      state = nextState;
      const s = state;
      if (s.screen !== 'home') guardianOpen = false;
      const place = s.screen === 'stamp' || s.screen === 'question' ? 'step:' + (s.step && s.step.id) : s.screen;
      const samePlace = place === shownPlace;
      const active = doc.activeElement;
      const hadFocus = active && active !== doc.body && rootEl.contains(active);

      attr(doc.documentElement, 'data-theme', s.theme);
      farWall.set(assets.theme(s.theme), null);
      const view = s.screen === 'home' ? drawHome(s) : s.screen === 'ended' ? drawEnded(s) : drawPlay(s, samePlace);
      children(desk, [view]);
      attr(stage, 'data-screen', s.screen);

      const kind = drawOverlay(s);
      if (kind && !shownOverlay && !opener) opener = hadFocus && stage.contains(active) ? active : lastPressed;
      children(rootEl, [stage, kind ? overlay : null, live]);
      stage.inert = !!kind;

      // 읽어 줄 말: 단계가 바뀌었을 때의 위치와 지금 할 일
      const now = s.screen === 'home' || s.screen === 'ended' ? null : cueOf(s);
      const say = kind || !now ? '' : (now.who ? episode.speakers[now.who].name + ' ' : '') + now.text;
      if (say !== says) { says = say; text(live, say); }

      if (!samePlace && !first) win.scrollTo(0, 0);
      if (kind) {
        if (kind !== shownOverlay || !overlay.contains(doc.activeElement)) built[kind].el.querySelector('h2').focus({ preventScroll: true });
      } else if (!samePlace) {
        opener = null;
        if (!first) focusTitle();
      } else if (shownOverlay) {
        if (focusable(opener)) opener.focus({ preventScroll: true }); else focusTitle();
        opener = null;
      } else if (hadFocus && !focusable(active)) focusTitle();
      shownPlace = place;
      shownOverlay = kind;
    }

    /* ── 입력 ─────────────────────────────────── */

    const buttonAt = (target) => (target && target.closest ? target.closest('button') : null);
    let pendingDown = null; // 스크롤일 수도 있는 누름
    function sendDown() {
      if (!pendingDown) return;
      win.clearTimeout(pendingDown.timer);
      const { epoch } = pendingDown;
      pendingDown = null;
      dispatch({ type: 'taskDown', epoch });
    }
    function dropDown() { if (pendingDown) { win.clearTimeout(pendingDown.timer); pendingDown = null; } }

    /** 과제 영역은 보기 칸이고, 보기가 아직 없으면 보기가 나올 자리인 이야기 면 전체다. */
    function onTask(target) {
      if (!state || state.screen !== 'question' || state.overlay) return false;
      if (state.options) return !state.options.enabled && task.contains(target);
      return talk.contains(target);
    }

    doc.addEventListener('pointerdown', (ev) => {
      if (!state) return;
      const btn = buttonAt(ev.target);
      const spec = btn && specs.get(btn);
      gate.down({ pointerId: ev.pointerId, primary: ev.isPrimary, target: spec ? spec.key : null, epoch: state.epoch, enabled: !!spec && isEnabled(btn) });
      dropDown();
      if (!onTask(ev.target)) return;
      pendingDown = { epoch: state.epoch, id: ev.pointerId, timer: 0 };
      const scroller = doc.scrollingElement;
      if (ev.pointerType === 'mouse' || scroller.scrollHeight <= scroller.clientHeight + 1) sendDown();
      else pendingDown.timer = win.setTimeout(sendDown, SCROLL_WAIT_MS);
    }, true);
    doc.addEventListener('pointerup', (ev) => {
      gate.up({ pointerId: ev.pointerId, time: ev.timeStamp });
      if (pendingDown && pendingDown.id === ev.pointerId) sendDown();
    }, true);
    doc.addEventListener('pointercancel', (ev) => { gate.cancel({ pointerId: ev.pointerId }); dropDown(); }, true);
    doc.addEventListener('keydown', (ev) => {
      gate.keyDown({ repeat: ev.repeat });
      if (ev.repeat && (ev.key === 'Enter' || ev.key === ' ') && buttonAt(ev.target)) ev.preventDefault();
      if (!overlay.isConnected) return;
      if (ev.key === 'Tab') trap(ev);
      if (ev.key === 'Escape') {
        if (shownOverlay === 'guardian') { guardianOpen = false; render(state); }
        else if (shownOverlay === 'quit' && !ev.repeat && can('quitCancel')) dispatch({ type: 'quitCancel', epoch: state.epoch });
      }
    }, true);
    doc.addEventListener('keyup', () => gate.keyUp(), true);
    doc.addEventListener('click', (ev) => {
      if (!state) return;
      const btn = buttonAt(ev.target);
      const spec = btn && specs.get(btn);
      const hit = gate.click({ pointerId: ev.pointerId, target: spec ? spec.key : null, epoch: state.epoch, enabled: !!spec && isEnabled(btn), time: ev.timeStamp });
      if (!hit) return;
      lastPressed = btn;
      if (typeof spec.act === 'function') { spec.act(); return; }
      if (spec.act.type === 'quit' && !state.overlay) opener = btn;
      dispatch({ ...spec.act, epoch: hit.epoch });
    });

    function trap(ev) {
      const list = [...overlay.querySelectorAll('button')];
      const at = list.indexOf(doc.activeElement);
      const to = ev.shiftKey ? (at <= 0 ? list.length - 1 : -1) : (at === list.length - 1 ? 0 : -1);
      if (to >= 0) { ev.preventDefault(); list[to].focus(); }
    }

    return { render };
  };
})(globalThis);
