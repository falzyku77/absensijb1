'use strict';
// =====================================================================
// SESI LOGIN YANG AMAN
// - Token acak 256-bit; yang disimpan HANYA hash SHA-256 (bocor DB != bocor token).
// - Token baru di setiap login (anti session-fixation); logout mencabut sesi di server.
// - Habis waktu: mutlak (SESSION_ABS_HOURS, bawaan 12 jam) + tidak aktif (SESSION_IDLE_MIN, bawaan 120 menit).
// - Terikat perangkat: bila jenis browser/OS berubah, sesi dicabut (cookie curian tidak berguna).
//   Opsional terikat IP: SESSION_BIND_IP=1.
// - Maksimal SESSION_MAX_PER_USER sesi aktif per akun (bawaan 5); yang terlama dikeluarkan.
// - Sesi tersimpan di database/file, jadi tetap berlaku setelah server restart.
// - Cookie: HttpOnly, SameSite=Lax; lewat HTTPS otomatis Secure dan berawalan __Host-.
// =====================================================================
const crypto = require('crypto');
const repo = require('../db');

const ABS = (+process.env.SESSION_ABS_HOURS || 12) * 3600e3;
const IDLE = (+process.env.SESSION_IDLE_MIN || 120) * 60e3;
const MAXN = +process.env.SESSION_MAX_PER_USER || 5;
const BIND_IP = process.env.SESSION_BIND_IP === '1';
const N_PLAIN = 'sid', N_SECURE = '__Host-sid';

const map = new Map(), dirty = new Set();
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const cIp = q => String(q.ip || '').replace('::ffff:', '');
const uaKey = q => sha(String(q.headers['user-agent'] || '').replace(/[\d._]+/g, '').slice(0, 300));
const expired = (r, now = Date.now()) => now >= r.exp || now - r.last > IDLE;

function cookies(q) { const o = {}; for (const p of String(q.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim(); } return o; }
const tokenFrom = q => { const c = cookies(q); return c[N_SECURE] || c[N_PLAIN] || ''; };

function perangkat(ua) {
  ua = String(ua || '');
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Peramban';
  const o = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'perangkat lain';
  return `${b} di ${o}`;
}

function destroyHash(h) { if (map.delete(h)) { dirty.delete(h); repo.sessions.del([h]); return true; } return false; }

const S = {
  policy: { absJam: ABS / 3600e3, idleMenit: IDLE / 60e3, maks: MAXN, ikatIp: BIND_IP },
  init() { for (const r of repo.sessions.all()) if (r && r.hash && !expired(r)) map.set(r.hash, r); S.cleanup(); },
  count: () => map.size,
  save: r => repo.sessions.put(r),

  /* sesi valid? (tanpa memperpanjang) */
  has(q) { const r = map.get(sha(tokenFrom(q) || '-')); return !!(r && !expired(r)); },

  /* baca sesi dari request; memperbarui waktu aktif terakhir. Mengembalikan objek user atau undefined */
  fromReq(q) {
    const t = tokenFrom(q); if (!t) return undefined;
    const h = sha(t), r = map.get(h); if (!r) return undefined;
    const now = Date.now();
    if (expired(r, now)) { destroyHash(h); return undefined; }
    if (r.uaHash !== uaKey(q) || (BIND_IP && r.ip !== cIp(q))) { destroyHash(h); S.onRevoke && S.onRevoke(r, 'perangkat/IP berubah', q); return undefined; }
    if (now - r.last > 60e3) { r.last = now; dirty.add(h); }
    q.sess = r; return r.user;
  },

  /* login berhasil -> buat sesi baru (token lama pada request ini dicabut) */
  create(user, q) {
    const old = tokenFrom(q); if (old) destroyHash(sha(old));
    const token = crypto.randomBytes(32).toString('base64url'), hash = sha(token), now = Date.now();
    const mine = [...map.values()].filter(r => r.user.username === user.username).sort((a, b) => a.created - b.created);
    while (mine.length >= MAXN) destroyHash(mine.shift().hash);
    const rec = { hash, id: hash.slice(0, 16), user: { ...user }, ip: cIp(q), ua: String(q.headers['user-agent'] || '').slice(0, 300), uaHash: uaKey(q), created: now, last: now, exp: now + ABS };
    map.set(hash, rec); repo.sessions.put(rec);
    return { token, rec };
  },

  setCookie(r, token, q) {
    const sec = !!q.secure, name = sec ? N_SECURE : N_PLAIN, other = sec ? N_PLAIN : N_SECURE;
    r.setHeader('Set-Cookie', [`${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(ABS / 1000)}${sec ? '; Secure' : ''}`, `${other}=; Path=/; Max-Age=0${other === N_SECURE ? '; Secure' : ''}`]);
  },
  clearCookie(r, q) { r.setHeader('Set-Cookie', [`${N_PLAIN}=; Path=/; HttpOnly; Max-Age=0`, `${N_SECURE}=; Path=/; HttpOnly; Secure; Max-Age=0`]); },

  destroyReq(q) { const t = tokenFrom(q); return t ? destroyHash(sha(t)) : false; },
  destroyUser(username, exceptHash) { let n = 0; for (const r of [...map.values()]) if (r.user.username === username && r.hash !== exceptHash && destroyHash(r.hash)) n++; return n; },

  listUser(username, curHash) {
    return [...map.values()].filter(r => r.user.username === username && !expired(r)).sort((a, b) => b.last - a.last)
      .map(r => ({ id: r.id, perangkat: perangkat(r.ua), ip: r.ip, dibuat: r.created, terakhir: r.last, berakhir: r.exp, saatIni: r.hash === curHash }));
  },
  listAll(curHash) {
    return [...map.values()].filter(r => !expired(r)).sort((a, b) => b.last - a.last)
      .map(r => ({ id: r.id, username: r.user.username, nama: r.user.name, peran: r.user.role, perangkat: perangkat(r.ua), ip: r.ip, dibuat: r.created, terakhir: r.last, berakhir: r.exp, saatIni: r.hash === curHash }));
  },
  revokeById(id, username) { for (const r of map.values()) if (r.id === id && (!username || r.user.username === username)) { destroyHash(r.hash); return r; } return null; },

  cleanup() { const now = Date.now(), gone = []; for (const r of map.values()) if (expired(r, now)) gone.push(r.hash); gone.forEach(destroyHash); },
  flushTouch() { if (!dirty.size) return; const recs = [...dirty].map(h => map.get(h)).filter(Boolean); dirty.clear(); repo.sessions.touch(recs); }
};
setInterval(() => S.cleanup(), 5 * 60e3).unref();
setInterval(() => S.flushTouch(), 60e3).unref();
module.exports = S;
