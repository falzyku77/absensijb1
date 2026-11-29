/* ==================================================
   KONEKSI SUPABASE & HELPER UTAMA (SMK JAKARTA BARAT 1)
   ================================================== */
const SB_URL = 'xxx_url';
const SB_KEY = 'xxx_key';
const SESS_KEY = 'jb1_session_v1';

let sb = null;

async function initSbClient() {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const cfg = await res.json();
      if (cfg.url && cfg.key && window.supabase && typeof window.supabase.createClient === 'function') {
        sb = window.supabase.createClient(cfg.url, cfg.key);
        return sb;
      }
    }
  } catch {}
  return null;
}

initSbClient();

/* ---------- Manajemen Sesi Login ---------- */
function getSess() {
  try {
    const raw = localStorage.getItem(SESS_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (s.exp && Date.now() > s.exp) {
      localStorage.removeItem(SESS_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

function setSess(user) {
  const payload = {
    ...user,
    exp: Date.now() + 1000 * 60 * 60 * 12
  };
  localStorage.setItem(SESS_KEY, JSON.stringify(payload));
}

function clearSess() {
  localStorage.removeItem(SESS_KEY);
}

function requireSess(redirectTo = '/login/') {
  const s = getSess();
  if (!s) {
    location.href = redirectTo;
    return null;
  }
  return s;
}

/* ---------- Helper Hash & Request Proxy ---------- */
async function hashPw(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyPw(plain, hashed) {
  if (!hashed) return false;
  const h = await hashPw(plain);
  return h === hashed || plain === hashed;
}

async function fetchApi(path, opts = {}) {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const res = await fetch(cleanPath, opts);
  if (res.status === 401) {
    clearSess();
    location.href = '/login/?habis=1';
    throw new Error('Sesi berakhir');
  }
  return res;
}