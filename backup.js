// Cadangan lengkap ke data/backup/full-TANGGAL-JAM/ : semua data (JSON, dari file ATAU PostgreSQL) + foto/bukti/suara.
// Jalankan: node backup.js   (atau klik BACKUP.bat). Salin foldernya ke flashdisk / cloud secara berkala.
const fs = require('fs'), path = require('path'), cfg = require('./config'), repo = require('./db');
(async () => {
  await repo.init();
  const t = new Date(), z = n => String(n).padStart(2, '0');
  const dir = cfg.p('backup', `full-${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}-${z(t.getHours())}${z(t.getMinutes())}`);
  fs.mkdirSync(dir, { recursive: true });
  const s = repo.snapshot(), out = { 'data.json': s.main, 'akun.json': s.accounts, 'sekolah.json': s.sekolah, 'kartu.json': s.kartu, 'jadwal.json': s.jadwal, 'suara.json': s.suara };
  for (const [f, v] of Object.entries(out)) if (v != null) fs.writeFileSync(path.join(dir, f), JSON.stringify(v, null, 2));
  for (const d of ['uploads', 'suara']) if (fs.existsSync(cfg.p(d))) fs.cpSync(cfg.p(d), path.join(dir, d), { recursive: true });
  const all = fs.readdirSync(cfg.p('backup')).filter(x => /^full-/.test(x)).sort();
  all.slice(0, -10).forEach(x => fs.rmSync(cfg.p('backup', x), { recursive: true, force: true }));
  console.log(`Sumber data: ${repo.driver() === 'json' ? 'file JSON' : 'PostgreSQL'}\nCadangan tersimpan di: ${dir}\n(10 cadangan terakhir disimpan. Salin ke tempat lain agar aman.)`);
  await repo.close();
})().catch(e => { console.error('Gagal:', e.message); process.exit(1); });
