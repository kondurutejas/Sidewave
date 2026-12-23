import express from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';

export function createApp({ db, livekitUrl, key, secret, setupAssets = () => {} }) {
  if (!livekitUrl || !key || !secret) throw new Error('LiveKit environment variables are required.');
  const rooms = new RoomServiceClient(livekitUrl.replace(/^ws/, 'http'), key, secret);
  const q = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const fail = (res, status, error) => res.status(status).json({ error });
  const clean = s => String(s ?? '').trim().slice(0, 30);

  async function end(id) {
    const live = await q('SELECT member, room FROM live WHERE id=?', id);
    if (!live) return;
    await run('DELETE FROM live WHERE id=?', id);
    if (live.room === id) await rooms.deleteRoom(id).catch(() => {});
    else await rooms.removeParticipant(live.room, live.member).catch(() => {});
  }

  async function grant(id, me, broadcasting = false) {
    const t = new AccessToken(key, secret, { identity: me.id, name: me.name, ttl: '6h' });
    t.addGrant({ roomJoin: true, room: id, canSubscribe: !broadcasting, canPublish: broadcasting,
      ...(broadcasting ? { canPublishSources: [TrackSource.MICROPHONE] } : {}), canPublishData: false });
    return { id, url: livekitUrl, token: await t.toJwt() };
  }

  async function createMember(name, circle, role) {
    const token = randomBytes(32).toString('hex');
    await run('INSERT INTO members(id,token,name,circle,role) VALUES(?,?,?,?,?)',
      randomUUID(), token, name, circle, role);
    return token;
  }

  async function joinableCircle(code) {
    const circle = await q('SELECT * FROM circles WHERE code=?', code);
    if (!circle || !await q("SELECT id FROM members WHERE circle=? AND role='admin'", circle.id)) return null;
    return circle;
  }

  const app = express();
  app.use(express.json({ limit: '2kb' }));
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  setupAssets(app);

  app.post('/admin/session', async (req, res) => {
    const name = clean(req.body?.name) || 'Admin', circleName = clean(req.body?.circleName);
    if (!circleName) return fail(res, 400, 'Enter a circle name.');
    const id = randomUUID(), code = randomBytes(5).toString('hex').toUpperCase();
    await run('INSERT INTO circles VALUES(?,?,?)', id, circleName, code);
    res.json({ token: await createMember(name, id, 'admin') });
  });

  app.post('/session', async (req, res) => {
    const name = clean(req.body?.name), code = clean(req.body?.code).toUpperCase();
    if (!name || !code) return fail(res, 400, 'Enter your name and the admin invite code.');
    const circle = await joinableCircle(code);
    if (!circle) return fail(res, 404, 'No admin circle has that code.');
    res.json({ token: await createMember(name, circle.id, 'speaker') });
  });

  app.use(async (req, res, next) => {
    req.me = await q('SELECT * FROM members WHERE token=?', req.get('authorization') ?? '');
    req.me ? next() : fail(res, 401, 'Session expired. Join again.');
  });

  app.post('/circle/join', async (req, res) => {
    if (req.me.role !== 'speaker') return fail(res, 403, 'Only broadcasters can join another circle.');
    const circle = await joinableCircle(clean(req.body?.code).toUpperCase());
    if (!circle) return fail(res, 404, 'No admin circle has that code.');
    if (circle.id === req.me.circle) return res.json({});
    const live = await q('SELECT id FROM live WHERE member=?', req.me.id);
    if (live) await end(live.id);
    await run('UPDATE members SET circle=? WHERE id=?', circle.id, req.me.id);
    res.json({});
  });

  app.get('/circle', async (req, res) => {
    const { me } = req;
    const c = await q('SELECT name, code FROM circles WHERE id=?', me.circle);
    if (me.role !== 'admin') return res.json({ ...c, me: me.id, role: me.role, members: [] });
    const members = await db.prepare(`SELECT m.id, m.name, l.id live, l.seen, l.room FROM members m
      LEFT JOIN live l ON l.member=m.id WHERE m.circle=?`).all(me.circle);
    let people = [];
    if (members.some(m => m.live && m.room === me.circle)) {
      try { people = await rooms.listParticipants(me.circle); }
      catch (error) {
        if (error.code !== 'not_found') return fail(res, 503, 'Live audio service is unavailable.');
      }
    }
    const present = new Set(people.map(p => p.identity)), now = Date.now();
    const refresh = [], stale = [];
    let legacyCleanup = 0;
    for (const m of members.filter(m => m.live)) {
      if (m.room === me.circle && present.has(m.id)) {
        if (now - m.seen > 10000) refresh.push(m.live);
      } else {
        if (now - m.seen > 30000) {
          if (m.room === me.circle) stale.push(m.live);
          else if (legacyCleanup++ < 4) await end(m.live);
        }
        m.live = null;
      }
    }
    // Keep each D1 statement below its bound parameter limit.
    for (let i = 0; i < refresh.length; i += 90) {
      const ids = refresh.slice(i, i + 90);
      await run('UPDATE live SET seen=? WHERE id IN (' + ids.map(() => '?').join(',') + ')', now, ...ids);
    }
    for (let i = 0; i < stale.length; i += 90) {
      const ids = stale.slice(i, i + 90);
      await run('DELETE FROM live WHERE seen < ? AND id IN (' + ids.map(() => '?').join(',') + ')', now - 30000, ...ids);
    }
    res.json({ ...c, me: me.id, role: me.role, members: members.map(({ id, name, live }) => ({ id, name, live })) });
  });

  app.post('/live', async (req, res) => {
    if (req.me.role !== 'speaker') return fail(res, 403, 'The admin dashboard only listens.');
    const old = await q('SELECT id FROM live WHERE member=?', req.me.id);
    if (old) await end(old.id);
    const id = randomUUID();
    await run('INSERT INTO live(id,member,seen,room) VALUES(?,?,?,?)', id, req.me.id, Date.now(), req.me.circle);
    res.json({ ...(await grant(req.me.circle, req.me, true)), id });
  });

  app.post('/admin/listen', async (req, res) => {
    if (req.me.role !== 'admin') return fail(res, 403, 'Only the admin dashboard can listen.');
    res.json(await grant(req.me.circle, req.me));
  });

  app.delete('/live', async (req, res) => {
    const b = await q('SELECT id FROM live WHERE member=?', req.me.id);
    if (b) await end(b.id);
    res.json({});
  });
  return app;
}
