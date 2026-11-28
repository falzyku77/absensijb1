#!/usr/bin/env node
'use strict';
// Ekspor kebalikan: PostgreSQL / Supabase -> file JSON (cadangan / kembali ke mode JSON).
//   npm run db:export                 -> data/export-pg-TANGGAL/
//   npm run db:export -- --ke data    -> menimpa file di folder data/ (HATI-HATI)
process.env.DB_DRIVER = 'postgres';
const fs = require('fs'), path = require('path'), cfg = require('../config'), pg = require('./pg-driver');
(async () => {
  await pg.init(); const all = await pg.loadAll();
  const i = process.argv.indexOf('--ke'), t = new Date().toISOString().slice(0, 10);
  const dir = i > 0 ? path.resolve(process.argv[i + 1] || cfg.DATA_DIR) : cfg.p(`export-pg-${t}`);
  fs.mkdirSync(path.join(dir, 'suara'), { recursive: true });
  const out = { 'data.json': all.main, 'akun.json': all.accounts, 'sekolah.json': all.sekolah, 'kartu.json': all.kartu, 'jadwal.json': all.jadwal, 'suara/suara.json': all.suara };
  for (const [f, v] of Object.entries(out)) if (v != null) fs.writeFileSync(path.join(dir, f), JSON.stringify(v, null, 2));
  console.log('Ekspor selesai ke:', dir); await pg.close();
})().catch(e => { console.error('GAGAL:', e.message); process.exit(1); });
