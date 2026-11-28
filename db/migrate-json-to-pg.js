#!/usr/bin/env node
'use strict';
// =====================================================================
// MIGRASI: data JSON (folder data/) -> PostgreSQL / Supabase
//   npm run db:migrate            (hanya jika database masih kosong)
//   npm run db:migrate -- --timpa (HAPUS isi database lalu isi ulang dari JSON)
//   npm run db:migrate -- --gabung (gabungkan: baris dengan kunci sama diperbarui, sisanya dibiarkan)
// File JSON TIDAK diubah/dihapus, jadi bisa kembali ke mode JSON kapan saja.
// =====================================================================
process.env.DB_DRIVER = 'postgres';
const cfg = require('../config');
const json = require('./json-driver'), pg = require('./pg-driver');
const arg = f => process.argv.includes(f);

(async () => {
  cfg.ensureLayout();
  console.log('Membaca data JSON dari:', cfg.DATA_DIR);
  const all = await json.loadAll();
  const main = all.main || { students: [], absen: [] }, sek = all.sekolah || {};
  const expect = {
    siswa: (main.students || []).length, absen: (main.absen || []).length, akun: (all.accounts || []).length,
    izin: (sek.izin || []).length, pelanggaran: (sek.pelanggaran || []).length, laporan: (sek.laporan || []).length,
    surat_peringatan: (sek.sp || []).length, notifikasi: (sek.notif || []).length, reset_poin: (sek.resetLog || []).length
  };
  console.log('Isi JSON:', JSON.stringify(expect));
  await pg.init();
  const have = await pg.counts(), filled = ['siswa', 'absen', 'akun', 'izin', 'pelanggaran'].some(k => have[k] > 0);
  if (filled && !arg('--timpa') && !arg('--gabung')) {
    console.log('\nDatabase TIDAK kosong:', JSON.stringify(have), '\nGunakan --timpa (hapus lalu isi ulang) atau --gabung (gabungkan). Tidak ada yang diubah.');
    await pg.close(); process.exit(2);
  }
  if (arg('--timpa')) { console.log('Mengosongkan database...'); await pg.truncateAll(); }
  console.log('Memindahkan data...');
  pg.persist('main', main);
  pg.persist('accounts', all.accounts || []);
  if (all.sekolah) pg.persist('sekolah', all.sekolah);
  for (const k of ['jadwal', 'kartu', 'suara']) if (all[k]) pg.persist(k, all[k]);
  await pg.flush();
  const now = await pg.counts();
  let ok = true;
  console.log('\nTabel               JSON    Database');
  for (const [k, v] of Object.entries(expect)) { const same = arg('--gabung') ? now[k] >= v : now[k] === v; if (!same) ok = false; console.log(`${k.padEnd(18)} ${String(v).padStart(6)} ${String(now[k]).padStart(10)}  ${same ? 'OK' : 'BEDA!'}`); }
  await pg.close();
  if (!ok) { console.error('\nJumlah data tidak sama. Periksa pesan kesalahan di atas lalu jalankan lagi dengan --timpa.'); process.exit(1); }
  console.log('\nSELESAI. Untuk memakai database ini, isi di file .env:\n  DB_DRIVER=postgres\n  DATABASE_URL=...\nlalu jalankan ulang aplikasi. (File JSON lama tetap utuh sebagai cadangan.)');
})().catch(e => { console.error('\nGAGAL:', e.message); process.exit(1); });
