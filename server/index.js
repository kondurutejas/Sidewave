import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const { LIVEKIT_URL: livekitUrl, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret, PORT = 3000 } = process.env;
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
db.exec('CREATE INDEX IF NOT EXISTS members_circle ON members(circle)');

const require = createRequire(import.meta.url);
const app = createApp({
  db, livekitUrl, key, secret,
  setupAssets(app) {
    app.get('/assets/livekit.js', (_req, res) => res.sendFile(require.resolve('livekit-client')));
    app.use('/admin', express.static(fileURLToPath(new URL('./public/admin/', import.meta.url))));
  },
});
app.listen(PORT, '0.0.0.0', () => console.log('Sidewave API on ' + PORT));
