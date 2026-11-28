-- =====================================================================
-- SKEMA DATABASE ABSENSI SEKOLAH (PostgreSQL 13+ / Supabase)
-- Aman dijalankan berulang (IF NOT EXISTS). Dijalankan otomatis saat aplikasi start,
-- atau manual: Supabase Dashboard > SQL Editor > tempel isi file ini > Run.
--
-- Prinsip: kolom bertipe (id, kelas, tanggal, status, ...) untuk pencarian/indeks,
-- kolom "data" (jsonb) menyimpan objek lengkap sebagai sumber data aplikasi.
-- Tanggal disimpan sebagai teks YYYY-MM-DD (urut benar & indeks sederhana).
-- =====================================================================

create table if not exists siswa (
  no        bigserial,
  id        text primary key,
  nama      text not null,
  kelas     text,
  jurusan   text,
  data      jsonb not null,
  diubah    timestamptz not null default now()
);
create index if not exists siswa_kelas_idx on siswa (kelas);
create index if not exists siswa_no_idx on siswa (no);

create table if not exists absen (
  no        bigserial,
  siswa_id  text not null,
  tanggal   text not null,
  sesi      text not null,
  status    text,
  jam       text,
  telat     boolean not null default false,
  data      jsonb not null,
  diubah    timestamptz not null default now(),
  primary key (siswa_id, tanggal, sesi)
);
create index if not exists absen_tanggal_idx on absen (tanggal);
create index if not exists absen_status_idx on absen (tanggal, status);
create index if not exists absen_no_idx on absen (no);

create table if not exists akun (
  no        bigserial,
  username  text primary key,
  nama      text,
  peran     text not null,
  data      jsonb not null,            -- berisi hash password (scrypt), kelas wali, dst.
  diubah    timestamptz not null default now()
);

create table if not exists izin (
  no        bigserial,
  id        text primary key,
  siswa_id  text,
  kelas     text,
  tanggal   text,
  tipe      text,
  status    text,
  data      jsonb not null,
  diubah    timestamptz not null default now()
);
create index if not exists izin_siswa_idx on izin (siswa_id);
create index if not exists izin_status_idx on izin (status);

create table if not exists pelanggaran (
  no        bigserial,
  id        text primary key,
  siswa_id  text,
  kelas     text,
  tanggal   text,
  jenis     text,
  poin      integer,
  arsip     text,                       -- terisi bila sudah di-reset (diarsipkan)
  data      jsonb not null,
  diubah    timestamptz not null default now()
);
create index if not exists pelanggaran_siswa_idx on pelanggaran (siswa_id);

create table if not exists laporan (
  no        bigserial,
  id        text primary key,
  siswa_id  text,
  kelas     text,
  status    text,
  sumber    text,
  data      jsonb not null,
  diubah    timestamptz not null default now()
);
create index if not exists laporan_status_idx on laporan (status);

create table if not exists surat_peringatan (
  no        bigserial,
  id        text primary key,
  siswa_id  text,
  kelas     text,
  tingkat   integer,
  status    text,
  data      jsonb not null,
  diubah    timestamptz not null default now()
);
create index if not exists sp_siswa_idx on surat_peringatan (siswa_id);

create table if not exists notifikasi (
  no        bigserial,
  id        text primary key,
  penerima  text not null,              -- kode siswa atau "u:username"
  dibaca    boolean not null default false,
  data      jsonb not null,
  diubah    timestamptz not null default now()
);
create index if not exists notifikasi_penerima_idx on notifikasi (penerima, dibaca);

create table if not exists reset_poin (
  no        bigserial,
  id        text primary key,
  data      jsonb not null,
  diubah    timestamptz not null default now()
);

-- pengaturan tunggal: jadwal, warna kartu, suara, pengaturan poin/SP, sandi siswa, dll.
create table if not exists kv (
  key       text primary key,
  value     jsonb not null,
  diubah    timestamptz not null default now()
);

-- sesi login (token TIDAK disimpan, hanya hash SHA-256-nya)
create table if not exists sesi_login (
  token_hash   text primary key,
  sesi_id      text not null,           -- id publik (potongan hash) untuk tombol "keluarkan"
  username     text not null,
  peran        text not null,
  ip           text,
  user_agent   text,
  dibuat       timestamptz not null,
  terakhir     timestamptz not null,
  kedaluwarsa  timestamptz not null,
  data         jsonb not null
);
create index if not exists sesi_username_idx on sesi_login (username);
create index if not exists sesi_kedaluwarsa_idx on sesi_login (kedaluwarsa);

-- jejak aktivitas (login, scan, perubahan data)
create table if not exists aktivitas (
  id        bigserial primary key,
  waktu     timestamptz not null default now(),
  jenis     text,
  pesan     text,
  oleh      text,
  ip        text
);
create index if not exists aktivitas_waktu_idx on aktivitas (waktu desc);

-- ---------------------------------------------------------------------
-- KEAMANAN SUPABASE: aktifkan Row Level Security di SEMUA tabel dan jangan beri
-- kebijakan apa pun. Dengan begitu API publik Supabase (anon key) TIDAK bisa membaca/
-- menulis tabel ini. Aplikasi terhubung lewat koneksi Postgres (role postgres) yang
-- melewati RLS, jadi tetap berfungsi normal.
-- ---------------------------------------------------------------------
alter table siswa             enable row level security;
alter table absen             enable row level security;
alter table akun              enable row level security;
alter table izin              enable row level security;
alter table pelanggaran       enable row level security;
alter table laporan           enable row level security;
alter table surat_peringatan  enable row level security;
alter table notifikasi        enable row level security;
alter table reset_poin        enable row level security;
alter table kv                enable row level security;
alter table sesi_login        enable row level security;
alter table aktivitas         enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
    execute 'revoke all on all sequences in schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from authenticated';
    execute 'revoke all on all sequences in schema public from authenticated';
  end if;
end $$;
