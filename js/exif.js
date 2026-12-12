// Minimal EXIF reader for JPEG: pulls only the exposure fields the light meter needs.
const TAGS = {
  0x829a: 'ExposureTime',
  0x829d: 'FNumber',
  0x8827: 'ISO',
  0x9201: 'ShutterSpeedValue',
  0x9202: 'ApertureValue',
  0x9204: 'ExposureBiasValue',
  0x920a: 'FocalLength',
  0x8769: 'ExifIFD',
};

export function readExposureExif(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength < 4) return null;
  if (v.getUint16(0) !== 0xffd8) return scanForExif(v); // HEIC and other containers
  let off = 2;
  while (off + 4 < v.byteLength) {
    const marker = v.getUint16(off);
    const len = v.getUint16(off + 2);
    if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return parseTiff(v, off + 10);
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break;
    off += 2 + len;
  }
  return null;
}

// HEIC keeps EXIF as an item ("Exif\0\0" then a TIFF header); find it without a full box parser.
function scanForExif(v) {
  const n = Math.min(v.byteLength - 10, 4 * 1024 * 1024);
  for (let i = 0; i < n; i++) {
    if (v.getUint32(i) === 0x45786966 && v.getUint16(i + 4) === 0) {
      const t = v.getUint32(i + 6);
      if (t === 0x4d4d002a || t === 0x49492a00) { const r = parseTiff(v, i + 6); if (r && r.ExposureTime) return r; }
    }
  }
  return null;
}

function parseTiff(v, start) {
  const little = v.getUint16(start) === 0x4949;
  const u16 = (o) => v.getUint16(start + o, little);
  const u32 = (o) => v.getUint32(start + o, little);
  const i32 = (o) => v.getInt32(start + o, little);
  const out = {};
  const readIFD = (ifd) => {
    if (start + ifd + 2 > v.byteLength) return;
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (start + e + 12 > v.byteLength) return;
      const name = TAGS[u16(e)];
      if (!name) continue;
      const type = u16(e + 2);
      const valOff = e + 8;
      let val;
      if (type === 3) val = u16(valOff);
      else if (type === 4) val = u32(valOff);
      else if (type === 5) { const p = u32(valOff); val = u32(p) / (u32(p + 4) || 1); }
      else if (type === 10) { const p = u32(valOff); val = i32(p) / (i32(p + 4) || 1); }
      if (name === 'ExifIFD') readIFD(val);
      else if (val != null && isFinite(val)) out[name] = val;
    }
  };
  readIFD(u32(4));
  // APEX fallbacks
  if (!out.ExposureTime && out.ShutterSpeedValue != null) out.ExposureTime = Math.pow(2, -out.ShutterSpeedValue);
  if (!out.FNumber && out.ApertureValue != null) out.FNumber = Math.pow(2, out.ApertureValue / 2);
  return out;
}
