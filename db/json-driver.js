'use strict';
// Driver penyimpanan FILE JSON (bawaan). Semua file ada di folder data/.
const fs = require('fs'), path = require('path');
const cfg = require('../config');

const FILES = {
  main: cfg.p('data.json'),
  accounts: cfg.p('akun.json'),
  jadwal: cfg.p('jadwal.json'),
  kartu: cfg.p('kartu.json'),
  suara: cfg.p('suara', 'suara.json'),
  sekolah: cfg.p('sekolah.json'),
  sessions: cfg.p('sessions.json')
};
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error(`File ${path.basename(f)} rusak: ${e.message}`); } };
const writeAtomic = (f, v, pretty) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(v, null, pretty ? 2 : 0)); fs.renameSync(t, f); };

const sesi = new Map(); let sesiTimer = null;
const sesiSave = () => { clearTimeout(sesiTimer); sesiTimer = setTimeout(() => { try { writeAtomic(FILES.sessions, [...sesi.values()]); } catch (e) { console.error('Gagal menyimpan sesi:', e.message); } }, 1500); };

module.exports = {
  name: 'json',
  async init() { },
  async loadAll() {
    const all = {};
    for (const k of ['main', 'accounts', 'jadwal', 'kartu', 'suara', 'sekolah']) all[k] = readJson(FILES[k]);
    const s = readJson(FILES.sessions) || []; for (const r of s) sesi.set(r.hash, r);
    all.sessions = s;
    return all;
  },
  persist(name, value) {
    if (name === 'jadwal' || name === 'kartu' || name === 'suara') { if (value == null) { try { fs.rmSync(FILES[name], { force: true }); } catch { } return; } writeAtomic(FILES[name], value, true); return; }
    if (name === 'accounts') return writeAtomic(FILES.accounts, value, true);
    writeAtomic(FILES[name], value, false);
  },
  // sesi login
  sesiPut(rec) { sesi.set(rec.hash, rec); sesiSave(); },
  sesiDel(hashes) { for (const h of hashes) sesi.delete(h); sesiSave(); },
  sesiTouch(recs) { for (const r of recs) if (sesi.has(r.hash)) sesi.set(r.hash, r); sesiSave(); },
  logEvent() { },
  async flush() { if (sesiTimer) { clearTimeout(sesiTimer); try { writeAtomic(FILES.sessions, [...sesi.values()]); } catch { } sesiTimer = null; } },
  async close() { await this.flush(); },
  async ping() { return { ok: true, driver: 'json', folder: cfg.DATA_DIR }; },
  async counts() { const m = readJson(FILES.main) || {}; return { siswa: (m.students || []).length, absen: (m.absen || []).length }; }
};
