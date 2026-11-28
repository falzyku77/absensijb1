/* Dashboard admin: daftar & kontrol sesi login semua akun */
(function(){
 const box=document.getElementById('sesiAdm'),fmt=ms=>{const d=new Date(ms);return d.toLocaleDateString('id-ID',{day:'2-digit',month:'short'})+' '+d.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})};
 async function muat(){
  if(document.body.classList.contains('osis'))return;
  const r=await fetch('/api/admin/sesi');if(!r.ok)return;const d=await r.json();
  box.innerHTML=`<p style="margin:0 0 8px;color:#4a617d">Aktif: <b>${d.daftar.length}</b> sesi &middot; berakhir ${d.kebijakan.absJam} jam / tidak aktif ${d.kebijakan.idleMenit} menit</p>
   <table><tr><th>Akun</th><th>Peran</th><th>Perangkat</th><th>IP</th><th>Terakhir aktif</th><th></th></tr>${d.daftar.map(x=>`<tr><td><b>${esc(x.nama||x.username)}</b><div style="font-size:12px;color:#4a617d">${esc(x.username)}</div></td><td>${esc(x.peran)}</td><td>${esc(x.perangkat)}${x.saatIni?' <b style="color:#1f8f5f">(Anda)</b>':''}</td><td>${esc(x.ip)}</td><td>${fmt(x.terakhir)}</td>
   <td style="white-space:nowrap">${x.saatIni?'':`<button class="btn alt" style="padding:5px 10px" data-s="${esc(x.id)}">Keluarkan</button> `}<button class="btn alt" style="padding:5px 10px" data-u="${esc(x.username)}">Semua sesi akun ini</button></td></tr>`).join('')}</table>`;
 }
 box.addEventListener('click',async e=>{
  const s=e.target.dataset&&e.target.dataset.s,u=e.target.dataset&&e.target.dataset.u;
  if(s)await fetch('/api/admin/sesi/'+s,{method:'DELETE'});
  else if(u){if(!confirm('Keluarkan SEMUA sesi akun '+u+'?'))return;await fetch('/api/admin/sesi/keluarkan/'+encodeURIComponent(u),{method:'POST'})}
  else return;
  muat();
 });
 document.querySelector('nav button[data-t=akun]').addEventListener('click',muat);
})();
