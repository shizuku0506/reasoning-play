(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  const CAST = {
    teacher: { idle: { id: 'teacher', pose: '' }, hand: { id: 'teacher-hand', pose: '손을 든 ' } },
    mong: { idle: { id: 'mong', pose: '' }, paw: { id: 'mong-paw', pose: '앞발을 내민 ' } }
  };

  /** 책상·종이·인물이 있는 삽화 한 장. 상태가 준 것만 그린다. */
  NS.createScene = function createScene({ pictures, episode }) {
    const { h, attr, children } = NS.dom;
    const { drawings, assets } = NS;

    const word = (id) => () => h('span', { class: 'item-word' }, episode.items[id].label);

    /** 종이·책상·앞발에 놓이는 것 한 칸. 비어 있다가 채워질 때만 등장 효과를 한 번 쓴다. */
    function slot(className, picture) {
      const box = h('div', { class: 'slot ' + className });
      let current = null;
      return {
        el: box,
        set(id, live) {
          if (id === current) return;
          const appearing = live && !current && id;
          current = id;
          if (!id) { children(box, []); return; }
          const pic = pictures.frame('item');
          picture(pic, id);
          attr(pic.el, 'data-pop', appearing ? '' : null);
          children(box, [pic.el]);
        }
      };
    }
    const item = (pic, id) => pic.set(assets.item(id), word(id));

    const backdrop = pictures.frame('backdrop');
    const figures = { teacher: pictures.frame('fig teacher'), mong: pictures.frame('fig mong') };
    const stamp = slot('stamp', (pic) => pic.set(assets.item('paw'), drawings.paw));
    const drawing = slot('drawing', item);
    const sticker = slot('sticker', item);
    const desk = slot('desk-item', item);
    const paw = slot('paw-item', item);
    const paper = h('div', { class: 'paper' }, stamp.el, drawing.el, sticker.el);
    const inner = h('div', { class: 'scene-in' },
      backdrop.el, figures.teacher.el, figures.mong.el, h('div', { class: 'desk-top' }), paper, desk.el, paw.el);
    const el = h('div', { class: 'scene', role: 'img' }, inner);

    function describe(s) {
      const label = (id) => episode.items[id].label;
      const parts = [];
      for (const who of ['teacher', 'mong']) {
        const cast = s[who] && CAST[who][s[who]];
        if (cast) parts.push(cast.pose + episode.speakers[who].name);
      }
      if (s.paw) parts.push('앞발에 ' + label(s.paw));
      if (s.desk) parts.push('책상에 ' + label(s.desk));
      const on = [];
      if (s.paper.stamp) on.push('발자국 도장');
      if (s.paper.drawing) on.push(label(s.paper.drawing));
      if (s.paper.sticker && s.paper.placement) {
        const at = episode.finish.positions.find((q) => q.id === s.paper.placement);
        on.push(`${at ? at.label + ' ' : ''}${label(s.paper.sticker)}`);
      }
      parts.push(on.length ? '종이에 ' + on.join(', ') : '빈 종이');
      return parts.join('. ');
    }

    return {
      el,
      /** live가 false면 이미 놓여 있던 것으로 보고 등장 효과 없이 그린다. */
      update(state, { mode, theme, live }) {
        const s = { paper: {}, ...state };
        s.paper = s.paper || {};
        attr(el, 'data-mode', mode);
        attr(el, 'data-teacher', s.teacher);
        attr(el, 'data-mong', s.mong);
        backdrop.set(assets.theme(theme), () => drawings.window(theme));
        for (const who of ['teacher', 'mong']) {
          const cast = s[who] && CAST[who][s[who]];
          figures[who].set(cast ? assets.cast(cast.id) : null, cast && (() => drawings.cast(cast.id)));
        }
        stamp.set(s.paper.stamp ? 'paw' : null, live);
        drawing.set(s.paper.drawing || null, live);
        const placed = s.paper.sticker && s.paper.placement;
        attr(sticker.el, 'data-at', placed ? s.paper.placement : null);
        sticker.set(placed ? s.paper.sticker : null, live);
        desk.set(s.desk || null, live);
        paw.set(s.paw || null, live);
        attr(el, 'aria-label', describe(s));
      }
    };
  };
})(globalThis);
