/* ---------- lapor pelanggaran ---------- */
const lpF = $('#lpForm');
async function loadKelas() { const k = await api('/api/portal/kelas'); lpF.kelas.innerHTML = '<option value="">Pilih kelas…</option>' + k.map(x => `<option>${esc(x)}</option>`).join(''); }
lpF.kelas.onchange = async () => { lpF.nama.value = ''; $('#lpNama').innerHTML = ''; if (!lpF.kelas.value) return; try { const n = await api('/api/portal/nama?kelas=' + encodeURIComponent(lpF.kelas.value)); $('#lpNama').innerHTML = n.map(x => `<option value="${esc(x)}">`).join(''); } catch (e) { toast(e.message, 'bad'); } };
lpF.bukti.onchange = async () => {
  picLp = null; $('#lpPrev').style.display = 'none'; const f = lpF.bukti.files[0]; if (!f) return;
  try { picLp = await readImg(f); $('#lpPrev').src = picLp; $('#lpPrev').style.display = 'block'; } catch (e) { toast(e.message, 'bad'); lpF.bukti.value = ''; }
};
lpF.onsubmit = async e => {
  e.preventDefault(); const m = $('#lpMsg'); m.className = 'msg';
  if (!picLp) { m.classList.add('bad'); m.textContent = 'Foto bukti pelanggaran wajib diunggah.'; return; }
  $('#lpBtn').disabled = true;
  try { await api('/api/portal/lapor', { method: 'POST', body: { nama: lpF.nama.value, kelas: lpF.kelas.value, deskripsi: lpF.deskripsi.value, bukti: picLp } });
    m.classList.add('ok'); m.textContent = 'Laporan terkirim. Terima kasih, akan diperiksa kesiswaan / wali kelas.'; lpF.reset(); picLp = null; $('#lpPrev').style.display = 'none'; $('#lpNama').innerHTML = ''; loadLapor(); }
  catch (er) { m.classList.add('bad'); m.textContent = er.message; }
  $('#lpBtn').disabled = false;
};
async function loadLapor() {
  const L = await api('/api/portal/lapor'); lpData = L; aturLapor();
  $('#lpList').innerHTML = L.length ? table(['Dilaporkan', 'Kelas', 'Isi laporan', 'Bukti', 'Status', ''], L.map(x => `<tr><td><b>${esc(x.nama || '(tidak diketahui)')}</b></td><td>${esc(x.kelas || '-')}</td><td style="min-width:160px">${esc(x.deskripsi)}<div class="hint">${esc(fmtDT(x.dibuat))}${x.diedit ? ' · <i>diedit ' + esc(fmtDT(x.diedit)) + '</i>' : ''}</div></td><td>${bukti(x.bukti)}</td><td>${badge(x.status)}${x.catatan ? `<div class="hint">${esc(x.catatan)}</div>` : ''}</td><td style="white-space:nowrap">${x.bisaEdit ? `<button class="btn alt sm" data-ledit="${esc(x.id)}">Edit</button> <button class="btn ghost sm" data-ltarik="${esc(x.id)}">Tarik</button>` : ''}</td></tr>`)) : '<div class="empty">Belum ada laporan.</div>';
}

/* ---------- atur / edit / tarik laporan ---------- */
let lpData = [], picE = null; const lpE = $('#lpEdit');
function aturLapor() { const off = ME && ME.lapor && !ME.lapor.aktif; $('#lpOff').style.display = off ? '' : 'none'; $('#lpBtn').disabled = !!off; }
async function isiNamaE(kelas) { $('#lpNama2').innerHTML = ''; if (!kelas) return; try { const n = await api('/api/portal/nama?kelas=' + encodeURIComponent(kelas)); $('#lpNama2').innerHTML = n.map(x => `<option value="${esc(x)}">`).join(''); } catch { } }
lpE.kelas.onchange = () => { lpE.nama.value = ''; isiNamaE(lpE.kelas.value); };
lpE.bukti.onchange = async () => { picE = null; $('#lpEPrev').style.display = 'none'; const f = lpE.bukti.files[0]; if (!f) return; try { picE = await readImg(f); $('#lpEPrev').src = picE; $('#lpEPrev').style.display = 'block'; } catch (e) { toast(e.message, 'bad'); lpE.bukti.value = ''; } };
$('#lpEBatal').onclick = () => $('#lpDlg').close();
$('#lpList').onclick = async e => {
  const ed = e.target.dataset.ledit, tk = e.target.dataset.ltarik;
  if (tk) { if (!confirm('Tarik (hapus) laporan ini? Foto bukti ikut dihapus dan tidak bisa dikembalikan.')) return; try { await api('/api/portal/lapor/' + tk, { method: 'DELETE' }); toast('Laporan ditarik.', 'ok'); loadLapor(); } catch (er) { toast(er.message, 'bad'); loadLapor(); } return; }
  if (!ed) return; const x = lpData.find(y => y.id === ed); if (!x) return;
  if (lpE.kelas.options.length < 2) lpE.kelas.innerHTML = lpF.kelas.innerHTML.replace('Pilih kelas…', 'Tidak tahu / lewati');
  if (lpE.kelas.options.length < 2) { try { await loadKelas(); lpE.kelas.innerHTML = lpF.kelas.innerHTML.replace('Pilih kelas…', 'Tidak tahu / lewati'); } catch { } }
  lpE.kelas.value = x.kelas || ''; lpE.nama.value = x.nama || ''; lpE.deskripsi.value = x.deskripsi; lpE.bukti.value = ''; picE = null; $('#lpEPrev').style.display = 'none'; $('#lpEMsg').textContent = '';
  $('#lpECur').innerHTML = bukti(x.bukti); lpE.dataset.id = x.id; isiNamaE(x.kelas); $('#lpDlg').showModal();
};
lpE.onsubmit = async e => {
  e.preventDefault(); const m = $('#lpEMsg'); m.className = 'msg';
  try { await api('/api/portal/lapor/' + lpE.dataset.id, { method: 'PUT', body: { nama: lpE.nama.value, kelas: lpE.kelas.value, deskripsi: lpE.deskripsi.value, bukti: picE || undefined } }); $('#lpDlg').close(); toast('Laporan diperbarui.', 'ok'); loadLapor(); }
  catch (er) { m.classList.add('bad'); m.textContent = er.message; }
};
