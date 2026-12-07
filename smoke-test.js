/* Azz Music v1 — jsdom smoke */
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const html = fs.readFileSync('/home/user/Azz_Music/index.html', 'utf8');
let fails = [];
const ok = (c, m) => { if (!c) fails.push(m); console.log((c ? 'PASS' : 'FAIL') + ' · ' + m); };

const errs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => { const m = String(e.message || e); if (/getContext|scrollTo|Not implemented|createObjectURL/.test(m)) return; errs.push('jsdomError: ' + m); });
vc.on('error', (...a) => errs.push('console.error: ' + a.join(' ')));
const dom = new JSDOM(html, {
  url: 'https://arbazx1407.github.io/azzmusic/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc
});
const w = dom.window, doc = w.document;
const q = s => doc.querySelector(s), qa = s => [...doc.querySelectorAll(s)];

/* ---- synthetic ID3v2.3 buffer ---- */
function id3buf() {
  const enc = 0;
  const frame = (id, text) => {
    const body = Buffer.concat([Buffer.from([enc]), Buffer.from(text, 'latin1')]);
    const h = Buffer.alloc(10);
    h.write(id, 0, 'ascii');
    h.writeUInt32BE(body.length, 4);
    h.writeUInt16BE(0, 8);
    return Buffer.concat([h, body]);
  };
  const frames = Buffer.concat([frame('TIT2', 'Night Drive'), frame('TPE1', 'Azz Band'), frame('TALB', 'Demo Album')]);
  const hdr = Buffer.alloc(10);
  hdr.write('ID3', 0, 'ascii'); hdr[3] = 3; hdr[4] = 0;
  const sz = frames.length;
  hdr[6] = (sz >> 21) & 127; hdr[7] = (sz >> 14) & 127; hdr[8] = (sz >> 7) & 127; hdr[9] = sz & 127;
  return Buffer.concat([hdr, frames]);
}

setTimeout(async () => {
  /* A · boot */
  ok(q('#pxh svg'), 'pixel headline renders');
  ok(q('#pxe svg'), 'empty-state pixel head renders');
  ok(q('#empty').hidden === false, 'empty state visible at boot');
  ok(q('#list').children.length === 0, 'starts with empty library view');
  ok(/AZZM/.test(String(Object.keys(w))), 'AZZM hook exposed');
  ok(w.AZZM.dbmode() === 'mem' || w.AZZM.dbmode() === 'idb', 'storage mode resolved: ' + w.AZZM.dbmode());
  ok(q('#impbtn').textContent.includes('Add'), 'import button labelled');
  ok(q('#dmbtn svg'), 'theme button icon');
  ok(q('meta[name="theme-color"]'), 'theme-color meta present');

  /* B · tag parser */
  const buf = id3buf();
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const tg = w.AZZM.parse(ab);
  ok(tg.title === 'Night Drive', 'ID3 TIT2 parsed: ' + tg.title);
  ok(tg.artist === 'Azz Band', 'ID3 TPE1 parsed: ' + tg.artist);
  ok(tg.album === 'Demo Album', 'ID3 TALB parsed: ' + tg.album);
  const tg2 = w.AZZM.parse(new Uint8Array([1, 2, 3, 4]).buffer);
  ok(tg2.title === '' && tg2.cover === null, 'non-ID3 buffer safe');

  /* C · ingest + list */
  const f1 = new w.File([ab], 'Fallback - Song Two.mp3', { type: 'audio/mpeg' });
  const n = await w.AZZM.ingest([f1]);
  ok(n === 1, 'ingest added 1 track');
  ok(w.AZZM.lib().length === 1, 'library has 1 track');
  ok(w.AZZM.lib()[0].title === 'Night Drive', 'tag title wins over filename');
  ok(qa('#list .row').length === 1, 'row rendered');
  ok(q('#libstat').textContent.includes('1 TRACK'), 'lib stat updated');
  ok(q('#empty').hidden === true, 'empty state hidden after ingest');

  const plain = Buffer.from('garbage-not-audio-tags');
  const pb = plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength);
  const f2 = new w.File([pb], 'Solo Artist - Third Track.mp3', { type: 'audio/mpeg' });
  await w.AZZM.ingest([f2]);
  ok(w.AZZM.lib().length === 2, 'second track ingested');
  const t2 = w.AZZM.lib().find(t => t.title === 'Third Track');
  ok(t2 && t2.artist === 'Solo Artist', 'filename fallback artist/title split');

  /* D · playback state machine */
  const id1 = w.AZZM.lib()[0].id, id2 = t2.id;
  w.AZZM.play(id2);
  ok(w.AZZM.cur() === id2, 'current track set');
  ok(w.AZZM.q().length === 2, 'queue = context list');
  ok(w.AZZM.q()[0] === id2, 'queue ordered by recently added');
  ok(!q('#mini').hidden, 'mini player visible');
  ok(q('#mmid .mt').textContent === 'Third Track', 'mini title');
  w.AZZM.next();
  ok(w.AZZM.cur() === id1, 'next advances queue');
  w.AZZM.prev();
  ok(w.AZZM.cur() === id2, 'prev returns (currentTime 0 path)');
  w.AZZM.setRep(2);
  ok(w.AZZM.rep() === 2, 'repeat-one set');
  w.AZZM.setRep(0);
  w.AZZM.setShuf(true);
  ok(w.AZZM.shuf() === true, 'shuffle flag');
  w.AZZM.setShuf(false);

  /* E · search filter */
  const qi = q('#q');
  qi.value = 'third';
  qi.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(qa('#list .row').length === 1 && q('#list .rt').textContent.includes('Third'), 'search filters list');
  qi.value = '';
  qi.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(qa('#list .row').length === 2, 'search cleared restores');

  /* F · queue UI */
  q('#mmid').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(q('#full').classList.contains('open'), 'full player opens from mini');
  ok(q('#ftitle').textContent === 'Third Track', 'full title synced');
  q('#qseg [data-qv="next"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(q('#qlist').textContent.includes('Night Drive'), 'up-next list shows following track');
  q('#qseg [data-qv="now"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(qa('#qlist .qrow').length === 2, 'playing list shows whole queue');
  qa('#qlist .qrow')[1].dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.cur() === id1, 'queue tap jumps to track');

  /* G · delete two-tap */
  const del = q('[data-del="' + id2 + '"]');
  del.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.lib().length === 2, 'first tap only arms');
  del.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(w.AZZM.lib().length === 1, 'second tap deletes');
  ok(qa('#list .row').length === 1, 'list re-rendered after delete');

  /* H · theme toggle */
  q('#dmbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(doc.documentElement.getAttribute('data-dm') === 'l', 'theme flips to light');
  q('#dmbtn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  ok(doc.documentElement.getAttribute('data-dm') === 'd', 'theme flips back to dark');

  /* I · assets */
  const sw = fs.readFileSync('/home/user/Azz_Music/sw.js', 'utf8');
  ok(/azzmusic-v1/.test(sw), 'sw cache name azzmusic-v1');
  const mf = fs.readFileSync('/home/user/Azz_Music/manifest.webmanifest', 'utf8');
  ok(/"display": "standalone"/.test(mf), 'manifest standalone');
  ok(/icon-maskable-512/.test(mf), 'manifest maskable icon');
  ['icon-32.png', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'].forEach(f =>
    ok(fs.existsSync('/home/user/Azz_Music/' + f), 'icon present: ' + f));

  console.log('---');
  console.log('SMOKE FAILS:', fails.length ? fails : 'none');
  console.log('ERRORS:', errs.length ? errs : 'none');
  process.exit(fails.length || errs.length ? 1 : 0);
}, 600);
