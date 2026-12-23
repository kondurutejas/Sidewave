const $ = id => document.getElementById(id);
const storageKey = 'sidewave.admin.session';
let token = localStorage.getItem(storageKey);
let circle, listening = false, refreshing = false, context, room, generation = 0;
const entries = new Map(), cards = new Map(), muted = new Set();
const { Room, RoomEvent, Track } = LivekitClient;

async function api(path, method = 'GET', body) {
  const response = await fetch(path, {
    method, headers: { 'Content-Type': 'application/json', Authorization: token || '' },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed.');
    error.status = response.status;
    throw error;
  }
  return data;
}
function message(text = '') { $('error').textContent = text; }
function showDashboard(ready) {
  $('setup').hidden = ready;
  $('dashboard').hidden = !ready;
}
function clearEntry(id) {
  const entry = entries.get(id);
  if (!entry) return;
  entries.delete(id);
  entry.source?.disconnect();
  if (entry.audio) {
    entry.track.detach(entry.audio);
    entry.audio.remove();
  }
}
function stopListening() {
  listening = false;
  generation++;
  const current = room;
  room = null;
  for (const id of [...entries.keys()]) clearEntry(id);
  if (current) void current.disconnect();
  $('listen').textContent = 'Start listening';
  $('status').textContent = 'Listening is off.';
}
function ensureContext() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!context && AudioContext) context = new AudioContext();
    if (context?.state === 'suspended') void context.resume().catch(() => {});
  } catch { /* Audio can still play without the level meter. */ }
}
function createCard(id) {
  const card = document.createElement('article'); card.className = 'card';
  const name = document.createElement('h3');
  const badge = document.createElement('div'); badge.className = 'badge';
  const meter = document.createElement('div'); meter.className = 'meter';
  const fill = document.createElement('span'); meter.append(fill);
  const state = document.createElement('p'); state.className = 'hint';
  const button = document.createElement('button'); button.className = 'secondary';
  button.addEventListener('click', () => {
    if (muted.has(id)) muted.delete(id); else muted.add(id);
    const entry = entries.get(id);
    if (entry?.audio) entry.audio.muted = muted.has(id);
    render();
  });
  card.append(name, badge, meter, state, button);
  $('members').append(card);
  return { card, name, badge, fill, state, button };
}
function render() {
  if (!circle) return;
  $('title').textContent = circle.name;
  $('code').value = circle.code;
  const speakers = circle.members.filter(m => m.id !== circle.me);
  const ids = new Set(speakers.map(m => m.id));
  for (const [id, view] of cards) {
    if (!ids.has(id)) { view.card.remove(); cards.delete(id); muted.delete(id); }
  }
  $('empty').hidden = speakers.length > 0;
  for (const member of speakers) {
    let view = cards.get(member.id);
    if (!view) { view = createCard(member.id); cards.set(member.id, view); }
    const entry = entries.get(member.id);
    const live = Boolean(member.live || entry);
    view.name.textContent = member.name;
    view.badge.textContent = live ? 'Live' : 'Offline';
    view.button.hidden = !entry || !listening;
    view.button.textContent = muted.has(member.id) ? 'Unmute' : 'Mute';
    view.state.textContent = !live ? 'Not broadcasting' : !listening ? 'Ready to listen'
      : entry?.blocked ? 'Click Enable sound' : entry ? 'Audio connected' : 'Connecting…';
    if (!entry) view.fill.style.width = '0%';
  }
}
function attachTrack(r, track, participant) {
  if (room !== r || !listening || track.kind !== Track.Kind.Audio) return;
  const id = participant.identity;
  clearEntry(id);
  const audio = track.attach();
  audio.autoplay = true;
  audio.playsInline = true;
  audio.muted = muted.has(id);
  $('audio-root').append(audio);
  const entry = { track, audio, blocked: false };
  entries.set(id, entry);
  void audio.play().then(() => { entry.blocked = false; render(); })
    .catch(() => { entry.blocked = true; render(); });
  if (context) {
    try {
      entry.source = context.createMediaStreamSource(new MediaStream([track.mediaStreamTrack]));
      entry.analyser = context.createAnalyser();
      entry.analyser.fftSize = 1024;
      entry.source.connect(entry.analyser);
      entry.samples = new Uint8Array(entry.analyser.fftSize);
    } catch { /* Playback can still work without a level meter. */ }
  }
  render();
}
async function startListening() {
  listening = true;
  const current = ++generation;
  ensureContext();
  $('listen').textContent = 'Stop listening';
  $('status').textContent = 'Connecting to the circle…';
  render();
  try {
    const grant = await api('/admin/listen', 'POST');
    if (!listening || generation !== current) return;
    const r = new Room();
    room = r;
    r.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => attachTrack(r, track, participant));
    r.on(RoomEvent.TrackUnsubscribed, (track, _publication, participant) => {
      if (room === r && entries.get(participant.identity)?.track === track) clearEntry(participant.identity);
      render();
    });
    r.on(RoomEvent.ParticipantDisconnected, participant => {
      if (room === r) clearEntry(participant.identity);
      render();
    });
    r.on(RoomEvent.Disconnected, () => {
      if (room !== r) return;
      stopListening(); render(); message('Audio disconnected. Click Start listening to reconnect.');
    });
    await r.connect(grant.url, grant.token, { autoSubscribe: true });
    if (room !== r || !listening) { await r.disconnect(); return; }
    $('status').textContent = 'Listening to live broadcasters. Click Enable sound if your browser blocks playback.';
  } catch (error) {
    if (generation === current) {
      stopListening(); render(); message('Could not connect to audio: ' + error.message);
    }
  }
}
async function refresh() {
  if (!token || refreshing) return;
  refreshing = true;
  const currentToken = token;
  try {
    const data = await api('/circle');
    if (token !== currentToken) return;
    if (data.role !== 'admin') throw Object.assign(new Error('This session is not an admin.'), { status: 403 });
    circle = data;
    showDashboard(true);
    render();
  } catch (error) {
    if (token !== currentToken) return;
    if (error.status === 401 || error.status === 403) {
      stopListening(); token = null; localStorage.removeItem(storageKey); showDashboard(false);
    }
    message(error.message);
  } finally { refreshing = false; }
}
$('create').addEventListener('submit', async event => {
  event.preventDefault(); message();
  try {
    const data = await api('/admin/session', 'POST', { name: 'Admin', circleName: $('circle-name').value });
    token = data.token;
    localStorage.setItem(storageKey, token);
    await refresh();
  } catch (error) { message(error.message); }
});
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('code').value); }
  catch { $('code').focus(); $('code').select(); }
});
$('listen').addEventListener('click', () => {
  message();
  if (listening) { stopListening(); render(); }
  else void startListening();
});
$('sound').addEventListener('click', () => {
  ensureContext();
  const actions = [];
  if (room) actions.push(room.startAudio());
  for (const entry of entries.values()) {
    actions.push(entry.audio.play().then(() => { entry.blocked = false; }));
  }
  Promise.allSettled(actions).then(results => {
    const failed = results.some(r => r.status === 'rejected');
    $('status').textContent = failed ? 'Browser blocked playback. Check sound permissions and click Enable sound again.'
      : listening ? 'Sound enabled. Waiting for live audio.' : 'Sound enabled. Start listening to receive audio.';
    render();
  });
});
$('signout').addEventListener('click', () => {
  stopListening(); token = null; circle = null;
  cards.clear(); $('members').replaceChildren();
  localStorage.removeItem(storageKey); message(); showDashboard(false);
});
setInterval(() => {
  for (const [id, entry] of entries) {
    const view = cards.get(id);
    if (!view || !entry.analyser || !entry.samples) continue;
    entry.analyser.getByteTimeDomainData(entry.samples);
    let sum = 0;
    for (const sample of entry.samples) sum += ((sample - 128) / 128) ** 2;
    const rms = Math.sqrt(sum / entry.samples.length);
    view.fill.style.width = Math.min(100, rms * 650) + '%';
    view.state.textContent = entry.blocked ? 'Click Enable sound' : context?.state !== 'running'
      ? 'Click Enable sound for level meter' : rms >= 0.005 ? 'Sound detected' : 'Low audio level';
  }
}, 500);
showDashboard(Boolean(token));
if (token) void refresh();
setInterval(() => void refresh(), 10000);
