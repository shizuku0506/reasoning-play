(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  // 정식 그림이 없을 때 쓰는 인물과 테마 장식. 보기(정답 후보)의 그림은 여기서 흉내 내지 않는다.
  const INK = '#4A3527';
  const line = (w = 3) => ({ stroke: INK, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const p = (d, fill, extra) => ['path', { d, fill, ...extra }];
  const c = (cx, cy, r, fill, extra) => ['circle', { cx, cy, r, fill, ...extra }];
  const e = (cx, cy, rx, ry, fill, extra) => ['ellipse', { cx, cy, rx, ry, fill, ...extra }];

  const owlWingDown = [
    p('M148 104c20 10 24 46 8 66-10-4-18-20-18-38z', '#93705A', line()),
    p('M150 126c6 8 7 20 4 30M143 134c4 7 5 14 4 22', 'none', line(2))
  ];
  const owlWingUp = [
    p('M146 122c8-18 14-44 14-70 0-10 4-22 8-22 5 0 5 9 5 15 3-9 7-13 11-11 4 3 1 11-1 18 4-4 8-5 10-1 2 5-3 11-6 17-6 28-18 54-34 70z', '#93705A', line()),
    p('M166 62c0 14-3 28-8 42M175 66c-1 12-4 22-9 34', 'none', line(2))
  ];
  const owl = (raised) => [
    p('M80 180l-7 9M80 180l1 10M80 180l9 8M120 180l-9 8M120 180l-1 10M120 180l7 9', 'none', { ...line(5), stroke: '#D98324' }),
    ...(raised ? owlWingUp : owlWingDown),
    p('M52 104c-20 10-24 46-8 66 10-4 18-20 18-38z', '#93705A', line()),
    p('M100 78c36 0 54 28 54 60 0 30-22 46-54 46s-54-16-54-46c0-32 18-60 54-60z', '#A98468', line()),
    p('M100 104c18 0 28 18 28 40s-10 38-28 38-28-16-28-38 10-40 28-40z', '#F5E6CC'),
    p('M88 128q4 5 8 0M104 128q4 5 8 0M96 143q4 5 8 0M84 143q4 5 8 0M108 143q4 5 8 0', 'none', { ...line(2), stroke: '#C9A987' }),
    // 청록 조끼
    p('M58 102c-10 12-13 27-12 42 1 19 11 31 27 37 10 0 18-1 22-3-2-24-8-52-25-80z', '#1C8C86', line()),
    p('M142 102c10 12 13 27 12 42-1 19-11 31-27 37-10 0-18-1-22-3 2-24 8-52 25-80z', '#1C8C86', line()),
    p('M58 158h20M122 158h20', 'none', { ...line(3), stroke: '#0F5E5A' }),
    c(90, 150, 3.4, '#FFE3A1', line(1.5)), c(92, 166, 3.4, '#FFE3A1', line(1.5)),
    // 머리
    p('M52 26c2 10 6 16 10 20 10-10 24-15 38-15s28 5 38 15c4-4 8-10 10-20 9 14 9 32 4 46 0 26-22 42-52 42S48 98 48 72c-5-14-5-32 4-46z', '#A98468', line()),
    p('M88 36q12 10 24 0-3 12-12 20-9-8-12-20z', '#8A6750'),
    c(78, 70, 23, '#FBF1DE'), c(122, 70, 23, '#FBF1DE'),
    c(78, 70, 21, '#FFFFFF', { stroke: '#263B45', 'stroke-width': 5 }), c(122, 70, 21, '#FFFFFF', { stroke: '#263B45', 'stroke-width': 5 }),
    p('M97 66q3-3 6 0M57 66l-8-4M143 66l8-4', 'none', { ...line(4), stroke: '#263B45' }),
    c(81, 71, 9, '#2A1F1A'), c(119, 71, 9, '#2A1F1A'), c(84, 67, 3.2, '#FFFFFF'), c(122, 67, 3.2, '#FFFFFF'),
    p('M92 84q8-5 16 0-2 11-8 15-6-4-8-15z', '#F0A038', line(2.5))
  ];

  const dogArmRest = [p('M66 128c-12 6-18 20-15 30 2 7 12 7 15 0 2-8 5-13 10-17z', '#F2D3A0', line())];
  const dogArmOut = [
    p('M70 126C56 120 40 118 26 122c-9 3-10 14-2 17 14 4 30 6 46 8z', '#F2D3A0', line()),
    p('M21 125c-4 3-5 8-2 11M27 122c-2 4-2 8 0 11', 'none', line(2))
  ];
  const dog = (reach) => [
    p('M136 156c20 4 34-8 32-26-1-8-12-8-13 0 0 8-8 12-20 10z', '#D9A866', line()),
    p('M134 126c12 6 18 20 15 30-2 7-12 7-15 0-2-8-5-13-10-17z', '#F2D3A0', line()),
    p('M100 98c26 0 38 24 38 50 0 24-12 36-38 36s-38-12-38-36c0-26 12-50 38-50z', '#F2D3A0', line()),
    e(80, 184, 17, 9, '#F7DFB8', line()), e(120, 184, 17, 9, '#F7DFB8', line()),
    p('M75 181v6M82 181v6M118 181v6M125 181v6', 'none', line(2)),
    // 주황 앞치마
    p('M80 112h40l3 18c8 3 13 9 13 18 0 12-4 20-10 25H74c-6-5-10-13-10-25 0-9 5-15 13-18z', '#EE8A32', line()),
    p('M80 112l-8-10M120 112l8-10', 'none', { ...line(5), stroke: '#C9661B' }),
    p('M84 143h32v9c0 9-7 14-16 14s-16-5-16-14z', '#F7AC63', line(2.5)),
    ...(reach ? dogArmOut : dogArmRest),
    // 선 귀(오른쪽)와 접힌 귀(왼쪽)
    p('M128 44c2-16 10-26 20-28 8 12 8 32-2 46z', '#D9A866', line()),
    p('M136 42c2-8 5-13 9-16 2 8 1 18-3 26z', '#F6C9B0'),
    p('M100 30c32 0 50 18 50 42 0 25-20 40-50 40S50 97 50 72c0-24 18-42 50-42z', '#F7DFB8', line()),
    p('M100 31c6 10 7 22 2 34-8-6-13-20-12-33z', '#E9BF82'),
    p('M74 40C62 26 44 24 36 38c-6 12-4 30 6 40 10-2 14-12 16-22 6-2 12-8 16-16z', '#D9A866', line()),
    p('M74 40c-8 2-16 8-17 17', 'none', line(2.5)),
    e(100, 88, 23, 17, '#FFF6E6'),
    c(76, 72, 6.5, '#2A1F1A'), c(124, 72, 6.5, '#2A1F1A'), c(78.5, 69.5, 2.2, '#FFFFFF'), c(126.5, 69.5, 2.2, '#FFFFFF'),
    e(64, 88, 8, 5, '#F5B49A'), e(136, 88, 8, 5, '#F5B49A'),
    e(100, 80, 8.5, 6.5, '#3A2A22'),
    p('M100 86v6M88 92q6 8 12 1 6 7 12-1', 'none', line(3))
  ];

  const CAST = { teacher: owl(false), 'teacher-hand': owl(true), mong: dog(false), 'mong-paw': dog(true) };

  const veins = (d, stroke) => p(d, 'none', { stroke, 'stroke-width': 3, 'stroke-linecap': 'round' });

  // 창과 소품. 폭 400 × 높이 300을 벽에 맞춰 자른다.
  const WINDOW = {
    forest: [
      ['rect', { x: 92, y: 22, width: 216, height: 178, rx: 10, fill: '#A9713F' }],
      ['rect', { x: 104, y: 34, width: 192, height: 154, rx: 4, fill: '#D3ECE6' }],
      p('M104 138q40-34 88-12t104-16v78H104z', '#9CCB8F'),
      p('M104 160q54-22 104-4t88-10v42H104z', '#6FAF76'),
      p('M136 150v-34M136 116c-17 2-22-22 0-42 22 20 17 44 0 42z', '#3F8560', { stroke: '#2F6B4C', 'stroke-width': 3 }),
      p('M252 154v-26M252 130c-14 2-18-18 0-34 18 16 14 36 0 34z', '#4C9468', { stroke: '#2F6B4C', 'stroke-width': 3 }),
      ['rect', { x: 195, y: 34, width: 10, height: 154, fill: '#A9713F' }],
      ['rect', { x: 104, y: 100, width: 192, height: 9, fill: '#A9713F' }],
      ['rect', { x: 82, y: 192, width: 236, height: 14, rx: 5, fill: '#8B5A30' }],
      p('M10 40c30-10 58 4 62 34-32 10-58-4-62-34z', '#B9DDB0'), veins('M14 43q32 6 54 28M34 47l2 13M48 56l0 12M34 47l16-3', '#8FC189'),
      p('M392 52c-28-8-54 6-58 34 30 8 54-6 58-34z', '#B9DDB0'), veins('M388 55q-30 6-50 28M370 60l-2 12M370 60l-14-3', '#8FC189'),
      // 화분
      p('M344 206h44l-6 40h-32z', '#C9744A'), ['rect', { x: 339, y: 198, width: 54, height: 13, rx: 4, fill: '#DB8A5E' }],
      p('M366 200c-4-24-20-34-34-32 0 18 14 32 34 32zM366 200c0-26 8-42 26-46 4 22-6 42-26 46z', '#3F8560'),
      veins('M340 174q16 8 24 24M386 162q-14 14-19 34', '#2F6B4C')
    ],
    cloud: [
      p('M96 204V112a104 96 0 0 1 208 0v92z', '#B79AD8'),
      p('M108 192v-80a92 84 0 0 1 184 0v80z', '#CFE3FA'),
      p('M108 170c8-16 28-18 36-6 8-20 40-20 46 0 14-14 38-8 40 8 16-14 46-10 62 6v14H108z', '#FFFFFF'),
      p('M136 96c4-14 24-16 30-4 12-6 24 2 22 14h-56c-6-2-4-10 4-10zM222 74c4-12 20-14 26-3 10-4 20 2 18 12h-48c-6-2-4-9 4-9z', '#FFFFFF'),
      ['rect', { x: 195, y: 28, width: 9, height: 164, fill: '#B79AD8' }],
      ['rect', { x: 84, y: 194, width: 232, height: 14, rx: 7, fill: '#9A7CC0' }],
      veins('M6 66c8-20 34-20 40-2 12-12 32-4 30 12M330 58c8-20 34-20 40-2 12-10 26-4 28 8', '#D6C3F0'),
      // 솜 쿠션
      p('M326 214c-8-16 2-26 16-22 10-8 28-8 36 0 14-4 24 8 16 22 6 14-4 26-18 22-10 6-24 6-34 0-14 4-24-8-16-22z', '#FFD5DB', { stroke: '#D9A0B4', 'stroke-width': 3 }),
      veins('M350 214q10 6 20 0', '#D9A0B4')
    ],
    space: [
      c(200, 112, 98, '#8FA6C8'), c(200, 112, 84, '#0E1B3A'),
      ['g', { fill: 'none', stroke: '#6E8FCB', 'stroke-width': 3 }, [
        ['ellipse', { cx: 200, cy: 112, rx: 70, ry: 26, transform: 'rotate(-18 200 112)' }],
        ['ellipse', { cx: 200, cy: 112, rx: 46, ry: 16, transform: 'rotate(-18 200 112)' }]
      ]],
      c(200, 112, 15, '#7FC4C9'), p('M187 107q14 7 27-1', 'none', { stroke: '#4F9DA6', 'stroke-width': 4 }),
      c(138, 128, 8, '#C6A3E0'), c(238, 84, 6, '#9FD0F5'),
      ...[0, 60, 120, 180, 240, 300].map((deg) => ['circle', { cx: 200, cy: 21, r: 4, fill: '#51688F', transform: `rotate(${deg} 200 112)` }]),
      p('M144 70a72 72 0 0 1 38-24', 'none', { stroke: '#FFFFFF', 'stroke-opacity': '.45', 'stroke-width': 6, 'stroke-linecap': 'round' }),
      ['g', { fill: 'none', stroke: '#3C5388', 'stroke-width': 3 }, [
        ['ellipse', { cx: 20, cy: 90, rx: 70, ry: 24, transform: 'rotate(24 20 90)' }],
        ['ellipse', { cx: 390, cy: 110, rx: 76, ry: 26, transform: 'rotate(-24 390 110)' }]
      ]],
      // 둥근 조종 의자
      p('M336 236v-20h40v20z', '#51688F'), e(356, 212, 36, 14, '#8FA6C8'), p('M322 206c-4-34 72-34 68 0-18 12-50 12-68 0z', '#BEE8FF', { stroke: '#51688F', 'stroke-width': 3 })
    ]
  };

  // 테마 고르기에 쓰는 작은 창 표시
  const CHIP = {
    forest: [['rect', { x: 3, y: 5, width: 42, height: 38, rx: 6, fill: '#D3ECE6', stroke: '#8B5A30', 'stroke-width': 4 }], p('M24 40V26M24 28c-10 0-12-10 0-18 12 8 10 18 0 18z', '#3F8560', { stroke: '#2F6B4C', 'stroke-width': 2 })],
    cloud: [p('M4 44V24a20 20 0 0 1 40 0v20z', '#CFE3FA', { stroke: '#9A7CC0', 'stroke-width': 4 }), p('M12 36c0-7 8-9 11-4 3-6 12-4 12 2 4 0 4 6 0 6H15c-3 0-4-3-3-4z', '#FFFFFF')],
    space: [c(24, 24, 20, '#0E1B3A', { stroke: '#8FA6C8', 'stroke-width': 5 }), ['ellipse', { cx: 24, cy: 24, rx: 14, ry: 5, fill: 'none', stroke: '#8FB2EC', 'stroke-width': 2, transform: 'rotate(-20 24 24)' }], c(24, 24, 5, '#7FC4C9')]
  };

  const ICON = {
    bell: [p('M24 6c9 0 13 7 13 15 0 9 3 12 5 15H6c2-3 5-6 5-15 0-8 4-15 13-15z', '#F2B441', { stroke: '#7A4B12', 'stroke-width': 3, 'stroke-linejoin': 'round' }), p('M19 39a5 5 0 0 0 10 0z', '#7A4B12'), p('M24 6V3', 'none', { stroke: '#7A4B12', 'stroke-width': 4, 'stroke-linecap': 'round' })],
    sound: [p('M6 18h8l11-9v30l-11-9H6z', 'currentColor'), p('M31 17q5 7 0 14M37 11q10 13 0 26', 'none', { stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round' })],
    check: [p('M10 25l10 10 19-22', 'none', { stroke: 'currentColor', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })]
  };
  const PAW = [e(50, 64, 25, 20, 'currentColor'), e(19, 44, 9, 13, 'currentColor'), e(39, 26, 9, 13, 'currentColor'), e(61, 26, 9, 13, 'currentColor'), e(81, 44, 9, 13, 'currentColor')];

  NS.drawings = {
    cast: (id) => NS.dom.svg('0 0 200 200', CAST[id] || [], { class: 'drawn' }),
    window: (theme) => NS.dom.svg('0 0 400 300', WINDOW[theme] || [], { class: 'drawn', preserveAspectRatio: 'xMidYMin slice' }),
    chip: (theme) => NS.dom.svg('0 0 48 48', CHIP[theme] || [], { class: 'icon' }),
    icon: (id) => NS.dom.svg('0 0 48 48', ICON[id] || [], { class: 'icon' }),
    paw: () => NS.dom.svg('0 0 100 100', PAW, { class: 'drawn paw-print' })
  };
})(globalThis);
