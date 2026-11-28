'use strict';
// API sesi login: daftar perangkat yang sedang masuk, keluar dari perangkat lain, dan kontrol admin.
const S = require('./sessions');

module.exports = function (app, { admin, act }) {
  const view = q => ({ kebijakan: S.policy, daftar: S.listUser(q.user.username, q.sess && q.sess.hash) });
  S.onRevoke = (r, why, q) => act('DITOLAK', `sesi ${r.user.username} dicabut: ${why}`, q);

  // --- milik sendiri (semua peran) ---
  app.get('/api/sesi', (q, r) => r.json(view(q)));
  app.post('/api/sesi/keluar-lainnya', (q, r) => { const n = S.destroyUser(q.user.username, q.sess && q.sess.hash); act('KELUAR', `keluar dari ${n} perangkat lain`, q); r.json({ ok: true, dikeluarkan: n }); });
  app.delete('/api/sesi/:id', (q, r) => {
    const x = S.revokeById(String(q.params.id), q.user.username); if (!x) return r.status(404).json({ msg: 'Sesi tidak ditemukan.' });
    const cur = q.sess && q.sess.hash === x.hash; if (cur) S.clearCookie(r, q);
    act('KELUAR', `mengeluarkan sesi ${x.id.slice(0, 6)}`, q); r.json({ ok: true, saatIni: cur });
  });

  // --- admin: semua sesi aktif ---
  app.get('/api/admin/sesi', admin, (q, r) => r.json({ kebijakan: S.policy, daftar: S.listAll(q.sess && q.sess.hash) }));
  app.delete('/api/admin/sesi/:id', admin, (q, r) => {
    const x = S.revokeById(String(q.params.id)); if (!x) return r.status(404).json({ msg: 'Sesi tidak ditemukan.' });
    act('KELUAR', `admin mengeluarkan sesi ${x.user.username}`, q); r.json({ ok: true });
  });
  app.post('/api/admin/sesi/keluarkan/:username', admin, (q, r) => {
    const raw = String(q.params.username), u = raw === q.user.username || raw.toLowerCase() === q.user.username ? q.user.username : raw, n = S.destroyUser(u, u === q.user.username ? (q.sess && q.sess.hash) : undefined) || S.destroyUser(raw.toLowerCase());
    act('KELUAR', `admin mengeluarkan semua sesi ${u} (${n})`, q); r.json({ ok: true, dikeluarkan: n });
  });
};
