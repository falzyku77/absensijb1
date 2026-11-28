'use strict';
// =====================================================================
// KONFIGURASI + LOKASI DATA
// - Membaca file .env (opsional) tanpa library tambahan.
// - SEMUA data (JSON, foto, bukti, suara, cadangan, rekap, log, sertifikat) ada di SATU folder: data/
// =====================================================================
const fs = require('fs'), path = require('path');

(function loadEnv() {
  try {
    const f = path.join(__dirname, '.env');
    if (!fs.existsSync(f)) return;
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const t = line.trim(); if (!t || t.startsWith('#')) continue;
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(t); if (!m) continue;
      let v = m[2].trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  } catch { }
})();

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const p = (...x) => path.join(DATA_DIR, ...x);
const driverRaw = String(process.env.DB_DRIVER || 'json').toLowerCase();
const DRIVER = ['postgres', 'postgresql', 'pg', 'supabase'].includes(driverRaw) ? 'postgres' : 'json';

/* File lama di folder aplikasi dipindahkan ke data/ (sekali, otomatis, tidak menimpa file yang sudah ada) */
function ensureLayout() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const d of ['backup', 'uploads', 'uploads/foto', 'uploads/bukti', 'suara', 'rekap']) fs.mkdirSync(p(d), { recursive: true });
  const moved = [];
  const mv = (from, to) => {
    try { if (fs.existsSync(from) && !fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); moved.push(path.basename(from)); } } catch (e) { console.log('Gagal memindahkan', from, e.message); }
  };
  for (const f of ['data.json', 'akun.json', 'jadwal.json', 'kartu.json', 'sekolah.json', 'aktivitas.log']) mv(path.join(__dirname, f), p(f));
  for (const f of fs.readdirSync(__dirname)) if (/^cert-.*\.json$/.test(f)) mv(path.join(__dirname, f), p(f));
  for (const dir of ['backup', 'uploads', 'suara', 'rekap']) {
    const old = path.join(__dirname, dir);
    if (old === p(dir) || !fs.existsSync(old)) continue;
    for (const f of fs.readdirSync(old)) mv(path.join(old, f), p(dir, f));
    try { fs.rmdirSync(old); } catch { }
  }
  if (moved.length) console.log('Data lama dipindahkan ke folder data/:', moved.join(', '));
  return moved;
}

module.exports = {
  DATA_DIR, p, DRIVER, ensureLayout,
  DATABASE_URL: process.env.DATABASE_URL || '',
  PGSSL: process.env.PGSSL || '',                   // "1"/"true"/"require" = pakai SSL (Supabase otomatis)
  PGSSL_STRICT: process.env.PGSSL_STRICT === '1',    // verifikasi sertifikat server (butuh CA)
  PG_POOL_MAX: +process.env.PG_POOL_MAX || 5
};
