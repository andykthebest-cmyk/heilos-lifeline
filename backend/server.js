const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const Database = require('better-sqlite3');
const fs = require('fs');

const db = new Database(process.env.DB_PATH || 'lifeline.db');
db.exec(fs.readFileSync(__dirname + '/schema.sql', 'utf8'));

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json({ limit: '50kb' }));
app.use(rateLimit({ windowMs: 60_000, max: 60 }));

const UUID = /^[0-9a-f-]{36}$/i;
function auth(req, res, next) {
  const id = req.get('x-device-id');
  if (!id || !UUID.test(id)) return res.status(400).json({ error: 'bad device id' });
  db.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)').run(id);
  req.uid = id;
  next();
}
const clip = (v, n = 200) => String(v ?? '').slice(0, n);

app.get('/api/health', (_, res) => res.json({ ok: true }));

// Guides (public)
app.get('/api/guides', (_, res) => {
  const rows = db.prepare('SELECT * FROM guides').all().map(g => ({
    ...g, do_steps: JSON.parse(g.do_steps), dont_steps: JSON.parse(g.dont_steps)
  }));
  res.json(rows);
});

// Medical ID
app.get('/api/medical', auth, (req, res) =>
  res.json(db.prepare('SELECT * FROM medical_id WHERE user_id=?').get(req.uid) || {}));

app.put('/api/medical', auth, (req, res) => {
  const b = req.body;
  db.prepare(`INSERT INTO medical_id (user_id,name,blood_group,allergies,conditions,medicines)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET name=excluded.name, blood_group=excluded.blood_group,
    allergies=excluded.allergies, conditions=excluded.conditions,
    medicines=excluded.medicines, updated_at=CURRENT_TIMESTAMP`)
    .run(req.uid, clip(b.name), clip(b.blood_group, 5), clip(b.allergies),
         clip(b.conditions), clip(b.medicines));
  res.json({ ok: true });
});

// Contacts (max 3, replaced as a set)
app.get('/api/contacts', auth, (req, res) =>
  res.json(db.prepare('SELECT name,phone,relation FROM contacts WHERE user_id=?').all(req.uid)));

app.put('/api/contacts', auth, (req, res) => {
  const list = (Array.isArray(req.body) ? req.body : []).slice(0, 3);
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM contacts WHERE user_id=?').run(req.uid);
    const ins = db.prepare('INSERT INTO contacts (user_id,name,phone,relation) VALUES (?,?,?,?)');
    for (const c of list) ins.run(req.uid, clip(c.name, 60), clip(c.phone, 20), clip(c.relation, 30));
  });
  tx();
  res.json({ ok: true });
});

// SOS history
app.post('/api/sos', auth, (req, res) => {
  const { lat, lng, message } = req.body;
  db.prepare('INSERT INTO sos_events (user_id,lat,lng,message) VALUES (?,?,?,?)')
    .run(req.uid, Number(lat) || null, Number(lng) || null, clip(message, 500));
  res.json({ ok: true });
});
app.get('/api/sos', auth, (req, res) =>
  res.json(db.prepare('SELECT lat,lng,message,created_at FROM sos_events WHERE user_id=? ORDER BY id DESC LIMIT 20').all(req.uid)));

// First-aid kit
app.get('/api/kit', auth, (req, res) =>
  res.json(db.prepare('SELECT item,checked FROM kit_items WHERE user_id=?').all(req.uid)));
app.put('/api/kit', auth, (req, res) => {
  const items = Array.isArray(req.body) ? req.body.slice(0, 50) : [];
  const up = db.prepare(`INSERT INTO kit_items (user_id,item,checked) VALUES (?,?,?)
    ON CONFLICT(user_id,item) DO UPDATE SET checked=excluded.checked`);
  db.transaction(() => items.forEach(i => up.run(req.uid, clip(i.item, 60), i.checked ? 1 : 0)))();
  res.json({ ok: true });
});

// Delete all my data
app.delete('/api/me', auth, (req, res) => {
  db.prepare('DELETE FROM users WHERE id=?').run(req.uid);
  res.json({ ok: true });
});

app.listen(process.env.PORT || 3000, () => console.log('LifeLine API running'));n