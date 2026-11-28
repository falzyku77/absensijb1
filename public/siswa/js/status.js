/* ---------- status absen hari ini ---------- */
let lastAbs = null;
const jamSesi = x => x ? `${x.name} ${x.start}–${x.end}${x.batas ? ' · batas terlambat ' + x.batas : ''}` : '';
async function loadStatus() {
  const r = await api('/api/portal/hari-ini'), k = r.sesiKelas, info = k ? `Sesi masuk kelas Anda: ${jamSesi(k)}` : '';
  let cls, ic, judul, sub, pill;
  if (r.status === 'HADIR') { cls = r.telat ? 'warn' : 'ok'; ic = r.telat ? '⏰' : '✔'; judul = r.telat ? 'Sudah absen (terlambat)' : 'Sudah absen'; sub = `Hadir pukul ${r.jam} · sesi ${r.sesi}${r.telat ? ' · tercatat terlambat' : ''}`; pill = `✔ Sudah absen ${r.jam}`; }
  else if (r.status === 'IZIN' || r.status === 'SAKIT') { cls = 'info'; ic = 'ℹ'; judul = r.status === 'IZIN' ? 'Hari ini: Izin' : 'Hari ini: Sakit'; sub = 'Pengajuan Anda sudah disetujui, tidak perlu absen.'; pill = r.status === 'IZIN' ? 'ℹ Izin' : 'ℹ Sakit'; }
  else if (r.status === 'ALFA') { cls = 'bad'; ic = '✖'; judul = 'Tercatat Alfa hari ini'; sub = 'Belum ada kehadiran tercatat. Hubungi wali kelas / kesiswaan bila ini keliru.'; pill = '✖ Alfa'; }
  else { cls = 'warn'; ic = '⏳'; judul = 'Belum absen'; sub = r.aktifUntukKelas ? 'Sesi absen sedang dibuka. Segera scan kartu Anda ke petugas.' : (info ? 'Saat ini bukan jam absen kelas Anda. ' + info : 'Belum ada kehadiran tercatat hari ini.'); pill = '⏳ Belum absen'; }
  $('#absCard').innerHTML = `<div class="stcard ${cls}"><div class="ico">${ic}</div><div><h3>${esc(judul)}</h3><p>${esc(sub)}</p>${r.status === 'HADIR' && info ? `<p class="hint" style="margin:6px 0 0">${esc(info)}</p>` : ''}<p class="hint" style="margin:6px 0 0">${esc(fmtTgl(r.tanggal))}</p></div></div>`;
  const p = $('#absPill'); p.className = 'pill ' + (r.status === 'HADIR' ? (r.telat ? 'warn' : 'ok') : r.status === 'ALFA' ? 'bad' : r.status === 'BELUM' ? 'warn' : 'info'); p.textContent = pill;
  lastAbs = r;
}
$('#absPill').onclick = () => nav2('profil');
