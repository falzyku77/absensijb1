(function () {
  const SUPABASE_URL = 'https://ubleraaeflzlfgyubtpe.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVibGVyYWFlZmx6bGZneXVidHBlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4NjUzODYsImV4cCI6MjExMTQ0MTM4Nn0.8qSEKQt-Z5yA05CxItiOoYUtW0enBJhQNkbmxmSvLWA';

  if (!window.supabase || !window.supabase.createClient) {
    console.error('[supabase-bridge] SDK @supabase/supabase-js belum dimuat.');
    return;
  }

  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  window.supabaseClient = db;

  const ALLOWED_TABLES = new Set([
    'akun',
    'siswa',
    'absen',
    'aktivitas',
    'izin',
    'kv',
    'laporan',
    'notifikasi',
    'pelanggaran',
    'reset_poin',
    'sesi_login',
    'surat_peringatan'
  ]);

  function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  async function parseBody(input, init) {
    let rawBody = init && init.body !== undefined ? init.body : null;
    if (rawBody === null && typeof Request !== 'undefined' && input instanceof Request) {
      try {
        rawBody = await input.clone().text();
      } catch {
        rawBody = null;
      }
    }
    if (!rawBody) return {};
    if (typeof rawBody === 'string') {
      try {
        return JSON.parse(rawBody);
      } catch {
        return {};
      }
    }
    return rawBody;
  }

  async function sha256Hex(text) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async function verifyAccountPassword(accountRow, plainPassword) {
    const extra = accountRow && typeof accountRow.data === 'object' && accountRow.data ? accountRow.data : {};
    const stored = String(
      extra.password_hash ||
      extra.hash ||
      accountRow.password_hash ||
      accountRow.password ||
      extra.password ||
      ''
    ).trim();

    if (!stored) return false;
    if (stored === plainPassword) return true;

    const salt = String(extra.salt || accountRow.salt || '');
    const h1 = await sha256Hex(plainPassword);
    if (h1 === stored) return true;

    if (salt) {
      const h2 = await sha256Hex(`${salt}${plainPassword}`);
      const h3 = await sha256Hex(`${plainPassword}${salt}`);
      if (h2 === stored || h3 === stored) return true;
    }

    return false;
  }

  async function handleLogin(input, init) {
    const body = await parseBody(input, init);
    const identifier = String(
      body.username || body.email || body.id || body.kode || body.user || body.no || ''
    ).trim();
    const password = String(body.password || '');

    if (!identifier || !password) {
      return jsonResponse({ ok: false, error: 'Username dan password wajib diisi' }, 400);
    }

    const { data: accounts, error } = await db.from('akun').select('*');
    if (error) {
      return jsonResponse({ ok: false, error: error.message }, 500);
    }

    const matched = (accounts || []).find((row) => {
      const extra = row && typeof row.data === 'object' && row.data ? row.data : {};
      const candidates = [
        row.no,
        row.username,
        row.email,
        row.id,
        row.kode,
        extra.no,
        extra.username,
        extra.email,
        extra.kode,
        extra.nama
      ]
        .filter((v) => v !== undefined && v !== null && v !== '')
        .map((v) => String(v).trim().toLowerCase());
      return candidates.includes(identifier.toLowerCase());
    });

    if (!matched) {
      return jsonResponse({ ok: false, error: 'Akun tidak ditemukan' }, 401);
    }

    const isValid = await verifyAccountPassword(matched, password);
    if (!isValid) {
      return jsonResponse({ ok: false, error: 'Password salah' }, 401);
    }

    const extra = matched && typeof matched.data === 'object' && matched.data ? matched.data : {};
    const roleValue = matched.peran || matched.role || extra.peran || extra.role || 'admin';
    const userObj = {
      id: matched.id ?? matched.no,
      no: matched.no,
      username: matched.username || extra.username || identifier,
      nama: matched.nama || extra.nama || identifier,
      peran: roleValue,
      role: roleValue,
      kelas: matched.kelas || extra.kelas || '',
      data: extra
    };

    try {
      await db.from('sesi_login').insert([{
        id_akun: matched.id ?? matched.no ?? null,
        data: { user: userObj, login_at: new Date().toISOString() }
      }]);
    } catch (_) {
      // Abaikan jika struktur sesi_login berbeda
    }

    return jsonResponse({ ok: true, user: userObj, akun: userObj, data: userObj });
  }

  function resolveTableAndId(pathname) {
    const clean = pathname.replace(/^\/api\//, '').replace(/^\/+|\/+$/g, '');
    const parts = clean.split('/').filter(Boolean);
    const table = parts[0] || '';
    const recordId = parts[1] ? decodeURIComponent(parts[1]) : null;
    return { table, recordId };
  }

  async function handleGenericTable(urlObj, input, init) {
    const method = (
      (init && init.method) ||
      (typeof Request !== 'undefined' && input instanceof Request && input.method) ||
      'GET'
    ).toUpperCase();
    const { table, recordId } = resolveTableAndId(urlObj.pathname);

    if (!ALLOWED_TABLES.has(table)) {
      return jsonResponse({ ok: false, error: `Tabel atau endpoint tidak dikenali: ${table}` }, 404);
    }

    if (method === 'GET') {
      let query = db.from(table).select('*');

      if (recordId) {
        query = query.eq('id', recordId).maybeSingle();
        const { data, error } = await query;
        if (error) return jsonResponse({ ok: false, error: error.message }, 400);
        return jsonResponse(data || null);
      }

      for (const [key, val] of urlObj.searchParams.entries()) {
        if (key === 'order') {
          const [col, dir] = val.split('.');
          if (col) query = query.order(col, { ascending: dir !== 'desc' });
        } else if (key === 'limit') {
          const lim = Number(val);
          if (Number.isFinite(lim) && lim > 0) query = query.limit(lim);
        } else if (val !== '') {
          query = query.eq(key, val);
        }
      }

      if (!urlObj.searchParams.has('order') && table === 'siswa') {
        query = query.order('no', { ascending: true });
      }

      const { data, error } = await query;
      if (error) return jsonResponse({ ok: false, error: error.message }, 400);
      return jsonResponse(data || []);
    }

    const body = await parseBody(input, init);

    if (method === 'POST') {
      const payload = Array.isArray(body) ? body : [body];
      const { data, error } = await db.from(table).insert(payload).select();
      if (error) return jsonResponse({ ok: false, error: error.message }, 400);
      return jsonResponse({ ok: true, data: Array.isArray(body) ? data : (data && data[0]) || body });
    }

    if (method === 'PUT' || method === 'PATCH') {
      const targetId = recordId || body.id;
      if (!targetId) {
        return jsonResponse({ ok: false, error: 'ID data wajib disertakan untuk update' }, 400);
      }
      const { data, error } = await db.from(table).update(body).eq('id', targetId).select();
      if (error) return jsonResponse({ ok: false, error: error.message }, 400);
      return jsonResponse({ ok: true, data: (data && data[0]) || body });
    }

    if (method === 'DELETE') {
      const targetId = recordId || urlObj.searchParams.get('id') || body.id;
      if (!targetId) {
        return jsonResponse({ ok: false, error: 'ID data wajib disertakan untuk hapus' }, 400);
      }
      const { error } = await db.from(table).delete().eq('id', targetId);
      if (error) return jsonResponse({ ok: false, error: error.message }, 400);
      return jsonResponse({ ok: true, deleted: targetId });
    }

    return jsonResponse({ ok: false, error: `Method ${method} tidak didukung` }, 405);
  }

  const originalFetch = window.fetch.bind(window);

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string' ? input : (input && input.url) || '';
    const urlObj = new URL(rawUrl, window.location.origin);

    if (!urlObj.pathname.startsWith('/api/')) {
      return originalFetch(input, init);
    }

    if (urlObj.pathname === '/api/login' || urlObj.pathname === '/api/auth/login') {
      return handleLogin(input, init);
    }

    if (urlObj.pathname === '/api/logout' || urlObj.pathname === '/api/auth/logout') {
      return jsonResponse({ ok: true });
    }

    return handleGenericTable(urlObj, input, init);
  };
})();