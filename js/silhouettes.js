// Hand-drawn front-view silhouettes for the 12 built-in bodies. viewBox 0 0 120 80, 1.5px outlines.
// Front view: the photographer's right hand (grip, shutter dial, advance lever) is on the LEFT
// of the drawing; the rewind side is on the right. Red accents are generic marks, not logos.

const FINISH = {
  black: {
    metal: '#1e1e1e', metalLine: '#b4b4b0', detail: '#8f8f8a',
    leather: '#0e0e0e', leatherLine: '#8a8a86', glass: '#040404', ring: '#2c2c2c',
  },
  'silver-black': {
    metal: '#d9d9d5', metalLine: '#2a2a2a', detail: '#6a6a66',
    leather: '#121212', leatherLine: '#8a8a86', glass: '#040404', ring: '#b9b9b5',
  },
};
const RED = '#d7192f';

function kit(c) {
  const o = 'stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"';
  const t = 'stroke-width="1" stroke-linecap="round" fill="none"';
  return {
    metal: (d) => `<path d="${d}" fill="${c.metal}" stroke="${c.metalLine}" ${o}/>`,
    leather: (d) => `<path d="${d}" fill="${c.leather}" stroke="${c.leatherLine}" ${o}/>`,
    line: (d, color = c.detail) => `<path d="${d}" stroke="${color}" ${t}/>`,
    red: (d, w = 1.6) => `<path d="${d}" stroke="${RED}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`,
    dot: (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.metal}" stroke="${c.metalLine}" stroke-width="1"/>`,
    // Knurled dial seen edge-on
    dial: (x, y, w, h) => {
      let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${c.metal}" stroke="${c.metalLine}" ${o}/>`;
      for (let k = x + 2; k < x + w - 1; k += 2) s += `<line x1="${k}" y1="${y + 1.2}" x2="${k}" y2="${y + h - 1.2}" stroke="${c.detail}" stroke-width="0.6"/>`;
      return s;
    },
    // Bayonet mount: flange, bayonet ring, throat, mirror hint
    mount: (cx, cy, r = 13.5) => `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${c.ring}" stroke="${c.metalLine}" ${o}/>
      <circle cx="${cx}" cy="${cy}" r="${r - 2.6}" fill="${c.metal}" stroke="${c.metalLine}" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="${r - 4.6}" fill="${c.glass}" stroke="${c.detail}" stroke-width="0.8"/>
      <path d="M${cx - (r - 6.5)} ${cy - 1} L${cx + (r - 6.5)} ${cy - 1}" stroke="#3a3a38" stroke-width="0.8"/>
      <circle cx="${cx + r + 3}" cy="${cy - 5}" r="1.8" fill="${c.metal}" stroke="${c.metalLine}" stroke-width="1"/>`,
  };
}

// Classic metal body: leatherette band between a top plate and a bottom plate.
function classicBody(k, { rx = 2.5, top = 33, bottom = 71 } = {}) {
  return [
    k.metal(`M10 ${bottom - 5} L110 ${bottom - 5} L110 ${bottom - rx} Q110 ${bottom} ${110 - rx} ${bottom} L${10 + rx} ${bottom} Q10 ${bottom} 10 ${bottom - rx} Z`),
    k.leather(`M10 ${top + 6} L110 ${top + 6} L110 ${bottom - 5} L10 ${bottom - 5} Z`),
    k.metal(`M10 ${top + 7} L10 ${top + rx} Q10 ${top} ${10 + rx} ${top} L${110 - rx} ${top} Q110 ${top} 110 ${top + rx} L110 ${top + 7} Z`),
  ].join('');
}

const timer = (k) => k.metal('M32 43 L36 43 L37.5 55 L33.5 55 Z');

const DRAW = {
  // Pentax LX: low, stepped weather-sealed finder; flat shoulders; small grip bump.
  lx(k) {
    return [
      classicBody(k, { rx: 4, top: 35 }),
      k.leather('M10 42 L19 42 Q22 54 19 66 L10 66 Z'),
      k.dial(16, 30, 15, 5), k.line('M14 29 L33 28.2'), k.dot(23.5, 27.5, 1.6),
      k.dial(89, 31, 13, 4),
      k.metal('M39 35 L41 29 L48 28 L50 18 Q51 16.5 53 16.5 L67 16.5 Q69 16.5 70 18 L72 28 L79 29 L81 35 Z'),
      k.line('M50 28 L70 28'), k.line('M54 22 L66 22'),
      timer(k),
      k.mount(60, 52),
    ].join('');
  },

  // Nikon F: tall, angular eye-level prism with a sharp triangular nose; boxy body.
  f(k) {
    return [
      classicBody(k, { rx: 1 }),
      k.dial(15, 27, 17, 6), k.line('M13 26 L33 25'), k.dot(23.5, 24.4, 1.5),
      k.metal('M88 28 L102 28 L102 33 L88 33 Z'), k.line('M90 26.5 L100 26.5'),
      k.metal('M44 33 L44 24 L53 9.5 L67 9.5 L76 24 L76 33 Z'),
      k.line('M49 24 L56 13.5 L64 13.5 L71 24 Z'),
      timer(k),
      k.mount(60, 52),
    ].join('');
  },

  // Nikon F2 Photomic: wide, square-shouldered metering finder with a needle window; turrets.
  f2(k) {
    return [
      classicBody(k, { rx: 3 }),
      k.dial(14, 26, 19, 7), k.line('M12 25 L34 24'), k.dot(23.5, 23.4, 1.6),
      k.metal('M87 27 L103 27 L103 33 L87 33 Z'), k.line('M89 25.5 L101 25.5'),
      k.metal('M35 33 L36.5 17.5 Q37 15 40 15 L80 15 Q83 15 83.5 17.5 L85 33 Z'),
      k.line('M45 33 L48 21 L72 21 L75 33'),
      k.metal('M54 10.5 L66 10.5 L67 15 L53 15 Z'),
      k.line('M56.5 12.8 L63.5 12.8', '#d7d7d3'),
      timer(k),
      k.mount(60, 52),
    ].join('');
  },

  // Nikon F3: crowned DE-2 finder, illuminator button, Giugiaro grip with a contoured red line.
  f3(k) {
    return [
      classicBody(k, { rx: 2.5 }),
      k.leather('M10 40 L23 40 Q27 53 23 66 L10 66 Z'),
      k.red('M21.5 42.5 Q25 53 21.5 63.5'),
      k.dial(15, 28, 15, 5), k.metal('M21 24.5 L25 24.5 L25 28 L21 28 Z'), k.line('M13 27 L31 26.3'),
      k.metal('M88 29 L102 29 L102 33 L88 33 Z'),
      k.metal('M43 33 L44.5 20 L50 12.5 L70 12.5 L75.5 20 L77 33 Z'),
      k.line('M46.5 20.5 L73.5 20.5'), k.line('M52 27 L68 27'),
      k.dot(47, 24.5, 1.5),
      k.line('M35 57 L38 63'),
      k.mount(60, 52),
    ].join('');
  },

  // Nikon F4: chunky curved grip, tall boxy DP-20 finder, stacked dials on the rewind side, sloped shoulders.
  f4(k) {
    return [
      k.metal('M12 69 L108 69 L108 72 Q108 75 105 75 L15 75 Q12 75 12 72 Z'),
      k.leather('M12 40 L108 40 L108 69 L12 69 Z'),
      k.metal('M12 40 L14 35 L38 33 L82 33 L104 34 L108 37 L108 40 Z'),
      k.leather('M24 36 Q9 37 6 50 Q4 64 11 72 L30 72 Q34 54 30 36 Z'),
      k.dot(17, 33.5, 2.6), k.dial(18, 27.5, 16, 5),
      k.dial(86, 29, 18, 4.5), k.dial(88, 25, 14, 4),
      k.metal('M39 33 L41 15 Q41.5 11 45 11 L75 11 Q78.5 11 79 15 L81 33 Z'),
      k.line('M44 33 L47 19 L73 19 L76 33'), k.line('M52 15 L68 15'),
      k.line('M36 60 L39 65'),
      k.mount(60, 53, 14),
    ].join('');
  },

  // Nikon F5: tall near-square body, integrated vertical grip, rounded DP-30 hump, curved red swoosh.
  f5(k) {
    return [
      k.leather('M14 31 Q14 28 18 28 L104 28 Q108 28 108 32 L108 74 Q108 78 104 78 L18 78 Q14 78 14 74 Z'),
      k.line('M14 63 L108 63'),
      k.metal('M14 31 Q16 27.5 24 27 L42 26 L78 26 L100 27 Q106 27.5 108 31 L108 34 L14 34 Z'),
      k.leather('M26 30 Q9 31 6.5 46 Q5 62 9 72 Q11 78 18 78 L31 78 Q35 54 31 30 Z'),
      k.red('M8.5 46 Q12 35 25 32.5', 1.8),
      k.dot(18, 26, 2.6), k.dot(13.5, 70, 2.2),
      k.metal('M34 27 Q36 13 48 10 L72 10 Q84 13 86 27 Z'),
      k.line('M44 21 L76 21'), k.line('M52 15.5 L68 15.5'),
      k.metal('M88 22.5 L102 22.5 Q104 22.5 104 24.5 L104 27 L86 27 L86 24.5 Q86 22.5 88 22.5 Z'),
      k.mount(60, 46, 14),
    ].join('');
  },

  // Nikon F6: sleek sculpted body, rounded prism, angled red grip accent, no vertical grip.
  f6(k) {
    return [
      k.leather('M12 38 L108 38 L108 66 Q108 71 103 71 L17 71 Q12 71 12 66 Z'),
      k.metal('M12 39 Q13 33 20 31.5 L44 30 L76 30 L100 31.5 Q107 33 108 39 Z'),
      k.leather('M27 34 Q10 35 7 48 Q5 62 10 69 Q12 71 17 71 L30 71 Q34 52 30 34 Z'),
      k.red('M10 50 L19 37.5', 1.8),
      k.dot(19, 30.5, 2.4),
      k.metal('M39 31 Q40 17 50 13.5 L70 13.5 Q80 17 81 31 Z'),
      k.line('M46 24 L74 24'), k.line('M53 18.5 L67 18.5'),
      k.metal('M87 26 L102 26 Q104 26 104 28 L104 31 L85 31 L85 28 Q85 26 87 26 Z'),
      k.mount(60, 52, 14),
    ].join('');
  },

  // FM / FE family: compact metal body, pointed pentaprism, optional hot shoe.
  compact(k, { shoe = false, bigDial = false, collar = false } = {}) {
    return [
      classicBody(k, { rx: 2.5, top: 34 }),
      bigDial ? k.dial(14, 28, 19, 6) : k.dial(15, 29, 17, 5),
      collar ? k.metal('M16.5 25.5 L30.5 25.5 L30.5 28 L16.5 28 Z') : '',
      k.line(collar ? 'M13 25 L34 24.2' : 'M13 27.6 L34 26.8'), k.dot(23.5, collar ? 23.6 : 26.2, 1.5),
      k.metal('M88 29.5 L102 29.5 L102 34 L88 34 Z'), k.line('M90 28 L100 28'),
      k.metal('M44 34 L48.5 22.5 L56.5 12.5 L63.5 12.5 L71.5 22.5 L76 34 Z'),
      k.line('M50.5 26 L69.5 26'), k.line('M53 22.5 L57.5 16.5 L62.5 16.5 L67 22.5'),
      shoe ? k.metal('M53 9 L67 9 L67 12.5 L53 12.5 Z') : '',
      timer(k),
      k.mount(60, 53),
    ].join('');
  },
};

const SHAPES = {
  'pentax-lx': (k) => DRAW.lx(k),
  'nikon-f': (k) => DRAW.f(k),
  'nikon-f2': (k) => DRAW.f2(k),
  'nikon-f3': (k) => DRAW.f3(k),
  'nikon-f4': (k) => DRAW.f4(k),
  'nikon-f5': (k) => DRAW.f5(k),
  'nikon-f6': (k) => DRAW.f6(k),
  'nikon-fm': (k) => DRAW.compact(k),
  'nikon-fe': (k) => DRAW.compact(k, { bigDial: true }),
  'nikon-fm2': (k) => DRAW.compact(k, { shoe: true }),
  'nikon-fe2': (k) => DRAW.compact(k, { shoe: true, bigDial: true }),
  'nikon-fm3a': (k) => DRAW.compact(k, { shoe: true, bigDial: true, collar: true }),
};

export function cameraSVG(shape, finish = 'black') {
  const k = kit(FINISH[finish] || FINISH.black);
  const draw = SHAPES[shape] || SHAPES['nikon-fm'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">${draw(k)}</svg>`;
}
