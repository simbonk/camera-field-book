// Usage: node tools/gen-camera-icons.mjs js/camera-icons.js
// Generates js/camera-icons.js: front views, viewBox 0 0 120 80.
// Front view: camera's right hand (grip, shutter dial) is on the viewer's LEFT; rewind side on the right.
// Proportions traced from straight-on reference photos and published W x H; lens mount sits right of
// body centre on every model, as on the real cameras.
import fs from 'fs';

const n = (v) => (Math.round(v * 10) / 10).toString();
const at = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null)
  .map(([k, v]) => `${k}='${typeof v === 'number' ? n(v) : v}'`).join(' ');
const el = (tag, o) => `<${tag} ${at(o)}/>`;

const RED = '#d92b2b';
const PAL = {
  black: {
    plate: '#26282c', edge: '#101113', body: '#18191b', dial: '#2a2c30', knurl: '#4a4e56',
    prism: '#24262a', facet: '#2e3136', slot: '#141517', slotLine: '#3d4047', lever: '#b4b7be',
    dark: '#2a2c30', dot: '#cfd2d6', panel: '#1d1f22', grip: '#232529', hi: '#3a3d44',
  },
  silver: {
    plate: '#d8d5ce', edge: '#1a1b1d', body: '#18191b', dial: '#d8d5ce', knurl: '#8a877f',
    prism: '#dcd9d2', facet: '#c9c6bf', slot: '#191a1c', slotLine: '#191a1c', lever: '#d8d5ce',
    dark: '#2a2c30', dot: '#1a1b1d', panel: '#d8d5ce', grip: '#232529', hi: '#eeebe5',
  },
};

function kit(c) {
  const E = c.edge;
  const k = {
    rect: (x, y, w, h, rx, fill, sw = 1.2, stroke = E) => el('rect', { x, y, width: w, height: h, rx: rx || undefined, fill, stroke: sw ? stroke : undefined, 'stroke-width': sw || undefined }),
    path: (d, fill, sw = 1.4, stroke = E) => el('path', { d, fill, stroke: sw ? stroke : undefined, 'stroke-width': sw || undefined, 'stroke-linejoin': 'round' }),
    line: (x1, y1, x2, y2, stroke, sw = 1) => el('line', { x1, y1, x2, y2, stroke, 'stroke-width': sw, 'stroke-linecap': 'round' }),
    stroke: (d, stroke, sw = 1.6) => el('path', { d, fill: 'none', stroke, 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    circle: (cx, cy, r, fill, sw = 1, stroke = E) => el('circle', { cx, cy, r, fill, stroke: sw ? stroke : undefined, 'stroke-width': sw || undefined }),
    // Knurled dial seen edge-on.
    dial: (x, y, w, h, fill = c.dial, knurl = c.knurl, step = 1.7) => {
      let s = k.rect(x, y, w, h, 0.8, fill, 1.1);
      let d = '';
      for (let lx = x + step; lx < x + w - 0.6; lx += step) d += `M${n(lx)} ${n(y + 1)}V${n(y + h - 1)}`;
      return s + el('path', { d, stroke: knurl, 'stroke-width': 0.6 });
    },
    // Lens mount: flange, bayonet, throat. Same three rings on every body.
    mount: (cx, cy, r) => k.circle(cx, cy, r, '#cfd2d6', 1.5) + k.circle(cx, cy, r - 3.4, '#858990', 1) + k.circle(cx, cy, r - 5.8, '#111214', 0),
    // Self-timer lever: pivot boss at the bottom, paddle pointing up.
    timer: (x, y, len, fill = c.dark, stripe = c.lever) =>
      k.rect(x - 1.3, y - len, 2.6, len + 1, 1.1, fill, 0.9) + k.line(x, y - len + 1.3, x, y - 1.8, stripe, 0.9) + k.circle(x, y, 2.7, fill, 1),
    button: (cx, cy, r, ring = '#cfd2d6', face = '#111214') => k.circle(cx, cy, r, ring, 0.9) + k.circle(cx, cy, r * 0.5, face, 0),
    lug: (x, y, dir) => k.path(`M${n(x)},${n(y - 1.6)} L${n(x + dir * 1.8)},${n(y - 0.8)} L${n(x + dir * 1.8)},${n(y + 1.4)} L${n(x)},${n(y + 1.6)} Z`, '#b9b6af', 0.9),
  };
  return k;
}

const svg = (parts) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 80'>${parts.join('')}</svg>`;

// ---------- Nikon F: chamfered (octagonal) top plate, tall top plate band, eye-level prism with a
// narrow flat ridge and the triangular front facet, chrome mount box, big self-timer paddle.
function nikonF(fin) {
  const c = PAL[fin], k = kit(c), P = [];
  const sil = fin === 'silver';
  // top controls (behind body)
  P.push(k.rect(15.8, 24.8, 13.4, 5.6, 1, c.dial, 1.1), k.line(17, 26.6, 28, 26.6, c.knurl, 0.8));
  P.push(k.rect(31.4, 26.6, 7, 3.8, 0.8, c.dial, 1.1), k.rect(33.4, 23.6, 3, 3.2, 0.8, sil ? '#2a2c30' : c.dial, 1));
  P.push(k.dial(39.6, 25, 11, 5.4));
  P.push(k.rect(90.6, 27, 13, 3.4, 0.8, c.dial, 1.1), k.rect(92.6, 23.6, 9, 3.6, 1, c.dial, 1.1), k.line(94, 25.4, 100.2, 25.4, c.knurl, 0.8));
  // body
  P.push(k.lug(13, 38, -1), k.lug(107, 38, 1));
  P.push(k.rect(13, 32, 94, 41, 1, c.body, 1.5));
  P.push(k.path('M13,33.6 L16.6,30 L103.4,30 L107,33.6 L107,42.4 L13,42.4 Z', c.plate, 1.3));
  P.push(k.path('M13,70.4 L107,70.4 L107,72 L105,74 L15,74 L13,72 Z', c.plate, 1.2));
  // mount box
  P.push(k.path('M52.2,41 L85.8,41 L85.8,73 Q85.8,75.6 83,75.6 L55,75.6 Q52.2,75.6 52.2,73 Z', c.panel, 1.2));
  // prism: front plate + trapezoid with flat ridge + triangular facet
  P.push(k.path('M51.5,30.5 L60.6,13.4 L76.4,13.4 L85.5,30.5 Z', c.prism, 1.4));
  P.push(k.path('M54,30 L68.5,14.4 L83,30 Z', c.facet, 0));
  P.push(k.line(60.6, 13.4, 76.4, 13.4, sil ? '#9e9a92' : '#494d55', 1));
  P.push(k.rect(51.5, 29.6, 34, 12.4, 0.6, c.prism, 1.3));
  P.push(k.rect(56.5, 33.2, 24, 5.2, 0.6, c.slot, sil ? 0 : 0.7, c.slotLine));
  // front controls
  P.push(k.timer(35.3, 61.4, 10.5, sil ? c.plate : c.dark, sil ? '#8a877f' : c.lever));
  P.push(k.button(46.8, 47.6, 1.8, sil ? '#d8d5ce' : '#b4b7be', sil ? '#8a877f' : '#33363c'));
  P.push(k.mount(69, 58.6, 17.4));
  P.push(k.circle(84, 44.4, 0.9, c.dot, 0));
  P.push(k.button(92.6, 58.8, 2.3, sil ? '#d8d5ce' : '#b4b7be', '#33363c'));
  return svg(P);
}

// ---------- Nikon F2 Photomic (DP-1): rounded body ends, black metering head whose nameplate block
// overhangs the top plate, needle window on top, ASA turret over the shutter dial.
function nikonF2(fin) {
  const c = PAL[fin], k = kit(c), P = [];
  const sil = fin === 'silver';
  const head = '#232528', headFace = '#1b1c1f';
  P.push(k.rect(16.8, 26.4, 11.6, 4.6, 1.2, c.dial, 1.1), k.line(18, 28.2, 27.2, 28.2, c.knurl, 0.8));
  P.push(k.rect(28.6, 26.6, 6.6, 4.4, 1, c.dial, 1.1), k.rect(30.4, 24.4, 3, 2.4, 0.7, c.dial, 1));
  // shutter dial + ASA turret
  P.push(k.dial(35.8, 25.4, 12.6, 5.4));
  P.push(k.rect(38, 16.8, 8.4, 9, 0.6, '#2a2c30', 1.1));
  P.push(k.dial(36.6, 13.2, 11.2, 4.2, sil ? '#d8d5ce' : '#2a2c30', sil ? '#8a877f' : '#52565e', 1.4));
  P.push(k.line(39.2, 21, 45.2, 21, sil ? '#cfd2d6' : '#52565e', 1));
  // rewind
  P.push(k.rect(87.6, 27.6, 15.6, 3.2, 1, c.dial, 1.1), k.rect(90, 23.4, 11, 4.4, 1.4, c.dial, 1.1), k.line(91.6, 25.6, 99.4, 25.6, c.knurl, 0.9));
  // body
  P.push(k.lug(13, 37.4, -1), k.lug(107, 37.4, 1));
  P.push(k.rect(13, 30.4, 94, 43.6, 5, c.body, 1.5));
  P.push(k.path('M18,30.4 L102,30.4 Q107,30.4 107,35.4 L107,39.4 L13,39.4 L13,35.4 Q13,30.4 18,30.4 Z', c.plate, 1.3));
  P.push(k.path('M13,69.6 L107,69.6 Q107,74 102.6,74 L17.4,74 Q13,74 13,69.6 Z', c.plate, 1.2));
  // mount box
  P.push(k.path('M48.8,38 L84.2,38 L84.2,72.4 Q84.2,75.4 81.2,75.4 L51.8,75.4 Q48.8,75.4 48.8,72.4 Z', c.panel, 1.2));
  // DP-1 head
  P.push(k.rect(61.8, 10.2, 9.4, 2.4, 0.6, '#cfd2d6', 1));
  P.push(k.path('M49.4,26 L49.4,14.2 Q49.4,12 51.6,12 L81.4,12 Q83.6,12 83.6,14.2 L83.6,26 Z', head, 1.4));
  P.push(k.line(52, 15, 81, 15, '#3d4047', 0.8));
  P.push(k.rect(47.8, 24.4, 37.4, 14, 1.2, headFace, 1.4));
  P.push(k.rect(52.6, 28.6, 27.8, 5.6, 0.6, '#141517', 0.7, '#3d4047'));
  P.push(k.circle(50.6, 26.2, 0.8, '#b4b7be', 0));
  // front controls
  P.push(k.timer(37.4, 60.2, 10, sil ? c.plate : c.dark, sil ? '#8a877f' : c.lever));
  P.push(k.circle(44, 44.2, 2.4, '#2a2c30', 1), k.circle(44, 44.2, 1.2, sil ? '#d8d5ce' : '#b4b7be', 0));
  P.push(k.mount(66.5, 57, 17.4));
  P.push(k.circle(81.6, 42.4, 0.9, c.dot, 0));
  P.push(k.button(89.4, 55.6, 2.4, sil ? '#d8d5ce' : '#b4b7be', '#33363c'));
  P.push(k.button(95.8, 36.4, 1.9, sil ? '#2a2c30' : '#b4b7be', sil ? '#d8d5ce' : '#33363c'));
  return svg(P);
}

// ---------- Nikon F3 (DE-2): smooth Giugiaro grip panel with the straight red stripe on its inner
// edge, crown-like finder with base collar, squared mount surround, self-timer LED square.
function nikonF3() {
  const c = PAL.black, k = kit(c), P = [];
  P.push(k.rect(23, 24.4, 13.6, 5.2, 1.2, c.dial, 1.1), k.rect(28.4, 22.8, 3.4, 1.8, 0.6, '#3b3f47', 0.9));
  P.push(k.dial(37.6, 21, 14, 4.6), k.rect(38.6, 25.4, 12, 4.2, 0.8, c.dial, 1.1));
  P.push(k.rect(86.2, 25.8, 18.2, 3.6, 1, c.dial, 1.1), k.rect(89.6, 21.2, 11.6, 4.8, 1.6, c.dial, 1.1), k.line(91.4, 23.5, 99.4, 23.5, c.knurl, 0.9));
  P.push(k.lug(13, 36.4, -1), k.lug(107.4, 36.4, 1));
  P.push(k.rect(13, 29.3, 94.4, 44.7, 2.2, c.body, 1.5));
  P.push(k.path('M15.2,29.3 L105.2,29.3 Q107.4,29.3 107.4,31.5 L107.4,37 L13,37 L13,31.5 Q13,29.3 15.2,29.3 Z', c.plate, 1.2));
  P.push(k.path('M13,69.6 L107.4,69.6 L107.4,72 Q107.4,74 105.2,74 L15.2,74 Q13,74 13,72 Z', c.plate, 1.1));
  // grip
  P.push(k.path('M13,37.4 L28.2,37.4 L28.2,69.4 L13,69.4 Z', '#232529', 1));
  P.push(k.line(27.6, 38.4, 27.6, 68.6, RED, 1.9));
  // mount surround
  P.push(k.path('M48.8,29.6 L89.2,29.6 L88.6,72.6 Q88.6,74.6 86.6,74.6 L51.4,74.6 Q49.4,74.6 49.4,72.6 Z', c.panel, 1.1));
  // DE-2 finder: crown block + collar
  P.push(k.rect(52, 23.4, 34, 6.6, 0.8, '#26282c', 1.3));
  P.push(k.rect(75.4, 25.2, 6, 2.6, 0.4, '#3b3f47', 0));
  P.push(k.path('M53.6,23.6 L56.4,15 Q56.8,13.6 58.2,13.6 L79.8,13.6 Q81.2,13.6 81.6,15 L84.4,23.6 Z', c.prism, 1.4));
  P.push(k.rect(57.6, 16.6, 22.8, 5, 0.6, c.slot, 0.7, c.slotLine));
  // front controls
  P.push(k.rect(31, 40.6, 5, 5.2, 0.8, '#2b2d32', 0.8, '#494d56'), k.line(32.2, 42.4, 34.8, 42.4, '#141517', 0.9), k.line(32.2, 44.2, 34.8, 44.2, '#141517', 0.9));
  P.push(k.circle(43.8, 42.4, 3.2, '#2a2c30', 1), k.circle(43.8, 42.4, 1.6, '#b4b7be', 0));
  P.push(k.circle(43.8, 61.4, 2.6, '#2a2c30', 1), k.circle(43.4, 60.8, 0.8, '#52565e', 0));
  P.push(k.mount(69, 52.6, 18.6));
  P.push(k.circle(85.8, 37.6, 0.9, c.dot, 0));
  P.push(k.button(92.6, 53, 2.4, '#b4b7be', '#33363c'));
  P.push(k.button(97, 35.6, 2, '#b4b7be', '#33363c'));
  return svg(P);
}

// ---------- Nikon F4 (DP-20, MB-20): sloped front-left shoulder carrying the release, chunky grip with
// the red line near its outer edge, boxy flat-topped finder, tall shutter dial, three-button column.
function nikonF4() {
  const c = PAL.black, k = kit(c), P = [];
  P.push(k.rect(30.4, 18.4, 12, 6, 1.2, c.dial, 1.1), k.rect(33, 17.2, 4.6, 1.6, 0.5, '#33363c', 0.8));
  P.push(k.dial(42.8, 13.8, 13.2, 6.4), k.rect(43.6, 19.8, 11.6, 4.6, 0.8, c.dial, 1.1));
  P.push(k.dial(89.2, 19.6, 15.4, 5.2), k.rect(92, 15.4, 9.8, 4.6, 1.8, c.dial, 1.1), k.line(93.4, 17.4, 100.4, 17.4, '#52565e', 0.9));
  P.push(k.lug(12, 36.4, -1), k.lug(108, 33, 1));
  // body shell
  P.push(k.path('M12,71 L12,37.4 Q12,34 15,32.2 L24.2,25.6 Q26.6,23.6 29.6,23.6 L86,23.6 L86,24.6 L104.6,24.6 Q108,24.6 108,28 L108,70.4 Q108,73.6 104.8,73.6 L15.2,74 Q12,74 12,71 Z', c.body, 1.5));
  P.push(k.path('M24.2,25.6 Q26.6,23.6 29.6,23.6 L54,23.6 L54,30 L17,30 Z', '#26282c', 0));
  P.push(k.line(56.4, 69.2, 107, 69.2, '#2f333a', 1.1));
  // grip
  P.push(k.path('M12,37.6 Q12,35.4 14.4,35.4 L37.8,35.4 L37.8,74 L15.2,74 Q12,74 12,71 Z', '#232529', 1.1));
  P.push(k.stroke('M17.8,38.4 Q16.6,54 17.4,70.2', RED, 1.8));
  // release on the sloped shoulder
  P.push(k.circle(28.6, 27.6, 3.4, '#2a2c30', 1), k.circle(28.6, 27.6, 1.8, '#33363c', 0.8, '#52565e'));
  // mount panel
  P.push(k.path('M53.2,29.6 L89.4,29.6 L89.4,66 Q89.4,69 86.4,69 L56.2,69 Q53.2,69 53.2,66 Z', c.panel, 1.1));
  // DP-20 finder
  P.push(k.rect(66.4, 3.6, 11, 2.2, 0.5, '#52565e', 0.9));
  P.push(k.rect(55.4, 25, 32.6, 4.8, 0.8, '#26282c', 1.2));
  P.push(k.rect(76, 26.2, 6, 2.2, 0.4, '#3b3f47', 0));
  P.push(k.path('M56,25.4 L57.4,8 Q57.6,5.4 60.4,5.4 L83,5.4 Q85.8,5.4 86,8 L87.4,25.4 Z', c.prism, 1.4));
  P.push(k.rect(64, 8, 11.6, 2.2, 0.6, '#3b3f47', 0));
  P.push(k.rect(59.2, 15.8, 25, 6.2, 0.6, c.slot, 0.7, c.slotLine));
  // front controls
  P.push(k.circle(48.2, 38.4, 2.4, '#2a2c30', 1), k.circle(48.2, 38.4, 1.2, '#b4b7be', 0));
  P.push(k.circle(48.4, 48.2, 2.2, '#2a2c30', 1), k.circle(48.4, 57, 2.2, '#2a2c30', 1));
  P.push(k.mount(71.8, 48.4, 17.6));
  P.push(k.circle(87, 34.4, 0.9, c.dot, 0));
  P.push(k.button(92.6, 47.6, 2.3, '#b4b7be', '#33363c'));
  P.push(k.circle(92.6, 56.4, 2.3, '#2a2c30', 1), k.line(92.6, 55, 92.6, 57.8, '#52565e', 0.8));
  P.push(k.stroke('M100.4,36 L100.4,66.6', '#101113', 1.2), k.stroke('M101.4,36.4 L101.4,66.2', '#2f333a', 0.7));
  return svg(P);
}

// ---------- Nikon F5 (DP-30): nearly square body with the integrated vertical grip, raised top-left
// command panel with LCD, red line on the grip's inner edge, second release at the bottom left.
function nikonF5() {
  const c = PAL.black, k = kit(c), P = [];
  P.push(k.dial(79.6, 18, 11.2, 4.2), k.rect(82, 14.6, 6.6, 3.8, 1.8, c.dial, 1.1));
  P.push(k.lug(26, 30, -1), k.lug(93.6, 27, 1));
  P.push(k.path('M26,70 L26,31 Q26,18.4 35,18.4 L79.4,18.4 L79.4,21.6 L90.6,21.6 Q93.6,21.6 93.6,24.6 L93.6,57.4 Q91.8,59.4 93.6,61.4 L93.6,68 Q93.6,71.6 90,71.6 L44.4,71.6 L44.4,74 L30,74 Q26,74 26,70 Z', c.body, 1.5));
  P.push(k.stroke('M47,62.6 Q70,60.6 92.6,62.2', '#2f333a', 1.1));
  // grip
  P.push(k.path('M26,31 L44.2,31 L44.2,74 L30,74 Q26,74 26,70 Z', '#232529', 1.1));
  P.push(k.stroke('M43.6,38.6 Q42.6,51.6 43.4,64.8', RED, 1.8));
  // command panel
  P.push(k.path('M28.2,24.6 Q29.6,19.4 35,19.2 L52.8,19.2 L52.8,24.6 Z', '#26282c', 0));
  P.push(k.rect(33.6, 19.4, 15, 2.2, 0.4, '#3b3f47', 0));
  P.push(k.circle(35, 24, 1, '#33363c', 0.7), k.circle(39.4, 24, 1, '#33363c', 0.7), k.circle(43.8, 24, 1, '#33363c', 0.7));
  P.push(k.circle(37.6, 28.8, 3.4, '#2a2c30', 1), k.circle(37.6, 28.8, 1.8, '#33363c', 0.8, '#52565e'));
  P.push(k.dial(34.4, 33.8, 9, 2, '#2a2c30', '#52565e', 1.2));
  P.push(k.circle(31.8, 68, 2.2, '#2a2c30', 1));
  // mount panel
  P.push(k.path('M50.2,26.4 L85.4,26.4 L85.4,62.4 L50.2,62.4 Z', c.panel, 1.1));
  // DP-30 finder
  P.push(k.rect(60.4, 5.2, 9.4, 2.2, 0.5, '#52565e', 0.9));
  P.push(k.path('M52.8,26.6 L55.6,10 Q56.4,7 59.6,7 L74,7 Q77.2,7 78,10 L79.4,26.6 Z', c.prism, 1.4));
  P.push(k.circle(54.4, 11.4, 1.6, '#2a2c30', 0.9));
  P.push(k.rect(56.4, 17.4, 21, 6, 0.6, c.slot, 0.7, c.slotLine));
  // front controls
  P.push(k.circle(49.6, 36.4, 1.7, '#2a2c30', 1));
  P.push(k.mount(68, 46.4, 16.6));
  P.push(k.circle(83, 32.8, 0.9, c.dot, 0));
  P.push(k.button(88.4, 46.6, 2.1, '#b4b7be', '#33363c'));
  P.push(k.stroke('M90.6,29.6 L90.6,56.6', '#101113', 1.2), k.stroke('M91.5,30 L91.5,56.2', '#2f333a', 0.7));
  return svg(P);
}

// ---------- Nikon F6: sculpted integrated finder with rounded shoulders, deep grip that drops below the
// body line, red swoosh across the top of the grip under the command dial, connector flap on the right.
function nikonF6() {
  const c = PAL.black, k = kit(c), P = [];
  P.push(k.dial(85, 19.6, 14.6, 4.2), k.rect(87.2, 16.2, 10.4, 3.8, 1.8, c.dial, 1.1));
  P.push(k.lug(16.5, 29.4, -1), k.lug(103.6, 29.4, 1));
  P.push(k.path('M16.5,70 L16.5,28.6 Q16.5,20.6 24,20.6 L85,20.6 L85,21.6 L100.4,21.6 Q103.6,21.6 103.6,25 L103.6,64 Q103.6,67.8 99.8,67.8 L41.6,68.6 L40.6,74 L20.5,74 Q16.5,74 16.5,70 Z', c.body, 1.5));
  // grip
  P.push(k.path('M16.5,35.6 L37,35.6 Q38.8,52 38,74 L20.5,74 Q16.5,74 16.5,70 Z', '#232529', 1.1));
  P.push(k.path('M17.4,40.4 Q27,44.4 36.6,41.8 Q27,46.8 17.6,42.6 Z', RED, 0));
  P.push(k.dial(23, 36.8, 12.6, 2.2, '#2a2c30', '#52565e', 1.2));
  // top-left panel
  P.push(k.path('M18.8,26 Q19.4,21.4 24.4,21.2 L50.4,21.2 L50.4,26 Z', '#26282c', 0));
  P.push(k.rect(28.4, 20.8, 19, 2, 0.4, '#3b3f47', 0));
  P.push(k.circle(27, 25.6, 1.2, '#33363c', 0.7), k.circle(33.6, 25.6, 1.2, '#33363c', 0.7));
  P.push(k.circle(29.6, 30.6, 3.4, '#2a2c30', 1), k.circle(29.6, 30.6, 1.8, '#33363c', 0.8, '#52565e'));
  // mount panel
  P.push(k.path('M48.6,28 L87.4,28 L87.4,65.4 Q87.4,67.8 85,67.8 L51,67.8 Q48.6,67.8 48.6,65.4 Z', c.panel, 1.1));
  // sculpted finder
  P.push(k.rect(62.4, 5.2, 10, 3.2, 0.5, '#52565e', 0.9));
  P.push(k.path('M51.8,28.4 L53.4,19.6 Q55.4,9.6 60.6,8.2 L74.6,8.2 Q79.8,9.6 81.8,19.6 L83.6,28.4 Z', c.prism, 1.4));
  P.push(k.circle(53, 14.6, 1.7, '#2a2c30', 0.9));
  P.push(k.path('M56,27 Q55.6,21.6 58.4,21.2 L77,21.2 Q79.8,21.6 79.4,27 Z', c.slot, 0.7, c.slotLine));
  // right side
  P.push(k.rect(92.4, 26.4, 8.8, 15.4, 2.4, '#232529', 1));
  P.push(k.circle(45.8, 43, 2, '#2a2c30', 1));
  P.push(k.mount(68, 47.6, 16.8));
  P.push(k.circle(83.2, 34, 0.9, c.dot, 0));
  P.push(k.button(89.6, 47, 2.1, '#b4b7be', '#33363c'));
  P.push(k.circle(91.8, 53.4, 1.6, '#2a2c30', 0.9));
  return svg(P);
}

// ---------- Nikon compact F bodies (FM, FE, FM2/FM2n, FE2, FM3A): shared chassis traced from an FM2n
// front view. Differences: fold-up meter-coupling lever on FM/FE; tall knurled two-finger dial on the
// FM line vs the wide, low fingertip dial on the FE line; red X-sync figure on the later dials;
// FM3A's dial lock button and bigger exposure-compensation collar under the rewind.
function compact(fin, o) {
  const c = PAL[fin], k = kit(c), P = [];
  const sil = fin === 'silver';
  const lift = o.fm3a ? 0.8 : 0; // FM3A stands ~2 mm taller
  // advance hub + release
  P.push(k.rect(18.4, 25.2, 8, 4.4, 1, c.dial, 1.1), k.line(19.6, 27, 25.2, 27, c.knurl, 0.8));
  const bw = o.broad ? 3.8 : 2.6;
  P.push(k.rect(27.4, 25.2, 7.4, 4.4, 1, c.dial, 1.1), k.rect(31.1 - bw / 2, 23.2, bw, 2.4, 0.7, sil ? '#cfd2d6' : '#33363c', 0.9));
  // shutter dial
  if (o.dial === 'tall') {
    P.push(k.rect(36.6, 25.6, 12.8, 4, 0.8, '#2a2c30', 1.1));
    P.push(k.dial(35.4, 20.6 - lift, 15.2, 5.4 + lift, sil ? '#2a2c30' : '#2a2c30', '#52565e', 1.5));
    if (o.fm3a) P.push(k.rect(41.6, 18.4 - lift, 2.8, 1.8, 0.6, sil ? '#d8d5ce' : '#b4b7be', 0.9));
  } else {
    P.push(k.dial(34.2, 23.4, 17.4, 6, sil ? '#2a2c30' : '#2a2c30', '#52565e', 1.3));
    P.push(k.line(35.2, 25.2, 50.6, 25.2, sil ? '#d8d5ce' : '#6b6f77', 0.8));
  }
  if (o.redX) P.push(k.rect(o.dial === 'tall' ? 46.2 : 47.6, o.dial === 'tall' ? 22.4 - lift : 26.2, 1.3, 2.2, 0.3, RED, 0));
  // rewind (FM3A: wide exposure-compensation collar)
  if (o.fm3a) P.push(k.dial(84.6, 24.2, 19.6, 5.2, c.dial, c.knurl, 1.6));
  else P.push(k.rect(86, 26, 17, 3.6, 1, '#2a2c30', 1.1));
  P.push(k.rect(89, 21.4, 11, 4.8, 1.4, '#2a2c30', 1.1), k.line(90.6, 22.6, 98.4, 22.6, '#52565e', 0.9));
  // body
  P.push(k.lug(14, 38, -1), k.lug(106, 38, 1));
  P.push(k.rect(14, 29, 92, 44, 1.5, c.body, 1.5));
  P.push(k.path('M15.5,29 L104.5,29 Q106,29 106,30.5 L106,39.4 L14,39.4 L14,30.5 Q14,29 15.5,29 Z', c.plate, 1.3));
  P.push(k.path('M14,70 L106,70 L106,72 L104,74 L16,74 L14,72 Z', c.plate, 1.2));
  // mount housing
  P.push(k.path('M49.6,33.6 L85.6,33.6 L87.8,60 L87.4,71.4 Q87,75.6 82.6,75.6 L52.6,75.6 Q48.2,75.6 47.8,71.4 L47.4,60 Z', c.panel, 1.2));
  // prism
  P.push(k.rect(60.8, 13.4 - lift, 14, 2.2, 0.5, sil ? '#cfd2d6' : '#3d4047', 0.9));
  P.push(k.path(`M52.4,34 L55.4,${n(23 - lift / 2)} L60,${n(15.4 - lift)} L75,${n(15.4 - lift)} L79.6,${n(23 - lift / 2)} L82.6,34 Z`, c.prism, 1.4));
  P.push(k.path('M55.6,32.6 L57.2,26 L77.8,26 L79.4,32.6 Z', c.slot, sil ? 0 : 0.7, c.slotLine));
  // meter-coupling lever (non-AI capable bodies)
  if (o.meterTab) P.push(k.path('M75.2,36.4 L79.4,37.6 L78.8,39.6 L74.6,38.4 Z', sil ? '#d8d5ce' : '#b4b7be', 0.9));
  // front controls
  P.push(k.rect(43.3, 46.8, 2.4, 5, 0.6, '#2a2c30', 0.9));
  P.push(k.timer(41.6, 64.6, 8.6, '#2a2c30', sil ? '#d8d5ce' : '#b4b7be'));
  P.push(k.mount(67.6, 55.4, 19));
  P.push(k.circle(84.8, 43.4, 0.9, c.dot, 0));
  P.push(k.button(92, 55.6, 2.3, sil ? '#d8d5ce' : '#b4b7be', '#111214'));
  P.push(k.circle(95.2, 36.2, 2.3, '#2a2c30', 1));
  return svg(P);
}

// ---------- Pentax LX (FA-1): all-black, slim finger ridge, square strap-fastener blocks on the top
// plate corners, multi-function self-timer lever, lens release low-left of the K mount, red mount index.
function pentaxLX() {
  const c = PAL.black, k = kit(c), P = [];
  P.push(k.rect(19, 25.4, 9.4, 4.6, 1, c.dial, 1.1), k.line(20.2, 27.2, 27.2, 27.2, '#52565e', 0.8));
  P.push(k.rect(29.4, 24.6, 7.2, 5.4, 1, c.dial, 1.1), k.rect(31.5, 22.8, 3, 2, 0.7, '#c5c8ce', 0.9));
  P.push(k.dial(37.6, 21.4, 11.6, 8.6, c.dial, '#52565e', 1.5));
  P.push(k.dial(84.8, 24.4, 18.4, 5.6, c.dial, '#52565e', 1.6));
  P.push(k.rect(89.4, 19.6, 10, 4.8, 1.6, c.dial, 1.1), k.line(91.2, 21.8, 97.6, 21.8, '#52565e', 0.9));
  P.push(k.rect(14, 30, 92, 44, 2.6, c.body, 1.5));
  P.push(k.path('M16.6,30 L103.4,30 Q106,30 106,32.6 L106,37.6 L14,37.6 L14,32.6 Q14,30 16.6,30 Z', '#27292d', 1.2));
  P.push(k.line(16, 31.4, 104, 31.4, '#3a3d44', 0.7));
  P.push(k.path('M14,70.6 L106,70.6 L106,71.4 Q106,74 103.4,74 L16.6,74 Q14,74 14,71.4 Z', '#26282c', 1.1));
  P.push(k.path('M14,37.8 L18.6,37.8 Q19.8,54 18.6,70.4 L14,70.4 Z', '#232529', 1));
  // strap fasteners
  for (const x of [20.6, 93.4]) {
    P.push(k.stroke(`M${n(x - 3.2)},38.4 L${n(x - 3.2)},40.2 L${n(x + 3.2)},40.2 L${n(x + 3.2)},38.4`, '#9ea2aa', 0.9));
    P.push(k.rect(x - 3.6, 32.4, 7.2, 6.4, 1, '#232528', 1));
  }
  P.push(k.circle(47.6, 32.6, 0.8, RED, 0));
  // mount surround
  P.push(k.path('M47,31 L86,31 L86,71.4 Q86,73.6 83.8,73.6 L49.2,73.6 Q47,73.6 47,71.4 Z', '#1d1f22', 1));
  // FA-1 finder
  P.push(k.rect(60.4, 13.4, 12.4, 2, 0.5, '#3d4047', 0.9));
  P.push(k.rect(48.8, 25.6, 35.4, 5.6, 1, '#232528', 1.2));
  P.push(k.path('M50.8,26 L55.2,15.2 L77.8,15.2 L82.2,26 Z', c.prism, 1.4));
  P.push(k.path('M54.4,24.6 L56.2,19.4 L76.8,19.4 L78.6,24.6 Z', c.slot, 0.7, c.slotLine));
  P.push(k.circle(50.4, 28.4, 0.9, '#52565e', 0));
  // front controls
  P.push(k.timer(44.4, 54, 10, '#2a2c30', '#9ea2aa'));
  P.push(k.path('M47.4,62.4 L50.6,61.6 L51.6,65.2 L48.4,66 Z', '#2a2c30', 0.9));
  P.push(k.mount(66.5, 53.4, 19));
  P.push(k.circle(72.4, 37.2, 1.3, RED, 0));
  P.push(k.circle(22.2, 66.6, 1.6, '#2a2c30', 0.8, '#9ea2aa'));
  return svg(P);
}

const ICONS = {
  'pentax-lx': { black: pentaxLX() },
  'nikon-f': { silverBlack: nikonF('silver'), black: nikonF('black') },
  'nikon-f2': { silverBlack: nikonF2('silver'), black: nikonF2('black') },
  'nikon-f3': { black: nikonF3() },
  'nikon-f4': { black: nikonF4() },
  'nikon-f5': { black: nikonF5() },
  'nikon-f6': { black: nikonF6() },
};
const FAM = {
  'nikon-fm': { dial: 'tall', meterTab: true },
  'nikon-fe': { dial: 'flat', meterTab: true },
  'nikon-fm2': { dial: 'tall', broad: true, redX: true },
  'nikon-fe2': { dial: 'flat', broad: true, redX: true },
  'nikon-fm3a': { dial: 'tall', broad: true, redX: true, fm3a: true },
};
for (const [id, o] of Object.entries(FAM)) ICONS[id] = { silverBlack: compact('silver', o), black: compact('black', o) };

const out = process.argv[2];
let js = `// Built-in camera icons (schemaVersion 1.0, viewBox 0 0 120 80), refined from Simon's supplied set.
// Front views traced from straight-on reference photos and published body dimensions, so each model's
// proportions, finder shape, grip and front controls match the real camera. Keyed by model id; each
// entry holds the finishes that model ships in.
export const ICON_SET = {
`;
for (const [id, f] of Object.entries(ICONS)) {
  js += `  '${id}': {\n`;
  for (const [key, s] of Object.entries(f)) js += `    ${key}: "${s}",\n`;
  js += '  },\n';
}
js += '};\n';
fs.writeFileSync(out, js);
console.log('wrote', out, js.length);
