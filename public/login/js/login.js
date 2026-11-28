document.getElementById('f').onsubmit=async ev=>{ev.preventDefault();const box=document.getElementById('e');
const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(ev.target)))});const j=await r.json();
if(r.ok&&j.ok){const role=(j.user&&(j.user.role||j.user.peran))||j.role||j.peran||'';const HOME={admin:'/admin/',osis:'/admin/',siswa:'/siswa/',walas:'/walas/',kesiswaan:'/kesiswaan/',guru:'/guru/',piket:'/guru/'}[role]||'/';const n=new URLSearchParams(location.search).get('next')||'';location=(n[0]==='/'&&n[1]!=='/'&&(n.startsWith(HOME)||n.startsWith('/sp/')))?n:HOME}
else{box.textContent=j.error||j.msg||'Login gagal';box.style.display='block'}};

if(new URLSearchParams(location.search).has('habis')){const b=document.getElementById('e');b.textContent='Sesi Anda sudah berakhir. Silakan masuk lagi.';b.style.display='block'}