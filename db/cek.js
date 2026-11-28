#!/usr/bin/env node
'use strict';
// Cek koneksi & isi database sesuai .env:  npm run db:cek
const repo = require('./index');
(async () => {
  const d = await repo.init();
  console.log('Driver :', d); console.log('Ping   :', JSON.stringify(await repo.ping())); console.log('Jumlah :', JSON.stringify(await repo.counts()));
  await repo.close();
})().catch(e => { console.error('GAGAL:', e.message); process.exit(1); });
