import { edgeAngle, zeroFor, StillReader, PoseReader, Session, Simulator, orient, findMount, balance, wrap180, judge, steady } from './core.js';
import * as sensor from './sensor.js';
import { SOUNDS, startSound, setSound, tone, tryOut, stopTry, chime, even, alarm } from './sound.js';
import { Dial, edgePicture } from './dial.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const de = (n, d = 1) => n.toFixed(d).replace('.', ',');
const deg = (n) => `${de(n, n % 1 ? 1 : 0)}°`;
const pct = (x) => `${Math.round(x * 100)} %`;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const day = (at) => new Date(at).toLocaleDateString('de-DE', { dateStyle: 'medium' });
const SIDE = { A: 'Linke Seite', B: 'Rechte Seite' };

// ---- saved data ----
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: works until reload */ } };
let knives = load('sw-knives', [
  { id: 'k1', name: 'Kochmesser', target: 15, wedge: 3 },
  { id: 'k2', name: 'Santoku', target: 12, wedge: 2.4 },
  { id: 'k3', name: 'Taschenmesser', target: 20, wedge: 4 },
]);
let log = load('sw-log', []);
// mount: how the chip sits in the housing. offset: its own error. turns: the tip changes direction with the side.
const set = { knife: 'k1', tol: 1.5, sound: true, kind: 'pluck', volume: 0.6, mount: null, offset: 0, turns: false, ...load('sw-set', {}) };
const keep = () => save('sw-set', set);
const keepKnives = () => save('sw-knives', knives);
const knife = () => knives.find((k) => k.id === set.knife) ?? knives[0];

// ---- state ----
const sim = new Simulator();
let source = null; // null, 'demo' or 'sensor'
let link = 'off', battery = null, version = null, drop = null;
let last = null, zero = null, dirty = true;
let session = null, live = null, shown = null, wasBehind = null, paused = false, blind = false, startedAt = 0;
let waiting = null; // { reader, done } while a pose is being read
const dial = new Dial($('dial')), liveDial = new Dial($('liveDial'));

// ---- samples ----
function sample(t, chip) {
  const s = source === 'sensor' && set.mount ? orient(chip, set.mount) : chip;
  last = s;
  if (waiting) {
    const v = waiting.reader.push(t, waiting.pose ? chip : s.roll);
    if (v !== null) { const { done } = waiting; waiting = null; done(v); }
  }
  if (session && !paused) {
    live = session.push(t, s);
    if (live.changed && set.sound && !blind && Object.values(session.sides).some((b) => b.time > 3)) chime();
  }
  dirty = true;
}
let prev = performance.now(), debt = 0;
function tick(now) {
  // A hidden tab pauses the simulation instead of catching up.
  debt = source === 'demo' ? debt + Math.min(0.1, (now - prev) / 1000) : 0;
  prev = now;
  for (; debt >= 1 / 52; debt -= 1 / 52) sample(sim.t, sim.next(1 / 52));
  if (dirty) { dirty = false; session ? drawLive() : drawIdle(); }
  requestAnimationFrame(tick);
}
/** Reads the roll once it is still. simPose is what the simulated hand does meanwhile. */
function readRoll(simPose, done) { sim.setPose(simPose); waiting = { reader: new StillReader(), done }; dirty = true; }
function readPose(done) { waiting = { reader: new PoseReader(), pose: true, done }; }

// ---- start page ----
const pressed = (on) => `aria-pressed="${on}"`;
function drawIdle() {
  const k = knife(), e = last && edgeAngle(last.roll, zero ?? { A: 0, B: 0 });
  $('num').textContent = e && zero ? `${shown = steady(shown, Math.min(99, e.angle))}°` : '';
  $('say').textContent = !source ? 'Verbinde den Sensor oder probiere die App ohne ihn aus.'
    : link === 'lost' && source === 'sensor' ? 'Verbindung weg. Ich suche den Sensor. Drück seine Taste, falls er schläft.'
    : waiting ? 'Ruhig liegen lassen …'
    : zero === null ? 'Leg den Sensor auf den nassen Stein. Der Pfeil zeigt dorthin, wo gleich die Messerspitze ist.'
    : 'Genullt. Setz den Sensor nah am Klingenrücken auf, Pfeil zur Spitze.';
  dial.draw({ angle: e && zero ? e.angle : k.target, side: e && zero && e.angle > 3 ? e.side : 'A', band: [k.target - set.tol, k.target + set.tol] });
}
function controls() {
  const k = knife(); set.knife = k.id;
  $('knives').innerHTML = knives.map((x) => `<button data-v="${esc(x.id)}" ${pressed(x === k)}>${esc(x.name)}<small>${x.used ? 'zuletzt ' : ''}${deg(x.target)}</small></button>`).join('');
  $('goal').textContent = deg(k.target); $('less').disabled = k.target <= 8; $('more').disabled = k.target >= 35;
  $('soundPick').innerHTML = `<span><b>Ton</b><small>${set.sound ? `${SOUNDS[set.kind]}, Lautstärke ${pct(set.volume)}` : 'aus'}</small></span><span>Ändern</span>`;
  $('tols').innerHTML = [0.5, 1, 1.5, 2, 3].map((v) => `<button data-v="${v}" ${pressed(v === set.tol)}>± ${deg(v)}</button>`).join('');
  $('blind').checked = blind;
  $('go').textContent = !source ? (sensor.supported() ? 'Sensor verbinden' : 'Ohne Sensor ausprobieren') : zero === null ? 'Auf dem Stein nullen' : 'Schleifen starten';
  $('go').disabled = Boolean(waiting) || (source === 'sensor' && link !== 'on');
  $('alt').hidden = source ? zero === null : !sensor.supported();
  $('alt').textContent = source ? 'Neu nullen' : 'Ausprobieren';
  $('link').dataset.s = source === 'sensor' ? link : 'off';
  $('link').querySelector('span').textContent = source === 'demo' ? 'Demo' : source !== 'sensor' ? 'Kein Sensor' : link === 'lost' ? 'Suche Sensor' : battery === null ? 'Verbunden' : `Akku ${battery} %`;
  sim.target = k.target; sim.wedge = k.wedge;
  dirty = true;
}
const pick = (box, then) => { $(box).onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { then(b.dataset.v); keep(); controls(); } }; };
pick('knives', (v) => { set.knife = v; });
for (const [id, step] of [['less', -0.5], ['more', 0.5]]) $(id).onclick = () => { const k = knife(); k.target = Math.min(35, Math.max(8, k.target + step)); keepKnives(); controls(); };
pick('tols', (v) => { set.tol = Number(v); });
$('blind').onchange = (e) => { blind = e.target.checked; };

function zeroNow() {
  readRoll('stone', (v) => { zero = zeroFor(v, set.offset, source === 'sensor' && set.turns); sim.setPose('rest'); controls(); });
  controls();
}
$('go').onclick = () => { if (!source) sensor.supported() ? connect() : demo(); else if (zero === null) zeroNow(); else begin(); };
$('alt').onclick = () => (source ? zeroNow() : demo());
function demo() { source = 'demo'; zero = null; waiting = null; sim.setPose('rest'); controls(); }

// ---- sharpening ----
let lock = null;
async function stayAwake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed or battery saver */ } }
function begin() {
  startSound(); waiting = null; paused = false; live = shown = wasBehind = null; startedAt = Date.now();
  session = new Session({ zero, wedge: knife().wedge, target: knife().target, tolerance: set.tol });
  sim.manual = null; sim.setPose('sharpen');
  $('live').hidden = false; $('end').focus(); stayAwake(); tools();
}
function tools() {
  $('pause').textContent = paused ? 'Weiter' : 'Pause';
  $('liveKnife').textContent = `${knife().name}, Ziel ${deg(knife().target)} ± ${deg(set.tol)}`;
  dirty = true;
}
const SAY = { on: 'Im Ziel', steep: 'Rücken senken', shallow: 'Rücken heben' };
function drawLive() {
  const k = knife(), gone = source !== 'demo' && link !== 'on', on = live?.working && !paused && !gone, hide = blind;
  const off = live ? live.angle - k.target : 0;
  tone(on && set.sound && !hide && !document.hidden ? Math.sign(off) * Math.max(0, Math.abs(off) - set.tol) : 0);
  $('live').dataset.s = on && !hide ? live.state : '';
  $('liveSide').textContent = live?.side ? SIDE[live.side] : '';
  $('liveNum').textContent = hide ? '?' : live ? `${shown = steady(shown, Math.min(99, live.angle))}°` : '–';
  $('liveSay').textContent = gone ? (source ? 'Suche den Sensor' : 'Sensor weg, tipp auf Fertig') : paused ? 'Pause' : !on ? 'Bereit für den nächsten Zug' : hide ? 'Winkel nach Gefühl halten' : SAY[live.state];
  liveDial.draw({ angle: hide || !live ? null : live.angle, side: live?.side ?? 'A', band: hide ? null : [k.target - set.tol, k.target + set.tol] });
  const { A, B } = session.sides, b = balance(A.inBand, B.inBand);
  $('liveClock').textContent = clock(A.time + B.time);
  // Only speaks up on the side that has to catch up. Everything else can wait for the report.
  const catchUp = b.behind && b.behind === live?.side;
  if (wasBehind && !b.behind && live?.side === wasBehind && set.sound && !hide) even();
  wasBehind = b.behind;
  $('hint').textContent = catchUp && !hide && !paused ? `Noch ${clock(b.seconds)} bis beide Seiten gleich sind` : '';
}
$('pause').onclick = () => { paused = !paused; if (!paused) session.t = null; tools(); };
$('mute').onclick = $('soundPick').onclick = () => {
  startSound();
  sheet(`<h2>Ton</h2><p class="soft">Im Ziel ist es still. Je weiter du abweichst, desto deutlicher wird er: hoch heißt zu steil, tief zu flach.</p>
  <div class="sounds">${Object.entries(SOUNDS).map(([id, name]) => `<button data-kind="${id}" ${pressed(set.sound && id === set.kind)}>${name}</button>`).join('')}</div>
  <label class="field">Lautstärke<input id="volume" type="range" min="0.05" max="1" step="0.05" value="${set.volume}"></label>
  <div class="row"><button data-kind="off" ${pressed(!set.sound)}>Ohne Ton</button><button class="main" data-do="close">Fertig</button></div>`, (b) => {
    set.sound = b.dataset.kind !== 'off'; if (set.sound) set.kind = b.dataset.kind;
    setSound(set.kind, set.volume); set.sound ? tryOut() : stopTry(); keep();
    $('sheetBody').querySelectorAll('[data-kind]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  });
  $('volume').oninput = (e) => { set.volume = Number(e.target.value); setSound(set.kind, set.volume); keep(); };
  $('volume').onchange = () => { if (set.sound) tryOut(); };
};
$('end').onclick = () => {
  const r = store();
  session = live = shown = null; stopTry(); tone(0); lock?.release().catch(() => {}); lock = null;
  sim.setPose('rest'); $('live').hidden = true; controls(); report(r); show('report');
};
/** Saves the running session. Called again for the same one, it replaces the entry. */
function store() {
  const r = { ...session.report(), knife: knife().name, at: startedAt, blind, demo: source === 'demo' };
  if (r.time >= 1 && !r.demo) { knife().used = startedAt; keepKnives(); }
  if (r.time >= 1) { log = [r, ...log.filter((x) => x.at !== startedAt)].slice(0, 500); save('sw-log', log); }
  return r;
}
document.addEventListener('visibilitychange', () => {
  if (!session) return;
  // The phone may end a hidden page without notice.
  if (document.hidden) { tone(0); store(); } else stayAwake();
});

// ---- sensor ----
async function connect() {
  const events = {
    onSample: sample,
    onBattery: (v) => { battery = v; controls(); },
    onVersion: (v) => { version = v; },
    onState: (s) => {
      if (session && set.sound && link === 'on' && s !== 'on') alarm();
      link = s;
      if (s === 'off') { source = null; drop = null; battery = null; version = null; waiting = null; last = null; if (!session) zero = null; }
      controls();
    },
  };
  try {
    startSound();
    const old = source; source = 'sensor'; zero = null; waiting = null;
    try { drop = await sensor.connect(events); } catch (e) { source = old; throw e; }
    controls();
    if (!set.mount) setup();
  } catch (e) {
    link = 'off'; controls();
    // Closing the browser's own list of devices is not an error.
    if (e.name !== 'NotFoundError') sheet('<h2>Der Sensor antwortet nicht</h2><p>Drück seine Taste, bis die LED doppelt blinkt. Prüfe dann, ob Bluetooth am Handy an ist, und versuch es noch einmal.</p><div class="row"><button class="main" data-do="retry">Noch einmal verbinden</button></div>', () => { closeSheet(); connect(); });
  }
}

// ---- sheet: settings and guided steps ----
let onSheet = null;
function sheet(html, click) { $('sheetBody').innerHTML = html; onSheet = click; if (!$('sheet').open) $('sheet').showModal(); }
function closeSheet() { $('sheet').close(); }
$('sheet').onclose = () => { if (waiting?.pose) waiting = null; onSheet = null; stopTry(); controls(); };
$('sheet').onclick = (e) => {
  if (e.target === $('sheet')) return closeSheet();
  const b = e.target.closest('button'); if (b?.dataset.do === 'close') closeSheet(); else if (b) onSheet?.(b);
};

const POSE = {
  flat: '<svg class="pose" viewBox="0 0 320 170"><rect class="case" x="136" y="20" width="48" height="112" rx="6"/><path class="arrow" d="M160 74V34M148 46l12-12 12 12"/><text x="160" y="160" text-anchor="middle">Du sitzt hier</text></svg>',
  lift: '<svg class="pose" viewBox="0 0 320 170"><path class="arrow" style="stroke:var(--line)" d="M50 140H270"/><g transform="rotate(30 226 138)"><rect class="case" x="126" y="114" width="100" height="24" rx="5"/></g><path class="go" d="M112 132V74M102 84l10-10 10 10"/><text x="112" y="160" text-anchor="middle">Linke Längsseite</text></svg>',
  back: '<svg class="pose" viewBox="0 0 320 170"><rect class="case" x="136" y="20" width="48" height="112" rx="6"/><path class="arrow" d="M160 78V118M148 106l12 12 12-12"/><path class="go" d="M206 44a50 50 0 0 1 0 64M196 102l10 7 6-11"/><text x="160" y="160" text-anchor="middle">Du sitzt hier</text></svg>',
};
const seek = '<div class="progress"><i></i></div><p class="soft" role="status">Ich warte, bis der Sensor ruhig liegt.</p>';
/** Learns how the chip sits in the housing and its own error, once per device. */
function setup() {
  const chip = (s) => ({ roll: s.roll, pitch: s.pitch, ax: 0, ay: 0 });
  let flat = null, lifted = null;
  const step = (n, title, text, pose, read) => {
    sheet(`<h2>${title}</h2><p>${text}</p>${POSE[pose]}<div class="row"><button class="main" data-do="go">Liegt so</button><button data-do="close">Später</button></div><p class="soft">Schritt ${n} von 4. Das ist nur einmal nötig.</p>`, () => {
      $('sheetBody').querySelector('.row').outerHTML = seek; readPose(read);
    });
  };
  const one = () => step(1, 'Sensor flach hinlegen', 'Leg ihn auf einen ebenen Tisch. Der Pfeil zeigt von dir weg.', 'flat', (s) => { flat = chip(s); two(); });
  const two = (again) => step(2, again ? 'Das war nicht eindeutig' : 'Linke Längsseite anheben', 'Kipp den Sensor etwa 30° nach rechts, der Pfeil zeigt weiter von dir weg. Tipp auf den Knopf und halt ihn still.', 'lift', (s) => {
    lifted = chip(s);
    const m = findMount(flat, lifted);
    if (m) { set.mount = m; three(); } else two(true);
  });
  const three = () => step(3, 'Umdrehen', 'Leg ihn wieder flach an dieselbe Stelle, jetzt zeigt der Pfeil zu dir. So trenne ich seinen eigenen Fehler von der Neigung des Tischs.', 'back', (s) => {
    const a = orient(flat, set.mount).roll, b = orient(chip(s), set.mount).roll;
    set.offset = wrap180(a + wrap180(b - a) / 2); keep(); four();
  });
  const four = () => sheet(`<h2>Wie wechselst du die Seite?</h2><p>Das brauche ich, um einen schief liegenden Stein auf beiden Seiten richtig herauszurechnen.</p>
    <div class="row"><button data-turn="0">Ich dreh das Messer um, die Spitze zeigt in dieselbe Richtung</button><button data-turn="1">Ich wechsle die Hand, die Spitze zeigt danach andersherum</button></div><p class="soft">Schritt 4 von 4. Du kannst es später beim Sensor ändern.</p>`, (b) => { set.turns = b.dataset.turn === '1'; zero = null; keep(); closeSheet(); });
  one();
}

$('link').onclick = () => {
  const can = sensor.supported(), on = source === 'sensor';
  sheet(`<h2>Sensor</h2>
  <p class="soft">${on ? `${link === 'lost' ? 'Wird gesucht' : 'Verbunden'}${battery === null ? '' : `, Akku ${battery} %${battery <= 15 ? ', bitte laden' : ''}`}${version ? `, Firmware ${esc(version)}` : ''}.`
    : can ? 'Drück die Taste am Sensor, bis die LED doppelt blinkt. Dann verbinden.'
    : /iPad|iPhone/.test(navigator.userAgent) ? 'Safari kann kein Bluetooth. Öffne die App auf dem iPhone im Browser Bluefy.'
    : 'Dieser Browser erlaubt hier kein Bluetooth. Öffne die App in Chrome über ihre eigene https-Adresse.'}</p>
  <div class="row">${can ? `<button class="main" data-do="${on ? 'drop' : 'connect'}">${on ? 'Trennen' : 'Sensor verbinden'}</button>` : ''}
  ${source !== 'demo' && !on ? '<button data-do="demo">Ohne Sensor ausprobieren</button>' : ''}${on && link === 'on' ? '<button data-do="setup">Neu einrichten</button>' : ''}</div>
  ${set.mount ? `<label class="switch"><input type="checkbox" id="turns"${set.turns ? ' checked' : ''}><span><b>Spitze dreht sich beim Seitenwechsel</b>An, wenn du die Hand wechselst. Danach neu nullen.</span></label>` : ''}
  <div class="item"><h3>Daten</h3><p class="soft">Alles bleibt auf diesem Gerät.</p><div class="row"><button data-do="csv">Verlauf als CSV</button><button data-do="backup">Sicherung speichern</button><button data-do="restore">Sicherung laden</button></div><p id="dataNote" role="status"></p></div>
  <div class="row"><button data-do="close">Schließen</button></div>`, (b) => {
    const what = b.dataset.do;
    if (what === 'csv') download('schleifwinkel.csv', csv());
    else if (what === 'backup') download('schleifwinkel-sicherung.json', JSON.stringify({ app: 'schleifwinkel', knives, log, set }));
    else if (what === 'restore') restore();
    else if (what === 'setup') setup();
    else { closeSheet(); if (what === 'drop') drop?.(); if (what === 'connect') connect(); if (what === 'demo') demo(); }
  });
  if ($('turns')) $('turns').onchange = (e) => { set.turns = e.target.checked; zero = null; keep(); controls(); };
};

function download(name, text) {
  const a = document.createElement('a');
  // The mark at the start makes Excel read the umlauts correctly.
  a.href = URL.createObjectURL(new Blob([name.endsWith('.csv') ? '\ufeff' : '', text], { type: 'text/plain' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function csv() {
  // A leading = + - @ would run as a formula in a spreadsheet.
  const cell = (s) => `"${String(s).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const rows = log.map((r) => [new Date(r.at).toLocaleString('de-DE'), cell(r.knife), de(r.target), de(r.tolerance), de(r.mean, 2), de(r.spread, 2), de(100 * r.inBand, 0), Math.round(r.A.time), Math.round(r.B.time), r.A.strokes, r.B.strokes, r.demo ? 'ja' : 'nein']);
  return ['Datum;Messer;Ziel °;Toleranz °;Mittel °;Streuung °;Im Ziel %;Links s;Rechts s;Striche links;Striche rechts;Demo', ...rows.map((r) => r.join(';'))].join('\r\n');
}
function restore() {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json';
  input.onchange = async () => {
    const say = (t) => { const n = $('dataNote'); if (n) n.textContent = t; };
    try {
      const d = JSON.parse(await input.files[0].text());
      const num = Number.isFinite;
      if (d.app !== 'schleifwinkel' || !d.knives?.length || !Array.isArray(d.log)) throw new Error('foreign file');
      if (!d.knives.every((k) => k.id && k.name && num(k.target) && num(k.wedge)) || !d.log.every((r) => num(r.at) && num(r.mean) && num(r.target) && r.A && r.B && r.bins)) throw new Error('damaged');
      knives = d.knives; log = d.log; Object.assign(set, d.set); keepKnives(); save('sw-log', log); keep(); setSound(set.kind, set.volume); controls(); show(tab);
      say(`Geladen: ${knives.length} Messer und ${log.length} Sitzungen.`);
    } catch { say('Diese Datei ist keine Sicherung aus dieser App. Es wurde nichts geändert.'); }
  };
  input.click();
}

// ---- report ----
function report(r) {
  const box = $('report');
  if (r.time < 1) { box.innerHTML = '<h2>Zu kurz für einen Bericht</h2><p class="soft">Zieh das Messer auf jeder Seite ein paar Mal über den Stein.</p><button class="main" data-back="grind">Zurück zum Schleifen</button>'; return; }
  const off = r.mean - r.target, lo = r.target - 8, steps = Array.from({ length: 33 }, (_, i) => lo + i / 2);
  const max = Math.max(0.01, ...steps.map((a) => r.bins[a] || 0));
  const side = (s) => `<tr><td>${SIDE[s]}</td><td>${pct(r[s].inBand)}</td><td>${r[s].time ? `${de(r[s].mean)}°` : '–'}</td><td>${r[s].strokes}</td></tr>`;
  const b = balance(r.A.time * r.A.inBand, r.B.time * r.B.inBand);
  box.innerHTML = `<h2>${Math.abs(off) < 0.3 ? `Im Mittel genau auf ${deg(r.target)}` : `Im Mittel ${de(Math.abs(off))}° zu ${off > 0 ? 'steil' : 'flach'}`}</h2>
  <p class="soft">${esc(r.knife)}, Ziel ${deg(r.target)}, ${day(r.at)}${r.blind ? ', Blindtest' : ''}${r.demo ? ', Demo' : ''}</p>
  <div class="facts"><span><b>${pct(r.inBand)}</b>im Ziel</span><span><b>± ${de(r.spread)}°</b>Streuung</span><span><b>${clock(r.time)}</b>Schleifzeit</span></div>
  <h3>${b.behind ? `${SIDE[b.behind]} hat ${clock(b.seconds)} weniger bekommen` : 'Beide Seiten sind ausgeglichen'}</h3>
  ${edgePicture(r.A.time * r.A.inBand, r.B.time * r.B.inBand)}<div class="legend"><span><b>${clock(r.A.time * r.A.inBand)}</b>links im Ziel</span><span><b>${clock(r.B.time * r.B.inBand)}</b>rechts im Ziel</span></div>
  <table><tr><th></th><th>Im Ziel</th><th>Mittel</th><th>Striche</th></tr>${side('A')}${side('B')}</table>
  <div class="item"><h3>So lange lag jeder Winkel an</h3><div class="hist" role="img" aria-label="Verteilung der Winkel um das Ziel">${steps.map((a) => `<i class="${Math.abs(a - r.target) <= r.tolerance ? 'in' : ''}" style="height:${(100 * (r.bins[a] || 0)) / max}%"></i>`).join('')}</div>
  <div class="axis"><span>${deg(lo)}</span><span>Ziel ${deg(r.target)}</span><span>${deg(lo + 16)}</span></div></div>
  <div class="row"><button class="main" data-back="grind">Weiter schleifen</button><button data-back="log">Zum Verlauf</button><button data-drop="${r.at}">Löschen</button></div>`;
}
$('report').onclick = (e) => {
  const { back, drop: at } = e.target.dataset;
  if (at && e.target.textContent === 'Löschen') { e.target.textContent = 'Wirklich löschen'; return; }
  if (at) { log = log.filter((r) => String(r.at) !== at); save('sw-log', log); show('log'); }
  if (back) show(back);
};

// ---- knives ----
function knifePage(note) {
  $('knifeList').innerHTML = knives.map((k) => `<div class="item" data-id="${esc(k.id)}"><div class="fields">
    <label>Name<input type="text" data-f="name" maxlength="40" value="${esc(k.name)}"></label>
    <label>Ziel °<input type="number" inputmode="decimal" data-f="target" min="8" max="35" step="0.5" value="${k.target}"></label>
    <label>Keil °<input type="number" inputmode="decimal" data-f="wedge" min="0" max="12" step="0.1" value="${k.wedge}"></label></div>
    <button data-do="wedge">Keil messen</button> <button class="plain" data-do="del"${knives.length < 2 ? ' disabled' : ''}>Entfernen</button>${k.used ? `<p class="soft used">Zuletzt geschliffen am ${day(k.used)}</p>` : ''}<p role="status">${note?.id === k.id ? esc(note.text) : ''}</p></div>`).join('');
}
$('knifeList').onchange = (e) => {
  const k = knives.find((x) => x.id === e.target.closest('[data-id]').dataset.id), f = e.target.dataset.f;
  if (f === 'name') k.name = e.target.value.trim() || k.name;
  else if (Number.isFinite(e.target.valueAsNumber)) k[f] = Math.min(Number(e.target.max), Math.max(Number(e.target.min), e.target.valueAsNumber));
  e.target.value = k[f]; keepKnives(); controls();
};
$('knifeList').onclick = (e) => {
  const what = e.target.dataset.do; if (!what) return;
  const k = knives.find((x) => x.id === e.target.closest('[data-id]').dataset.id), say = (text) => knifePage({ id: k.id, text });
  if (what === 'del') {
    if (e.target.textContent === 'Entfernen') { e.target.textContent = 'Wirklich entfernen'; return; }
    knives = knives.filter((x) => x !== k); keepKnives(); controls(); knifePage(); return;
  }
  if (!source || zero === null) return say('Verbinde zuerst den Sensor und nulle ihn auf dem Stein, unter „Schleifen“.');
  sim.wedge = k.wedge; say('Leg die Klinge mit dem Sensor flach auf den Stein und lass sie liegen …');
  readRoll('flat', (v) => {
    const w = Math.round(edgeAngle(v, zero).angle * 10) / 10; sim.setPose('rest');
    if (w <= 12) { k.wedge = w; keepKnives(); }
    controls(); if (tab === 'knifePage') say(w <= 12 ? `Gemessen: ${de(w)}°. Die Hälfte davon zieht die App ab.` : `${de(w)}° ist zu viel für einen Keil. Liegt die Klinge flach?`);
  });
};
$('addKnife').onclick = () => { knives.push({ id: `k${Date.now()}`, name: 'Neues Messer', target: 15, wedge: 3 }); keepKnives(); controls(); knifePage(); };

// ---- training ----
let quiz = null; // { goal, errors }
const ROUNDS = 5;
function trainPage() {
  const box = $('trainBody');
  if (!source || zero === null) { box.innerHTML = '<p class="soft">Die App nennt einen Winkel, du stellst ihn nach Gefühl ein. Danach siehst du, wie weit du daneben lagst. Verbinde dafür den Sensor und nulle ihn auf dem Stein.</p><button class="main" data-do="grind">Zum Nullen</button>'; return; }
  if (!quiz) { box.innerHTML = `<p class="soft">${ROUNDS} Winkel nach Gefühl. Setz das Messer auf den Stein, stell den genannten Winkel ein und halt still.</p><button class="main" data-do="start">Übung starten</button>`; return; }
  if (quiz.errors.length === ROUNDS && !quiz.shown) {
    const mean = quiz.errors.reduce((a, b) => a + Math.abs(b), 0) / ROUNDS, lean = quiz.errors.reduce((a, b) => a + b, 0) / ROUNDS;
    box.innerHTML = `<p class="goal">${de(mean)}°</p><h3>So weit lagst du im Schnitt daneben</h3><p class="soft">${Math.abs(lean) < 0.5 ? 'Mal zu steil, mal zu flach, ohne klare Neigung.' : `Du hältst eher zu ${lean > 0 ? 'steil' : 'flach'}, im Mittel um ${de(Math.abs(lean))}°.`}</p><button class="main" data-do="start">Noch einmal</button>`; return;
  }
  box.innerHTML = quiz.shown
    ? `<p class="goal">${de(quiz.shown)}°</p><h3>${judge(quiz.shown, quiz.goal, 1) === 'on' ? 'Getroffen' : `${de(Math.abs(quiz.shown - quiz.goal))}° zu ${quiz.shown > quiz.goal ? 'steil' : 'flach'}`}, gefragt waren ${quiz.goal}°</h3><button class="main" data-do="next">${quiz.errors.length === ROUNDS ? 'Ergebnis ansehen' : 'Nächster Winkel'}</button>`
    : `<p class="soft">Winkel ${quiz.errors.length + 1} von ${ROUNDS}</p><p class="goal">${quiz.goal}°</p>${source === 'demo' ? '<label class="field">Simuliertes Messer heben und senken<input id="simHand" type="range" min="5" max="30" step="0.1" value="5"></label>' : ''}${waiting ? seek : '<button class="main" data-do="hold">Ich halte den Winkel</button>'}`;
}
$('trainBody').oninput = (e) => { if (e.target.id === 'simHand') sim.manual = Number(e.target.value); };
$('trainBody').onclick = (e) => {
  const what = e.target.dataset.do; if (!what) return;
  if (what === 'grind') return show('grind');
  if (what === 'start') quiz = { errors: [] };
  if (what === 'start' || what === 'next') { quiz.shown = null; if (quiz.errors.length < ROUNDS) quiz.goal = 10 + Math.floor(Math.random() * 13); sim.manual = 5; }
  if (what === 'hold') {
    sim.wedge = knife().wedge; sim.setPose('hold');
    waiting = { reader: new StillReader(0.7, 1.5), done: (v) => { quiz.shown = edgeAngle(v, zero, knife().wedge).angle; quiz.errors.push(quiz.shown - quiz.goal); sim.setPose('rest'); trainPage(); } };
  }
  trainPage();
};

// ---- history ----
function logPage() {
  if (!log.length) { $('logBody').innerHTML = '<p class="soft">Nach dem ersten Schleifen steht hier jede Sitzung mit ihrem Bericht.</p>'; return; }
  const real = log.filter((r) => !r.demo), recent = (real.length ? real : log).slice(0, 24).reverse(); const shownLog = log.slice(0, 60);
  $('logBody').innerHTML = `<h3 class="label">Anteil im Ziel, letzte ${recent.length === 1 ? 'Sitzung' : `${recent.length} Sitzungen`}</h3>
  <div class="trend">${recent.map((r) => `<button data-at="${r.at}" style="--h:${Math.max(4, 100 * r.inBand)}%" aria-label="${esc(r.knife)}, ${day(r.at)}: ${pct(r.inBand)}"></button>`).join('')}</div>
  <div class="axis"><span>älter</span><span>zuletzt</span></div><div class="sessions">${shownLog.map((r) => `<button class="open" data-at="${r.at}"><span><b>${esc(r.knife)}${r.demo ? ' (Demo)' : ''}</b><small>${day(r.at)}, ${clock(r.time)}, Ziel ${deg(r.target)}, im Mittel ${de(r.mean)}°</small></span><strong>${pct(r.inBand)}</strong></button>`).join('')}</div>`;
}
$('logBody').onclick = (e) => { const b = e.target.closest('[data-at]'); if (b) { report(log.find((r) => String(r.at) === b.dataset.at)); show('report'); } };

// ---- pages ----
let tab = 'grind';
function show(to) {
  if (to !== tab) { waiting = null; if (tab === 'train') quiz = null; sim.setPose('rest'); }
  tab = to;
  for (const id of ['grind', 'knifePage', 'train', 'log', 'report']) $(id).hidden = id !== to;
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tab === (to === 'report' ? 'log' : to)));
  if (to === 'knifePage') knifePage(); if (to === 'train') trainPage(); if (to === 'log') logPage();
  controls(); scrollTo(0, 0);
}
document.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); };
setSound(set.kind, set.volume); show('grind'); requestAnimationFrame(tick);

// Installable and usable offline when it runs on its own address. Not inside a preview frame.
if (window === top && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
