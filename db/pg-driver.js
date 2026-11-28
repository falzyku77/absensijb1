'use strict';
// =====================================================================
// DRIVER POSTGRESQL (juga untuk SUPABASE: cukup isi DATABASE_URL dari Supabase)
// - Data utama dimuat ke memori saat start (cepat, kode lama tetap sinkron).
// - Setiap perubahan disimpan ke PostgreSQL di latar belakang: hanya baris yang berubah
//   (upsert/delete) dalam SATU transaksi, digabung tiap ~0,5 detik.
// - Bila koneksi putus, perubahan ditahan di memori dan dicoba lagi otomatis (data tidak hilang
//   selama aplikasi masih hidup). Saat aplikasi dimatikan normal, semua perubahan di-flush dulu.
// =====================================================================
const fs = require('fs'), path = require('path');
const cfg = require('../config');

let Pool = null;
const log = (...a) => console.log('[DB]', ...a);
const str = v => (v == null ? '' : String(v));

/* ---------- definisi tabel ---------- */
const SPEC = {
  siswa: { pk: ['id'], cols: { id: 'text', nama: 'text', kelas: 'text', jurusan: 'text' }, order: true,
    map: o => ({ id: str(o.id), nama: str(o.nama), kelas: str(o.kelas), jurusan: str(o.jurusan) }) },
  absen: { pk: ['siswa_id', 'tanggal', 'sesi'], cols: { siswa_id: 'text', tanggal: 'text', sesi: 'text', status: 'text', jam: 'text', telat: 'boolean' }, order: true,
    map: o => ({ siswa_id: str(o.id), tanggal: str(o.date), sesi: str(o.session), status: o.status == null ? null : str(o.status), jam: o.time == null ? null : str(o.time), telat: !!o.telat }) },
  akun: { pk: ['username'], cols: { username: 'text', nama: 'text', peran: 'text' }, order: true,
    map: o => ({ username: str(o.username), nama: str(o.name), peran: str(o.role) || 'osis' }) },
  izin: { pk: ['id'], cols: { id: 'text', siswa_id: 'text', kelas: 'text', tanggal: 'text', tipe: 'text', status: 'text' }, order: true,
    map: o => ({ id: str(o.id), siswa_id: str(o.sid), kelas: str(o.kelas), tanggal: str(o.tanggal), tipe: str(o.tipe), status: str(o.status) }) },
  pelanggaran: { pk: ['id'], cols: { id: 'text', siswa_id: 'text', kelas: 'text', tanggal: 'text', jenis: 'text', poin: 'integer', arsip: 'text' }, order: true,
    map: o => ({ id: str(o.id), siswa_id: str(o.sid), kelas: str(o.kelas), tanggal: str(o.tanggal), jenis: str(o.jenis), poin: Math.round(Number(o.poin) || 0), arsip: o.arsip ? str(o.arsip) : null }) },
  laporan: { pk: ['id'], cols: { id: 'text', siswa_id: 'text', kelas: 'text', status: 'text', sumber: 'text' }, order: true,
    map: o => ({ id: str(o.id), siswa_id: o.sid ? str(o.sid) : null, kelas: str(o.kelas), status: str(o.status), sumber: str(o.sumber || 'SISWA') }) },
  surat_peringatan: { pk: ['id'], cols: { id: 'text', siswa_id: 'text', kelas: 'text', tingkat: 'integer', status: 'text' }, order: true,
    map: o => ({ id: str(o.id), siswa_id: str(o.sid), kelas: str(o.kelas), tingkat: Math.round(Number(o.level) || 0), status: str(o.status) }) },
  notifikasi: { pk: ['id'], cols: { id: 'text', penerima: 'text', dibaca: 'boolean' }, order: true,
    map: o => ({ id: str(o.id), penerima: str(o.to), dibaca: !!o.dibaca }) },
  reset_poin: { pk: ['id'], cols: { id: 'text' }, order: true, map: o => ({ id: str(o.id) }) }
};
const colList = s => [...Object.keys(s.cols), 'data'];
const keyOf = (s, row) => s.pk.map(c => row[c]).join('\u0001');

/* ---------- koneksi ---------- */
let pool = null;
const snap = {};            // tabel -> Map(key -> {s: json, pk: {...}})
const kvSnap = {};          // kunci -> json
let pending = {}, timer = null, retry = null, running = false;

function sslOption() {
  const url = cfg.DATABASE_URL, want = /^(1|true|require|yes)$/i.test(cfg.PGSSL) || /supabase\.(co|com)|pooler\.supabase/i.test(url) || /sslmode=require/i.test(url);
  if (/^(0|false|no|disable)$/i.test(cfg.PGSSL)) return false;
  return want ? { rejectUnauthorized: cfg.PGSSL_STRICT } : false;
}

/* ---------- SQL ---------- */
const upsertSql = (table, s) => {
  const cols = colList(s), setCols = cols.filter(c => !s.pk.includes(c));
  return `INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.join(',')} FROM jsonb_to_recordset($1::jsonb) AS x(${cols.map(c => `${c} ${c === 'data' ? 'jsonb' : s.cols[c]}`).join(',')}) ` +
    `ON CONFLICT (${s.pk.join(',')}) DO UPDATE SET ${setCols.map(c => `${c}=EXCLUDED.${c}`).join(',')}, diubah=now()`;
};
const deleteSql = (table, s) => `DELETE FROM ${table} WHERE (${s.pk.join(',')}) IN (SELECT ${s.pk.join(',')} FROM jsonb_to_recordset($1::jsonb) AS x(${s.pk.map(c => `${c} ${s.cols[c]}`).join(',')}))`;

async function syncTable(client, table, arr, out) {
  const s = SPEC[table], next = new Map();
  for (const o of arr || []) {
    if (!o || typeof o !== 'object') continue;
    const row = s.map(o);
    if (!s.pk.every(c => row[c] !== null && row[c] !== undefined && row[c] !== '')) continue;
    next.set(keyOf(s, row), { row, o, s: JSON.stringify(o) });
  }
  const old = snap[table] || new Map(), up = [], del = [];
  for (const [k, v] of next) { const p = old.get(k); if (!p || p.s !== v.s) up.push({ ...v.row, data: v.o }); }
  for (const [k, v] of old) if (!next.has(k)) del.push(v.pk);
  const CH = 2000;
  for (let i = 0; i < del.length; i += CH) await client.query(deleteSql(table, s), [JSON.stringify(del.slice(i, i + CH))]);
  for (let i = 0; i < up.length; i += CH) await client.query(upsertSql(table, s), [JSON.stringify(up.slice(i, i + CH))]);
  const m = new Map(); for (const [k, v] of next) m.set(k, { s: v.s, pk: Object.fromEntries(s.pk.map(c => [c, v.row[c]])) });
  out.push(() => { snap[table] = m; });
  return { up: up.length, del: del.length };
}

async function syncKv(client, key, val, out) {
  const s = val == null ? null : JSON.stringify(val);
  if (kvSnap[key] === s || (s == null && kvSnap[key] == null)) return;
  if (s == null) await client.query('DELETE FROM kv WHERE key=$1', [key]);
  else await client.query('INSERT INTO kv (key,value) VALUES ($1,$2::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, diubah=now()', [key, s]);
  out.push(() => { kvSnap[key] = s; });
}

const rest = (obj, skip) => { const o = {}; for (const k of Object.keys(obj || {})) if (!skip.includes(k)) o[k] = obj[k]; return o; };

async function syncDataset(client, name, v, out) {
  if (name === 'main') {
    const m = v || {};
    await syncTable(client, 'siswa', m.students, out); await syncTable(client, 'absen', m.absen, out);
    await syncKv(client, 'main_extra', rest(m, ['students', 'absen']), out);
  } else if (name === 'accounts') await syncTable(client, 'akun', v, out);
  else if (name === 'sekolah') {
    const d = v || {};
    await syncTable(client, 'izin', d.izin, out); await syncTable(client, 'pelanggaran', d.pelanggaran, out); await syncTable(client, 'laporan', d.laporan, out);
    await syncTable(client, 'surat_peringatan', d.sp, out); await syncTable(client, 'notifikasi', d.notif, out); await syncTable(client, 'reset_poin', d.resetLog, out);
    await syncKv(client, 'sekolah_set', d.set, out); await syncKv(client, 'sekolah_pw', d.pw, out);
    await syncKv(client, 'sekolah_extra', rest(d, ['izin', 'pelanggaran', 'laporan', 'sp', 'notif', 'resetLog', 'set', 'pw']), out);
  } else if (['jadwal', 'kartu', 'suara'].includes(name)) await syncKv(client, name, v, out);
}

/* ---------- antrean simpan ---------- */
const schedule = ms => { if (timer) return; timer = setTimeout(() => { timer = null; run(); }, ms); };
async function run() {
  if (running) return; if (retry) { clearTimeout(retry); retry = null; }
  const names = Object.keys(pending); if (!names.length) return;
  running = true; const batch = pending; pending = {};
  let client;
  try {
    client = await pool.connect(); const out = [];
    await client.query('BEGIN');
    for (const n of names) await syncDataset(client, n, batch[n], out);
    await client.query('COMMIT'); out.forEach(f => f());
  } catch (e) {
    if (client) await client.query('ROLLBACK').catch(() => { });
    for (const n of names) if (!(n in pending)) pending[n] = batch[n];
    console.error('[DB] Gagal menyimpan ke PostgreSQL (dicoba lagi 5 detik):', e.message);
    retry = setTimeout(() => { retry = null; run(); }, 5000);
  } finally { if (client) client.release(); running = false; if (Object.keys(pending).length && !retry) schedule(300); }
}

/* ---------- muat data ---------- */
async function loadTable(table) {
  const s = SPEC[table], { rows } = await pool.query(`SELECT data FROM ${table} ORDER BY no`);
  const arr = rows.map(r => r.data), m = new Map();
  for (const o of arr) { const row = s.map(o); m.set(keyOf(s, row), { s: JSON.stringify(o), pk: Object.fromEntries(s.pk.map(c => [c, row[c]])) }); }
  snap[table] = m; return arr;
}
async function loadKv(key) {
  const { rows } = await pool.query('SELECT value FROM kv WHERE key=$1', [key]);
  if (!rows.length) { kvSnap[key] = null; return null; }
  kvSnap[key] = JSON.stringify(rows[0].value); return rows[0].value;
}

const bg = (p, what) => { p.catch(e => console.error('[DB]', what, e.message)); };
const ts = ms => new Date(ms).toISOString();

/* ---------- log aktivitas (dikirim berkelompok) ---------- */
let logBuf = [], logTimer = null;
async function logFlush() {
  if (!logBuf.length || !pool) return; const rows = logBuf; logBuf = [];
  try { await pool.query('INSERT INTO aktivitas (waktu,jenis,pesan,oleh,ip) SELECT waktu,jenis,pesan,oleh,ip FROM jsonb_to_recordset($1::jsonb) AS x(waktu timestamptz,jenis text,pesan text,oleh text,ip text)', [JSON.stringify(rows)]); }
  catch (e) { logBuf = rows.concat(logBuf).slice(-5000); }
}

module.exports = {
  name: 'postgres',
  SPEC,
  async init() {
    try { ({ Pool } = require('pg')); } catch { throw new Error('Paket "pg" belum terpasang. Jalankan:  npm install'); }
    if (!cfg.DATABASE_URL) throw new Error('DATABASE_URL belum diisi. Isi di file .env (lihat .env.example / DATABASE.txt).');
    pool = new Pool({ connectionString: cfg.DATABASE_URL, ssl: sslOption(), max: cfg.PG_POOL_MAX, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 });
    pool.on('error', e => console.error('[DB] koneksi idle error:', e.message));
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await pool.query(sql);
    logTimer = setInterval(() => logFlush(), 3000); logTimer.unref();
    const { rows } = await pool.query('select current_database() db, version() v');
    log(`terhubung ke PostgreSQL (${rows[0].db}) ${String(rows[0].v).split(',')[0]}`);
  },
  async loadAll() {
    const main = { students: await loadTable('siswa'), absen: await loadTable('absen') };
    const extra = await loadKv('main_extra'); Object.assign(main, extra || {});
    const accounts = await loadTable('akun');
    const sek = { izin: await loadTable('izin'), pelanggaran: await loadTable('pelanggaran'), laporan: await loadTable('laporan'), sp: await loadTable('surat_peringatan'), notif: await loadTable('notifikasi'), resetLog: await loadTable('reset_poin') };
    const set = await loadKv('sekolah_set'), pw = await loadKv('sekolah_pw'), ex = await loadKv('sekolah_extra');
    Object.assign(sek, ex || {}); if (set) sek.set = set; sek.pw = pw || {};
    const empty = !sek.izin.length && !sek.pelanggaran.length && !sek.laporan.length && !sek.sp.length && !sek.notif.length && !sek.resetLog.length && !set && !Object.keys(sek.pw).length;
    const hasMain = main.students.length || main.absen.length || extra;
    const ses = await pool.query('SELECT data FROM sesi_login WHERE kedaluwarsa > now()');
    return {
      main: hasMain ? main : null, accounts, sekolah: empty ? null : sek,
      jadwal: await loadKv('jadwal'), kartu: await loadKv('kartu'), suara: await loadKv('suara'),
      sessions: ses.rows.map(r => r.data)
    };
  },
  persist(name, value) { pending[name] = value; schedule(500); },
  // sesi login
  sesiPut(r) {
    bg(pool.query(`INSERT INTO sesi_login (token_hash,sesi_id,username,peran,ip,user_agent,dibuat,terakhir,kedaluwarsa,data) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
      ON CONFLICT (token_hash) DO UPDATE SET terakhir=EXCLUDED.terakhir, kedaluwarsa=EXCLUDED.kedaluwarsa, data=EXCLUDED.data`,
      [r.hash, r.id, r.user.username, r.user.role, r.ip || null, r.ua || null, ts(r.created), ts(r.last), ts(r.exp), JSON.stringify(r)]), 'simpan sesi');
  },
  sesiDel(hashes) { if (hashes.length) bg(pool.query('DELETE FROM sesi_login WHERE token_hash = ANY($1::text[])', [hashes]), 'hapus sesi'); },
  sesiTouch(recs) {
    if (!recs.length) return;
    bg(pool.query(`UPDATE sesi_login s SET terakhir=to_timestamp(v.t/1000.0), data=jsonb_set(s.data,'{last}',to_jsonb(v.t)) FROM (SELECT unnest($1::text[]) h, unnest($2::double precision[]) t) v WHERE s.token_hash=v.h`,
      [recs.map(r => r.hash), recs.map(r => r.last)]), 'perbarui sesi');
  },
  logEvent(e) { logBuf.push({ waktu: new Date().toISOString(), jenis: e.type, pesan: e.msg, oleh: e.by || null, ip: e.ip || null }); if (logBuf.length > 5000) logBuf.shift(); },
  async flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    for (let i = 0; i < 20 && (Object.keys(pending).length || running); i++) { if (running) { await new Promise(r => setTimeout(r, 100)); continue; } if (retry) { clearTimeout(retry); retry = null; } await run(); if (retry) break; }
    await logFlush();
  },
  async close() { await this.flush(); if (logTimer) clearInterval(logTimer); if (pool) await pool.end(); pool = null; },
  async ping() { const { rows } = await pool.query('select 1 as ok'); return { ok: rows[0].ok === 1, driver: 'postgres' }; },
  async counts() {
    const out = {}; for (const t of ['siswa', 'absen', 'akun', 'izin', 'pelanggaran', 'laporan', 'surat_peringatan', 'notifikasi', 'reset_poin', 'sesi_login', 'aktivitas']) out[t] = +(await pool.query(`SELECT count(*) c FROM ${t}`)).rows[0].c;
    out.kv = +(await pool.query('SELECT count(*) c FROM kv')).rows[0].c; return out;
  },
  async truncateAll() { await pool.query('TRUNCATE siswa, absen, akun, izin, pelanggaran, laporan, surat_peringatan, notifikasi, reset_poin, kv, sesi_login RESTART IDENTITY'); for (const k of Object.keys(snap)) delete snap[k]; for (const k of Object.keys(kvSnap)) delete kvSnap[k]; },
  get pool() { return pool; }
};
