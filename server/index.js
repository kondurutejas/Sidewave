import express from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';

const { LIVEKIT_URL: URL_, LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET, PORT = 3000 } = process.env;
if (!URL_ || !KEY || !SECRET) throw new Error('LiveKit environment variables are required.');
const rooms = new RoomServiceClient(URL_.replace(/^ws/, 'http'), KEY, SECRET);
const db = new DatabaseSync(process.env.SIDEWAVE_DB_PATH || 'sidewave.db');
db.exec(`
CREATE TABLE IF NOT EXISTS circles(id TEXT PRIMARY KEY, name TEXT, code TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, token TEXT UNIQUE, name TEXT, circle TEXT);
CREATE TABLE IF NOT EXISTS live(id TEXT PRIMARY KEY, member TEXT UNIQUE, seen INTEGER);`);
if (!db.prepare('PRAGMA table_info(members)').all().some(c => c.name === 'role')) {
  db.exec("ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'speaker'");
}
if (!db.prepare('PRAGMA table_info(live)').all().some(c => c.name === 'room')) {
  db.exec('ALTER TABLE live ADD COLUMN room TEXT');
  db.exec('UPDATE live SET room=id WHERE room IS NULL');
}
const q = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const fail = (res, status, error) => res.status(status).json({ error });
const clean = s => String(s ?? '').trim().slice(0, 30);

async function end(id) {
  const live = q('SELECT member, room FROM live WHERE id=?', id);
  if (!live) return;
  run('DELETE FROM live WHERE id=?', id);
  if (live.room === id) await rooms.deleteRoom(id).catch(() => {});
  else await rooms.removeParticipant(live.room, live.member).catch(() => {});
}
async function grant(id, me, broadcasting = false) {
  const t = new AccessToken(KEY, SECRET, { identity: me.id, name: me.name, ttl: '6h' });
  t.addGrant({ roomJoin: true, room: id, canSubscribe: !broadcasting, canPublish: broadcasting,
    ...(broadcasting ? { canPublishSources: [TrackSource.MICROPHONE] } : {}), canPublishData: false });
  return { id, url: URL_, token: await t.toJwt() };
}

const app = express();
app.use(express.json({ limit: '2kb' }));
app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
const require = createRequire(import.meta.url);
app.get('/assets/livekit.js', (_req, res) => res.sendFile(require.resolve('livekit-client')));
app.use('/admin', express.static(fileURLToPath(new URL('./public/admin/', import.meta.url))));

function createMember(name, circle, role) {
  const token = randomBytes(32).toString('hex');
  run('INSERT INTO members(id,token,name,circle,role) VALUES(?,?,?,?,?)',
    randomUUID(), token, name, circle, role);
  return token;
}
function joinableCircle(code) {
  const circle = q('SELECT * FROM circles WHERE code=?', code);
  if (!circle || !q("SELECT id FROM members WHERE circle=? AND role='admin'", circle.id)) return null;
  return circle;
}

// The dashboard creates a circle and becomes its sole listener.
app.post('/admin/session', (req, res) => {
  const name = clean(req.body?.name) || 'Admin', circleName = clean(req.body?.circleName);
  if (!circleName) return fail(res, 400, 'Enter a circle name.');
  const id = randomUUID(), code = randomBytes(5).toString('hex').toUpperCase();
  run('INSERT INTO circles VALUES(?,?,?)', id, circleName, code);
  res.json({ token: createMember(name, id, 'admin') });
});

app.post('/session', (req, res) => {
  const name = clean(req.body?.name), code = clean(req.body?.code).toUpperCase();
  if (!name || !code) return fail(res, 400, 'Enter your name and the admin invite code.');
  const circle = joinableCircle(code);
  if (!circle) return fail(res, 404, 'No admin circle has that code.');
  res.json({ token: createMember(name, circle.id, 'speaker') });
});

app.use((req, res, next) => {
  req.me = q('SELECT * FROM members WHERE token=?', req.get('authorization') ?? '');
  req.me ? next() : fail(res, 401, 'Session expired. Join again.');
});

// Move an existing broadcaster to the circle created in the dashboard.
app.post('/circle/join', async (req, res) => {
  if (req.me.role !== 'speaker') return fail(res, 403, 'Only broadcasters can join another circle.');
  const circle = joinableCircle(clean(req.body?.code).toUpperCase());
  if (!circle) return fail(res, 404, 'No admin circle has that code.');
  if (circle.id === req.me.circle) return res.json({});
  const live = q('SELECT id FROM live WHERE member=?', req.me.id);
  if (live) await end(live.id);
  run('UPDATE members SET circle=? WHERE id=?', circle.id, req.me.id);
  res.json({});
});

app.get('/circle', async (req, res) => {
  const { me } = req;
  const c = q('SELECT name, code FROM circles WHERE id=?', me.circle);
  if (me.role !== 'admin') return res.json({ ...c, me: me.id, role: me.role, members: [] });
  const members = db.prepare(`SELECT m.id, m.name, l.id live, l.seen, l.room FROM members m
    LEFT JOIN live l ON l.member=m.id WHERE m.circle=?`).all(me.circle);
  let people = [];
  if (members.some(m => m.live && m.room === me.circle)) {
    try { people = await rooms.listParticipants(me.circle); }
    catch (error) {
      if (error.code !== 'not_found') return fail(res, 503, 'Live audio service is unavailable.');
    }
  }
  const present = new Set(people.map(p => p.identity)), now = Date.now();
  await Promise.all(members.filter(m => m.live).map(async m => {
    if (m.room === me.circle && present.has(m.id)) {
      if (now - m.seen > 10000) run('UPDATE live SET seen=? WHERE id=?', now, m.live);
    } else {
      if (now - m.seen > 30000) await end(m.live);
      m.live = null;
    }
  }));
  res.json({ ...c, me: me.id, role: me.role, members: members.map(({ id, name, live }) => ({ id, name, live })) });
});

app.post('/live', async (req, res) => {
  if (req.me.role !== 'speaker') return fail(res, 403, 'The admin dashboard only listens.');
  const old = q('SELECT id FROM live WHERE member=?', req.me.id);
  if (old) await end(old.id);
  const id = randomUUID();
  run('INSERT INTO live(id,member,seen,room) VALUES(?,?,?,?)', id, req.me.id, Date.now(), req.me.circle);
  res.json({ ...(await grant(req.me.circle, req.me, true)), id });
});

app.post('/admin/listen', async (req, res) => {
  if (req.me.role !== 'admin') return fail(res, 403, 'Only the admin dashboard can listen.');
  res.json(await grant(req.me.circle, req.me));
});

app.delete('/live', async (req, res) => {
  const b = q('SELECT id FROM live WHERE member=?', req.me.id);
  if (b) await end(b.id);
  res.json({});
});

app.listen(PORT, '0.0.0.0', () => console.log('Sidewave API on ' + PORT));
