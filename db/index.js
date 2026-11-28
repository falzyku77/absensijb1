'use strict';
// =====================================================================
// LAPISAN DATA (repo): satu pintu untuk semua data aplikasi.
//   DB_DRIVER=json      -> file JSON di folder data/ (bawaan)
//   DB_DRIVER=postgres  -> PostgreSQL / Supabase (DATABASE_URL)
// Kode aplikasi membaca data secara sinkron dari memori (cepat); setiap perubahan
// langsung diteruskan ke driver untuk disimpan (file JSON atau PostgreSQL).
// =====================================================================
const cfg = require('../config');
const driver = cfg.DRIVER === 'postgres' ? require('./pg-driver') : require('./json-driver');

const clone = v => (v == null ? v : structuredClone(v));
const norm = d => { d = d && typeof d === 'object' ? d : {}; d.students = Array.isArray(d.students) ? d.students : []; d.absen = Array.isArray(d.absen) ? d.absen : []; return d; };
const state = { main: norm({}), accounts: [], jadwal: null, kartu: null, suara: null, sekolah: null, sessions: [] };
let ready = false;

async function init() {
  cfg.ensureLayout();
  await driver.init();
  const all = await driver.loadAll();
  state.main = norm(all.main); state.accounts = Array.isArray(all.accounts) ? all.accounts : [];
  state.jadwal = all.jadwal || null; state.kartu = all.kartu || null; state.suara = all.suara || null; state.sekolah = all.sekolah || null;
  state.sessions = Array.isArray(all.sessions) ? all.sessions : [];
  ready = true;
  return driver.name;
}
const commit = name => driver.persist(name, state[name]);
const single = name => ({ get: () => state[name], set: v => { state[name] = v; commit(name); }, clear: () => { state[name] = null; commit(name); } });

module.exports = {
  init, clone, norm,
  isReady: () => ready,
  driver: () => driver.name,
  main: { get: () => state.main, set: d => { state.main = norm(d); commit('main'); } },
  accounts: { get: () => state.accounts, set: a => { state.accounts = a; commit('accounts'); } },
  jadwal: single('jadwal'), kartu: single('kartu'), suara: single('suara'), sekolah: single('sekolah'),
  sessions: { all: () => state.sessions, put: r => driver.sesiPut(r), del: h => driver.sesiDel(h), touch: r => driver.sesiTouch(r) },
  logEvent: e => driver.logEvent(e),
  flush: () => driver.flush(), close: () => driver.close(), ping: () => driver.ping(), counts: () => driver.counts(),
  snapshot: () => clone({ main: state.main, accounts: state.accounts, jadwal: state.jadwal, kartu: state.kartu, suara: state.suara, sekolah: state.sekolah }),
  raw: driver
};
