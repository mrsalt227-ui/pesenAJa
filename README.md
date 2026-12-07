# PesenAja — Source Code Standalone (Full-Stack)

Paket source code lengkap PesenAja yang bisa kamu pegang, buka, edit, dan
deploy sendiri — **tanpa bergantung pada Muse**. Isinya meniru persis
aplikasi PesenAja yang berjalan di Muse: halaman pelanggan via QR meja,
Waiter, Dapur (KDS), Kasir (POS), dan Admin/Owner, dengan aturan bisnis yang
sama (harga dihitung ulang di server, pajak 11% + service charge 5%,
transisi status pesanan tervalidasi, pembayaran sandbox). Aplikasi staf
kini dibuka dengan **login PIN**: PIN admin **123456**, dan admin bisa
membuatkan **PIN acak** untuk tiap staf dari menu Admin → Karyawan.
Panduan deploy ke **Vercel** ada di file terpisah: **`PANDUAN-VERCEL.md`**
(full-stack satu domain, dengan catatan jujur soal data sementara di
Vercel).

> **Perubahan v1.8.2 — halaman pelanggan tidak bisa di-scroll di Windows, diperbaiki**
> (keluhan pemilik: "bagian menu gak bisa di scrol di windows" —
> halaman pelanggan di laptop Windows tidak merespons roda mouse,
> padahal di HP normal). Akar masalahnya aturan redesign v1.8.0
> `overflow-x: clip` pada `html, body` (ada di TIGA tempat:
> `base.css`, `theme.css`, dan `<style>` sebaris di
> `client/index.html`): nilai `clip` pada elemen akar **merambat ke
> viewport**, dan kotak `clip` menurut spesifikasi tidak boleh
> di-scroll dengan cara apa pun — di Chrome Windows pemilik
> viewport-nya terkunci untuk scroll pengguna. Perbaikannya:
> `overflow-x: clip` **dipindah ke `#root`** (wadah aplikasi, bukan
> scroll container dan tidak pernah menjadi viewport), sehingga
> pemotongan horizontal tetap bekerja persis seperti sebelumnya
> tetapi document scroller tidak tersentuh. Tidak ada perubahan
> tampilan sama sekali: screenshot HP 390px identik piksel dengan
> v1.8.1, dan scroll desktop (roda mouse, trackpad, keyboard,
> scrollbar) terverifikasi normal sampai item menu terakhir.
> Tampilan staf, konten, logika, API, dan database tidak berubah.
> QR meja tidak perlu dicetak ulang.

> **Perubahan v1.8.1 — halaman pelanggan melebar di desktop**
> (keluhan pemilik dari foto laptopnya: halaman pelanggan tampil
> sebagai kolom sempit ±480px di tengah layar lebar, "kok gini gak
> melebar"). Kini wadah pelanggan **responsif**: di HP tampilannya
> **persis sama** seperti v1.8.0 (maks 480px di tengah), tetapi dari
> lebar **1024px** wadah melebar ke token `--cx-wide` (**1120px**,
> tetap di tengah — di layar yang lebih lebar, yang membesar adalah
> gutter di kiri-kanan, bukan isinya), grid menu menjadi **3 kolom**
> (dan **4 kolom** dari 1280px), baris Menu Populer menampilkan
> lebih banyak kartu, dan baris cari/sesi dibatasi lebar baca
> `--cx-measure` (640px) agar tidak melar. Layar **detail produk**
> tetap permukaan fokus: dibatasi `--cx-detail-wide` (**720px**)
> di tengah, termasuk bar aksinya. Tab Keranjang/Progress/Profil
> ikut wadah yang melebar. Semua tetap lewat token (tidak ada warna
> literal baru); tampilan staf, konten, logika, API, dan database
> tidak berubah. QR meja tidak perlu dicetak ulang.
>
> **Perubahan v1.8.0 — redesign penuh Hallmark (tema Dose)**
> atas perintah eksplisit pemilik ("/hallmark redesign semua tanpa
> terkecuali"): kunci desain Stitch v1.7.x **dicabut** dan SELURUH
> tampilan diganti sistemnya — halaman pelanggan QR **dan** aplikasi
> staf (login PIN, Waiter, KDS, Kasir POS, Admin). Sistem baru:
> tema **Dose** (genre editorial) — latar kertas hangat, tinta
> hijau-hitam, satu aksen hijau apotek; font **Schibsted Grotesk**
> (judul), **Instrument Sans** (isi), **DM Mono** (angka); semua
> warna/font lewat token CSS (tidak ada warna literal), ikon digambar
> sebagai SVG (tidak ada emoji sebagai ikon), tanpa label kapital
> berjarak dan tanpa string meta bertitik tengah. **Konten, fitur,
> logika, API, dan database tidak berubah sama sekali** — yang
> berubah hanya sistem & komposisi tampilan. QR meja tidak perlu
> dicetak ulang; payment tetap sandbox.
>
> **Perubahan v1.7.2 — layar detail produk dipadatkan** (keluhan
> pemilik dari screenshot HP-nya: detail "terlalu gendut" sehingga
> pelanggan tidak sadar varian/tambahan bisa digulir). Atas izin
> eksplisit pemilik, **hanya layar detail** yang berubah: panel hero
> merah diperkecil (266→190 unit desain) dan foto ikut diperkecil
> (220×188→200×138, tetap `object-fit: cover`), celah putih raksasa
> antara panel dan nama dibuang (padding atas konten 76→14 unit —
> nama kini menempel tepat di bawah panel seperti layar referensi),
> dan baris aksi bawah (stepper jumlah + tombol **Tambah ke
> Keranjang**) kini **menempel permanen di dasar layar detail**
> (`position: absolute` + padding bawah konten sebesar tinggi bar +
> safe-area) sehingga selalu terlihat saat menggulir — di layar
> pertama kini judul "Pilihan Variasi" dan chip pertamanya sudah
> mengintip. Gaya elemen bar, warna, font, radius, dan semua layar
> lain **tidak berubah**; tidak ada bayangan baru. **Logika/API/
> database tidak berubah**; QR meja tidak perlu dicetak ulang,
> payment tetap sandbox.
>
> **Perubahan v1.7.1 — umpan balik pemilik dari uji live v1.7.0**
> (desain Stitch tetap tidak diubah; hanya perubahan yang
> diperintahkan pemilik): **foto menu dirapikan** — semua gambar
> pelanggan kini `object-fit: cover` + `object-position: center`
> secara eksplisit, dan foto potret ekstrem (Mie Ayam, Nasi Goreng)
> mendapat titik fokus khusus, jadi setiap foto mengisi kotak desain
> dengan rapi tanpa distorsi/letterbox/luapan (geometri kotak tidak
> berubah). Judul seksi kedua **"Terdekat" diganti "Menu"**. Tab
> navigasi kedua **Favorit diganti Progress** (ikon batang menaik
> bergaya garis yang sama): layarnya menampilkan **lacak status
> pesanan** yang sama (blok pesanan + pil langkah terisi, segar
> otomatis dari muat-ulang berkala) dan checkout kini mengarah ke
> sana; daftar favorit dihapus, hati di kartu tetap penanda favorit
> lokal. Akses fitur yang di v1.6.1 ada di Beranda **dikembalikan ke
> Beranda** memakai pola elemen desain sendiri: **baris mulai sesi**
> ramping (kolom nama pola `.search` + tombol pola `.atc`) selama
> sesi belum aktif, baris **Panggil Pelayan / Minta Tambahan / Minta
> Tagihan** (pil `.chips` yang sama seperti di Profil), **pil ID/EN**
> di kepala di samping lonceng, dan **label menu** (Pedas, Best
> Seller, dll.) kembali tampil di kartu sebagai teks merah kecil
> menyatu di baris kategori — tanpa lencana atau bentuk baru. Semua
> fitur itu juga tetap ada di layar Profil/Meja. **Aplikasi staf,
> logika/API/database tidak berubah**; QR meja tidak perlu dicetak
> ulang, payment tetap sandbox.
>
> **Perubahan v1.7.0 — halaman pelanggan di-porsi HARFIAH dari file
> desain HTML yang diberikan pemilik** ("Choose Your Favorite Food",
> ekspor Stitch, font **Figtree**; salinan referensi tersimpan di
> `.src/validate/design-reference-v170.html`): atas instruksi pemilik,
> desain **tidak diubah sama sekali** — yang diganti hanya gambar →
> foto/data menu asli aplikasi, dan fitur dimasukkan memakai pola
> elemen desain itu sendiri. Merah desain **`#a30b11`** di atas latar
> **`#f5f5f5`**; seluruh ukuran memakai penskalaan yang sama seperti
> fungsi `fit()` file HTML (desain 274px diskalakan ke lebar layar).
> Layar menu persis desain: avatar + lonceng, judul dua baris dengan
> satu kata merah ("Pilih / Makanan **Favoritmu**"), pencarian +
> tombol filter bulat merah (menu dropdown desain kini berisi urutan
> harga bawaan desain + filter label), pil kategori, **Popular Food**
> (logika popularitas aplikasi) dan **Nearest** (seluruh menu) —
> keduanya baris geser yang bisa dibuka jadi grid lewat "See All",
> persis perilaku desain. Kartu: hati kanan atas, foto asli, nama,
> kategori, harga Rupiah, tombol **+** yang langsung menambah ke
> keranjang (perilaku desain). **Detail produk** persis layar kedua
> desain: panel merah raksasa melengkung berisi foto besar (ketuk =
> zoom), tombol kembali bulat putih, titik-tiga = favorit, nama +
> harga merah, tab pil **Detail | Ulasan**, deskripsi "See more.",
> stepper jumlah, dan **Add to Cart**; varian/tambahan/catatan per
> item ada di tab Detail sebagai pil desain. **Keranjang** memakai
> layar bawaan desain (baris `.ci` + stepper, rincian subtotal/pajak
> 11%/service 5% sebagai baris `.li`, total, tombol Checkout) —
> menggantikan modal keranjang lama. Karena desain tidak punya kartu
> sesi, **mulai sesi meja** tinggal di layar **Profil/Meja** (avatar
> besar + baris-baris `.li` desain: meja, restoran, jam buka, alamat,
> bahasa ID/EN, status sesi) dan checkout membukanya otomatis bila
> belum mulai; layar yang sama memuat **Panggil Pelayan** (pil desain)
> dan **Pesanan Saya + lacak status** (kemajuan sebagai pil terisi).
> Menu habis tampil redup berlabel **Habis**, tidak bisa dipesan
> (server tetap menolak). Modal pembayaran & ulasan dipertahankan
> dari v1.6.1 dengan merah yang disamakan ke `#a30b11`. **Aplikasi
> staf TIDAK berubah**; logika/API/database tidak berubah, QR meja
> tidak perlu dicetak ulang, payment tetap sandbox.
>
> **Perubahan v1.6.1 — perbaikan responsivitas & ketepatan visual
> halaman pelanggan di HP (dari uji langsung pemilik di ponselnya):**
> Wadah halaman pelanggan kini **maks 480px di tengah** dengan padding
> samping konsisten **16px** dan **tanpa luapan horizontal**. Kepala
> halaman jadi **satu baris** (avatar + nama/tagline, tombol ID/EN kecil
> di kanan); status buka + alamat dilipat ke satu baris kecil. **Blok
> kartu sesi meja yang besar dibuang** — diganti **satu baris ramping**
> (chip meja + input nama kecil + tombol **Mulai**) karena referensi
> tidak punya blok seperti itu; fungsi & validasi mulai sesi sama.
> Baris pencarian **tidak pernah membungkus** (kolom cari `flex:1
> min-width:0`, tombol filter tetap 44×44 di sampingnya). Baris **Menu
> Populer** kini kartu **lebar tetap 154px** yang bergeser menyamping
> dengan **scroll-snap** (±2,3 kartu terlihat di layar 390px), bukan
> menyempit 3 sebaris. Kartu menu: **foto rasio 4/3 `object-fit: cover`**
> untuk semua kartu, **nama dibatasi 2 baris** dengan tinggi cadangan,
> baris harga + tombol **+** selalu rata di dasar kartu — semua kartu
> sama tinggi. **Navigasi bawah pil** diperbaiki: lebar `min(92vw,
> 430px)`, 4 item **rata terbagi (flex:1)** dengan ikon + label kecil
> yang sejajar, sorotan item aktif tepat di tengah tombolnya, lencana
> jumlah menempel di ikon keranjang, jarak ±14px dari tepi bawah +
> `safe-area`, dan konten bawah diberi ruang agar tidak tertutup pil.
> Bahasa bawaan pengunjung baru dipastikan **Bahasa Indonesia** (pilihan
> tersimpan hanya dari ketukan tombol ID/EN pelanggan sendiri). Murni
> tampilan client: **logika/API/database tidak berubah**, QR meja tidak
> perlu dicetak ulang, tampilan staf tidak berubah, payment tetap
> sandbox.
>
> **Perubahan v1.6.0 — rombak UI/UX halaman pelanggan mengikuti desain
> referensi yang dipilih pemilik (aplikasi makanan merah-putih karya
> @interface_vault), menggantikan tema Rasa Nusantara v1.5.0:**
> Halaman pemesanan pelanggan (QR meja) kini **putih bersih di atas abu
> hangat sangat muda dengan SATU warna aksen: merah pekat `#b3001b`** —
> tanpa warna aksen lain. Kepala halaman: **avatar resto bulat**, status
> buka & tombol bahasa **ID/EN** di kanan, lalu **judul besar dua baris
> dengan satu kata merah** (“Mau Makan Apa / Hari **Ini?**”) dan lencana
> meja merah. Kolom **pencarian putih membulat penuh** berbayang lembut
> dengan **tombol filter bulat merah** di sampingnya (membuka filter
> label Pedas/Best Seller/Vegetarian/dll.), **pil kategori** (aktif =
> merah terisi), baris geser **Menu Populer** (logika data sama seperti
> “Paling Disukai Keluarga” v1.5.0), lalu **grid menu dua kolom**.
> Kartu menu: putih radius ±20px, foto di atas, **ikon hati** di kanan
> atas foto = **favorit lokal pelanggan** (tersimpan di perangkat),
> nama tebal, kategori abu, harga merah, tombol **+** merah kecil.
> **Menu habis kini DITAMPILKAN** berlabel **Habis** (redup, tidak bisa
> dipesan; server tetap menolak sebagai pengaman). **Detail produk**:
> panel **merah raksasa** bersudut bawah membulat berisi foto besar
> (tetap bisa di-zoom), tombol kembali bulat putih, nama + harga merah
> sebaris, tab pil **Detail | Ulasan** (ulasan produk dari data ulasan
> yang ada), stepper jumlah lingkaran merah, dan pil besar **Tambah ke
> Keranjang** berisi total baris. Navigasi bawah kini **pil merah
> melayang** berisi ikon Menu, Favorit, Keranjang (lencana jumlah,
> membuka modal keranjang/checkout yang sama), dan Pesanan. Panel
> Panggil Pelayan, lacak status, modal keranjang/pembayaran/ulasan ikut
> berbahasa merah-putih. **Aplikasi staf (Waiter/KDS/Kasir/Admin) TIDAK
> berubah tampilannya**, tidak ada perubahan logika/API/database: QR
> meja tidak perlu dicetak ulang, tidak ada migration baru, payment
> tetap sandbox.
>
> **Perubahan v1.5.0 — rombak UI/UX halaman pelanggan: tema “Rasa
> Nusantara” (konsep nomor 3 yang dipilih pemilik):**
> Halaman pemesanan pelanggan (QR meja) kini bertema hangat lokal —
> palet rempah **cabai, kunyit, dan daun pisang** di atas krem, tipografi
> serif **Fraunces** untuk nama restoran & judul menu, **pita motif
> kawung/batik** murni CSS di sampul, dan strip cerita **“Dari dapur
> keluarga kami”**. Menu tampil sebagai **kartu resep**: foto lebih
> besar, cap “✒️ Resep keluarga”, lencana **🔥 ×dipesan**, harga serif
> cabai, dan tombol **+ Tambah** membulat gradasi cabai. Di atas daftar
> ada baris geser **⭐ Paling Disukai Keluarga**, tab Menu/Pesanan Saya
> lengket (sticky), rel kategori & label yang bisa digeser menyamping,
> kartu sesi & Panggil Pelayan krem-daun, lacak status berdaun pisang,
> dan tombol keranjang melayang yang “memantul” tiap item bertambah.
> Modal pelanggan (detail produk, keranjang, pembayaran, ulasan, zoom
> foto) ikut bertema krem + strip batik; modal pembayaran Kasir tidak
> berubah (varian tema hanya aktif dari halaman pelanggan). **Aplikasi
> staf (Waiter/KDS/Kasir/Admin) TIDAK berubah tampilannya**, dan tidak
> ada perubahan logika/API/database: QR meja tidak perlu dicetak ulang,
> tidak ada migration baru, payment tetap sandbox. Seed database BARU
> mendapat tagline & deskripsi menu bernuansa cerita resep keluarga —
> data live yang sudah ada tidak diubah (pemilik bisa menyunting teks
> menu/tagline kapan saja dari Admin).
>
> **Perubahan v1.4.0 — tujuh fitur baru (nomor sesuai daftar fitur yang
> dipilih pemilik):**
> 1. **(38) HPP per menu + laporan laba kotor.** Di **Admin → Menu**,
>    form produk kini punya kolom **HPP / Biaya Modal per Porsi** yang
>    diatur **sebaris dengan nama & harga jual** — lengkap dengan pratinjau
>    margin per porsi (Rp + %). Tabel menu menampilkan kolom HPP & Margin.
>    Server menyimpan **snapshot HPP** di tiap baris pesanan, jadi
>    **Admin → Laporan** kini punya KPI Total HPP & Laba Kotor serta tabel
>    **Laporan Laba Kotor per Menu** (qty, pendapatan item, total HPP,
>    laba, margin %) yang tidak berubah walau HPP diubah belakangan.
>    Menu seed terisi HPP contoh ≈55–65% harga jual — sesuaikan dengan
>    biaya aslimu. Menu ber-HPP Rp 0 labanya tampil 100% (belum akurat).
> 2. **(29) Cetak struk printer thermal.** Di Kasir, modal Struk kini punya
>    tombol **🖨️ Cetak Thermal 80mm** dan **58mm**: membuka dialog print
>    browser dengan struk monospace selebar kertas itu — pilih printer
>    thermal Bluetooth/USB yang sudah terhubung/di-pair sebagai printer
>    sistem di perangkat kasir. Unduh .txt tetap tersedia.
> 3. **(9) Foto menu bisa di-zoom + label menu.** Ketuk foto di kartu /
>    modal detail untuk melihatnya layar penuh. Produk bisa diberi label
>    dari Admin → Menu: 🌶️ Pedas, ⭐ Best Seller, 🌱 Vegetarian, 🥗 Sehat,
>    🍰 Manis, 🍋 Segar — tampil sebagai badge di halaman pelanggan dan
>    bisa diketuk untuk memfilter menu.
> 4. **(8) Rating & ulasan setelah bayar.** Pelanggan yang pesanannya
>    **sudah lunas** melihat tombol **⭐ Beri Rating & Ulasan** di tab
>    Pesanan Saya: bintang 1–5 + komentar. Server memvalidasi token QR,
>    status lunas, dan **satu ulasan per pesanan**. Hasilnya tampil di
>    Admin → Laporan (rata-rata bintang + daftar ulasan terbaru).
> 5. **(7) Bahasa ganda Indonesia/Inggris.** Halaman pelanggan (QR) punya
>    tombol **🇮🇩 ID | 🇬🇧 EN** di bagian atas; seluruh teks utama
>    pelanggan diterjemahkan dan pilihan tersimpan di HP pelanggan.
>    Aplikasi staf tetap Bahasa Indonesia.
> 6. **(6) Catatan per item lebih cepat.** Modal detail produk kini punya
>    **chip Catatan Cepat**: Tidak pedas / Pedas sedang / Pedas / Ekstra
>    pedas, Tanpa bawang, Tanpa kacang, Tanpa MSG, Sedikit gula, Tanpa es,
>    Kuah dipisah — ketuk untuk menempel ke catatan item (tetap bisa
>    ditambah teks bebas), dan catatan tampil di KDS seperti sebelumnya.
> 7. **(4) Lacak status pesanan lebih jelas.** Kartu pesanan pelanggan
>    kini punya banner status berbahasa sederhana ("Sedang dimasak 👨‍🍳",
>    "Siap! 🍽️", dst. — ikut bahasa ID/EN) di atas garis kemajuan langkah,
>    dan menyegarkan otomatis tiap 4 detik.
>
> **Perubahan v1.3.0 — tiga prioritas utama: penyimpanan permanen
> Supabase, tombol Panggil Pelayan, dan status menu habis sekali ketuk:**
> 1. **Penyimpanan permanen (Supabase).** Server kini punya mode Supabase:
>    bila env `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` terisi, seluruh
>    data aplikasi disimpan permanen sebagai satu dokumen JSON di tabel
>    `app_state` proyek Supabase kamu (jalankan
>    `supabase/migrations/008_app_state.sql` sekali di SQL Editor). Data
>    **tidak hilang lagi** saat server/Vercel restart atau redeploy —
>    token QR meja tetap (QR cukup dicetak sekali), pesanan, pembayaran,
>    laporan, dan PIN karyawan tetap tersimpan. Tanpa env itu, perilaku
>    lama tetap jalan: file lokal `data/db.json` (di Vercel = `/tmp`
>    sementara). Mode aktif bisa dicek di `GET /api/health` → field
>    `storage`: `"supabase"` atau `"file"`. Langkah aktivasi lengkap ada
>    di `PANDUAN-VERCEL.md` bagian 5. Catatan jujur: state adalah satu
>    dokumen — bila dua instance server menulis di detik yang sama
>    persis, tulisan terakhir yang menang; aman untuk skala satu
>    restoran.
> 2. **Tombol Panggil Pelayan.** Di halaman pelanggan (saat sesi meja
>    aktif) kini ada tiga tombol: **🛎️ Panggil Pelayan**,
>    **➕ Minta Tambah Pesanan**, dan **🧾 Minta Tagihan**. Panggilan
>    masuk sebagai panel **🛎️ Panggilan Pelanggan** di tampilan Waiter
>    (lengkap dengan meja, jenis, dan jam), dan waiter menandainya
>    **Sudah Ditangani ✓**. Pelanggan melihat status "terkirim" di
>    halamannya; panggilan ganda untuk jenis yang sama tidak dibuat
>    dobel oleh server, dan token QR dicek di server (pelanggan hanya
>    bisa memanggil untuk mejanya sendiri). Panggilan "Minta Tagihan"
>    juga menandai meja berstatus *billing* seperti tombol lama.
> 3. **Status menu habis sekali ketuk.** Di **Admin → Menu** kini ada
>    tombol **Tandai Habis / Tersedia Lagi** di tiap produk — tanpa
>    membuka form edit. Menu yang ditandai habis **langsung hilang dari
>    halaman pelanggan** (tampilan staf tetap menampilkannya berlabel
>    Habis), dan server tetap menolak pesanan berisi menu habis sebagai
>    pengaman ganda.
>
> **Perubahan v1.2.2 — tab Deploy di Admin dihapus:**
> Atas permintaan pemilik, tab **🚀 Deploy** di panel Admin sudah dihapus
> (menu, halaman unduh file deploy, dan unduh backup JSON dari Admin tidak
> ada lagi). Tab Admin sekarang: Ringkasan, Pesanan, Menu, Meja & QR,
> Karyawan, Laporan, Pengaturan. File deploy di paket ini (Dockerfile,
> docker-compose.yml, nginx.conf, vercel.json, PANDUAN-VERCEL.md) tetap
> ada dan tetap dipakai seperti biasa — yang dihapus hanya tampilannya
> di Admin. Backup data sekarang cukup dengan menyalin file
> `data/db.json` dari server.
>
> **Perubahan v1.2.1 — QR langsung membuka web (URL path bersih, tanpa '#'):**
> Di v1.2.0 isi QR adalah `https://<domain>/#/pesan/<token>`; ternyata link
> ber-'#' itu dibaca sebagian aplikasi pemindai QR (mis. pemindai bawaan
> Xiaomi/MIUI) sebagai **teks biasa** — hanya ada tombol "Salin teks", tidak
> bisa langsung diketuk. Sejak **v1.2.1** isi QR adalah URL path bersih
> **`https://<domain-kamu>/pesan/<token>`** yang dikenali semua pemindai &
> kamera sebagai tautan web dan langsung membuka halaman pesan meja itu.
> Token kini dibaca dari path URL; QR cetakan lama format `#/pesan/…`
> tetap bisa dipakai (tetap diterima), tapi **cetak ulang tetap dianjurkan**
> supaya pelanggan bisa langsung membuka web dari pemindai apa pun.
>
> **Perubahan v1.2.0 — QR meja berisi LINK WEB lengkap (bukan nomor/token saja):**
> Di versi ≤1.1.1, gambar QR meja hanyalah pola hiasan yang dibuat dari hash
> token — dipindai kamera HP tidak menghasilkan link web yang bisa dibuka.
> Di v1.2.0 QR meja adalah **QR asli** (paket `qrcode.react`) yang isinya
> link lengkap **`https://<domain-kamu>/pesan/<token>`**: pelanggan
> memindai pakai kamera HP → muncul tautan → ketuk → halaman pemesanan
> mejanya langsung terbuka. Di **Admin → Meja & QR**, link lengkap itu kini
> tertulis di bawah QR, ada tombol **🔗 Salin Link**, dan tombol
> **⬇️ Unduh QR** mengunduh QR asli tersebut (SVG).
> **Wajib setelah deploy ulang dari v1.2.0:** unduh/cetak ulang SEMUA QR
> meja dari domain final kamu (mis. `pesen-aja.vercel.app`) — QR cetakan
> lama tidak berisi link web, dan QR yang dibuat saat membuka localhost
> akan berisi alamat localhost. QR pembayaran QRIS di Kasir tidak berubah:
> itu tetap pola simulasi sandbox, bukan QR pembayaran asli.
>
> **Perbaikan v1.1.1 — layar putih (`'ownKeys' on proxy … 'prototype'`):**
> Versi sebelumnya memakai Proxy bertarget *function* sebagai pengganti
> `actionFields`; saat React me-render `<input {...FIELDS.…}>`, browser
> melempar `TypeError: 'ownKeys' on proxy: trap result did not include
> 'prototype'` dan halaman menjadi putih total. Di v1.1.1 target Proxy
> diganti object kosong biasa (aman di-spread) dan ditambahkan penangkap
> error render, jadi error apa pun tidak lagi tampil sebagai layar putih.
> **Kalau situs Vercel-mu masih putih: ganti isi repo/folder deploy dengan
> paket v1.1.1 ini lalu deploy ulang** (push ke GitHub yang terhubung ke
> Vercel, atau `vercel --prod`) — perbaikan ada di kode frontend, jadi
> deploy lama tidak akan sembuh sendiri.

> **Status payment: masih SANDBOX.** QRIS di paket ini adalah simulasi
> (referensi diawali `QRIS-SBX-`), bukan gateway live dan tidak memindahkan
> uang beneran. Payment live menunggu verifikasi Xendit/Midtrans selesai —
> akun atas nama orang tua/penanggung jawab usaha (KTP + rekening atas nama
> yang sama). Lihat bagian **Status Payment** di bawah.

---

## 1. Cara menjalankan lokal

Syarat: **Node.js 18+** (disarankan 20/22) dan npm.

```bash
# 1. Ekstrak ZIP ini, masuk ke folder pesenaja/
cd pesenaja

# 2. Install dependency (satu kali)
npm install

# 3a. Mode pengembangan (hot reload) — frontend + server sekaligus
npm run dev
#     Frontend (Vite) : http://localhost:5173
#     Server (API)    : http://localhost:8787  (otomatis diteruskan dari Vite)

# 3b. ATAU mode produksi lokal
npm run build     # build frontend ke client/dist/
npm start         # server melayani API + frontend dari http://localhost:8787
```

Saat pertama dibuka, aplikasi akan mengisi katalog awal secara otomatis
(tombol/aksi *seed*): restoran, kategori, menu, Meja 1–12 beserta token QR,
dan karyawan contoh. Data tersimpan di `data/db.json` — hapus file itu bila
ingin mulai dari kosong lagi. (Bila env Supabase terisi, data tersimpan di
tabel `app_state` Supabase — kosongkan baris `pesenaja-main` di sana untuk
mulai dari kosong.)

### Login staf (PIN)

- Membuka `/` menampilkan layar **“Masuk Staf”**: masukkan PIN 6 digit.
  **PIN admin: `123456`** — masuk sebagai Admin/Owner, bebas berpindah
  tampilan (Waiter, KDS, Kasir, Admin).
- Staf lain masuk dengan PIN miliknya dan **terkunci di tampilan sesuai
  role-nya** (waiter → Pelayan, dapur → KDS, kasir → POS). Nama yang login
  otomatis tercatat sebagai aktor pada pesanan.
- Admin mengelola PIN di **Admin → Karyawan**: melihat PIN tiap karyawan,
  membuat **PIN acak baru** (PIN lama langsung tidak berlaku), dan karyawan
  baru otomatis dibuatkan PIN acak. Sampaikan PIN langsung ke orangnya —
  jangan lewat grup chat ramai.
- Sesi login tersimpan di perangkat (tombol **Keluar** untuk mengakhiri)
  dan gugur otomatis bila karyawan dinonaktifkan admin.
- PIN dicek **di server** dan tidak pernah dikirim lewat `getState`
  (hanya status *sudah punya PIN / belum*). Halaman pelanggan dari QR
  **tidak berubah** — tetap tanpa PIN.
- Catatan: `123456` gampang ditebak — perlakukan sebagai PIN awal admin,
  dan jaga kerahasiaannya seperti password.

### Mencoba alur pelanggan (QR meja)
1. Buka aplikasi staf di `/` → masuk **Admin → Meja & QR**. Di tiap kartu
   meja ada QR asli + link web lengkapnya (bentuknya
   `https://<domain-kamu>/pesan/<token>`). Klik **🔗 Salin Link** untuk
   menyalin link itu, atau pindai QR-nya langsung pakai kamera HP.
2. Buka tautan itu di tab/HP lain → kamu masuk **halaman pelanggan khusus
   meja tersebut** (lihat bagian Arsitektur di bawah).
3. Pesan **Nasi Goreng Spesial (Rp 35.000)** → totalnya harus
   **Rp 40.600** = 35.000 + pajak 11% (Rp 3.850) + service 5% (Rp 1.750).
   Ini contoh uji yang sama dengan uji end-to-end versi Muse.
4. Lanjutkan di KDS (Terima → Mulai Masak → Tandai Siap), Waiter (klaim →
   sajikan), lalu Kasir (bayar QRIS sandbox / Tunai) sampai struk tampil.

---

## 2. Struktur folder

```
pesenaja/
├── README.md                  ← file ini
├── package.json               ← script: dev / build / start
├── .env.example               ← template konfigurasi (salin jadi .env)
├── Dockerfile                 ← image produksi (Node 22)
├── docker-compose.yml         ← jalankan 1 perintah + volume data persisten
├── vercel.json                ← konfigurasi Vercel: build + rewrite /api & SPA
├── PANDUAN-VERCEL.md          ← panduan deploy ke Vercel langkah demi langkah
├── api/
│   └── index.js               ← pintu Serverless Function Vercel (→ server/handler.mjs)
├── nginx.conf                 ← contoh reverse proxy VPS + HTTPS (Certbot)
├── client/                    ← FRONTEND (React + Vite + TypeScript)
│   ├── index.html
│   ├── vite.config.ts         ← dev proxy /api → server :8787
│   └── src/
│       ├── App.tsx            ← semua layar: Pelanggan, Waiter, KDS, Kasir, Admin
│       ├── api.ts             ← klien REST: POST /api/<action>
│       ├── main.tsx           ← entry React + React Query
│       ├── theme.css          ← tema (hijau tua #0B3D2E, Plus Jakarta Sans)
│       └── assets/            ← foto menu (11 foto makanan/minuman)
├── server/                    ← BACKEND (Node.js, tanpa framework)
│   ├── index.mjs              ← server Node biasa (lokal/VPS/Docker): dengarkan PORT
│   ├── handler.mjs            ← handler HTTP bersama: /api/* + sajikan client/dist
│   ├── actions.mjs            ← logika bisnis: 27 action (lihat daftar di bawah)
│   └── db.mjs                 ← penyimpanan: file JSON (data/db.json) ATAU Supabase permanen (env SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
├── supabase/                  ← BACKEND ALTERNATIF PostgreSQL (proyek Supabase-mu)
│   ├── README.md
│   └── migrations/001–009.sql ← skema + grants + realtime + seed + policy add-on + tabel app_state (008) + HPP/label/ulasan (009)
└── data/                      ← data runtime (db.json dibuat otomatis, gitignored)
```

### Daftar action server (`POST /api/<action>`)
`getState`, `getCustomerState`, `seedCatalog`, `openSession`, `createOrder`,
`transitionOrder`, `payOrder`, `refundOrder`, `notifyWaiter`, `requestBill`,
`callWaiter`, `resolveServiceCall`, `submitReview`, `closeSession`, `upsertProduct`,
`setProductActive`, `setProductAvailable`, `upsertCategory`,
`deleteCategory`, `upsertTable`, `deleteTable`, `regenerateQr`,
`upsertEmployee`, `setEmployeeActive`, `staffLogin`, `generateStaffPin`,
`listStaffPins`, `updateSettings`.
Cek server hidup: `GET /api/health` (hasilnya kini juga memuat field
`storage`: `"supabase"` = penyimpanan permanen aktif, `"file"` = file lokal).

Aturan penting yang dijaga server (bukan cuma tampilan):
- Harga, variasi, add-on, diskon, pajak & service **dihitung ulang di server**
  dari katalog — harga kiriman client diabaikan.
- Diskon persen hanya berlaku untuk pesanan dari staf (bukan pelanggan QR).
- Transisi status hanya mengikuti alur:
  `pending → confirmed → preparing → ready → delivering → served → completed`,
  pembatalan (`cancelled`) wajib pakai alasan, dan `completed` hanya bila lunas.
- Pesanan `ready` yang diklaim waiter terkunci atas nama pengklaim itu.
- Sesi meja tidak bisa ditutup bila masih ada pesanan aktif / belum lunas.
- Login staf divalidasi server lewat `staffLogin` (PIN 6 digit milik
  karyawan aktif). `generateStaffPin` & `listStaffPins` hanya jalan dengan
  PIN admin yang valid — daftar PIN tidak pernah bocor lewat `getState`.

---

## 3. Arsitektur: pelanggan QR TERPISAH dari aplikasi staf

Sesuai keputusan desain PesenAja, ada **dua pintu masuk di satu domain**:

| Pintu | URL | Untuk siapa |
|---|---|---|
| Aplikasi staf | `/` | Waiter, Dapur (KDS), Kasir (POS), Admin/Owner |
| Halaman pelanggan | `https://<domain>/pesan/<token-QR-meja>` — inilah link lengkap isi QR meja (format lama `#/pesan/…` serta `?t=` / `?token=` / `?qr=`) | Pelanggan yang scan QR di meja |

- **Tanpa token → hanya aplikasi staf** yang tampil. **Dengan token → hanya
  halaman pelanggan** untuk meja pemilik token itu, tanpa navigasi staf.
- Token divalidasi di server lewat action `getCustomerState`: server hanya
  mengembalikan info restoran, menu, meja terkait, dan pesanan pada **sesi
  aktif meja itu saja** — tidak ada data staf / pesanan meja lain.
- Token tidak valid → halaman **“Kode QR Tidak Valid”**.
- Meja di halaman pelanggan **terkunci oleh token**: tidak ada pemilih meja
  manual dan tidak ada mode takeaway di halaman QR (takeaway dilayani Kasir).
- Ponsel kedua di meja yang sama otomatis melanjutkan sesi aktif yang sama.
- Token tiap meja bisa dibuat ulang dari **Admin → Meja & QR** (QR lama
  langsung tidak berlaku). QR yang dicetak **berisi link web lengkap ke
  domain final kamu** — domain diambil dari alamat yang sedang dibuka
  saat QR dibuat, jadi buat/cetak QR dari domain final (bukan localhost),
  dan kalau domain berubah, cetak ulang QR-nya.

---

## 4. Data awal (seed)

- **Restoran:** Restoran PesenAja — pajak **11%**, service charge **5%**.
- **Kategori (4):** Makanan, Minuman, Dessert, Snack.
- **Meja:** Meja 1–12, masing-masing dengan token QR unik.
- **Karyawan contoh:** Budi Santoso (waiter), Kasir Utama (cashier),
  Sari Wulandari (kitchen), Admin (admin). Semua langsung punya PIN login:
  Admin **`123456`**, staf lain PIN acak dari server (lihat di
  Admin → Karyawan setelah masuk sebagai admin).
- **Menu aplikasi (11 produk):** Nasi Goreng Spesial Rp 35.000 ·
  Ayam Bakar Madu Rp 42.000 · Mie Ayam Rp 30.000 · Soto Ayam Rp 32.000 ·
  Ayam Geprek Rp 28.000 · Rendang Sapi Rp 48.000 · Capcay Rp 30.000 ·
  Nasi Putih Telur Dadar Rp 18.000 · Es Teh Manis Rp 8.000 ·
  Es Jeruk Rp 10.000 · Pisang Goreng Rp 15.000.
  Sebagian produk punya variasi (mis. Nasi Goreng: Reguler / Jumbo +Rp 8.000)
  dan add-on — untuk Nasi Goreng Spesial: **Telur Mata Sapi Rp 3.000** dan
  **Kerupuk Tambahan Rp 1.000**.
- **Menu di seed SQL Supabase (`004_seed.sql`): 9 produk** sesuai PNG
  referensi awal. Bila kamu menjalankan jalur Supabase, samakan dulu harga
  Rendang Sapi di sana (di SQL tertulis Rp 45.000, di aplikasi Rp 48.000)
  dan tambahkan 2 produk lain bila ingin isinya identik dengan aplikasi.

Semua angka transaksi (pesanan, pembayaran, laporan Admin) mulai dari
**kosong** dan terisi dari pemakaian nyata — bukan data dummy.

---

## 5. Deploy

### Opsi A — VPS dengan Docker (disarankan untuk produksi)
Syarat: VPS (Ubuntu 22.04+), Docker + Docker Compose, domain (disarankan
untuk QR & HTTPS).

```bash
cp .env.example .env        # edit bila perlu (PORT, PAYMENT_MODE)
docker compose up -d --build
docker compose logs -f
```

Lalu pasang `nginx.conf` sebagai reverse proxy (ganti `server_name` dengan
domain kamu) dan aktifkan HTTPS: `sudo certbot --nginx -d domain-kamu.id`.
Data persisten tersimpan di volume Docker `pesenaja-data`.

### Opsi B — VPS / komputer kasir tanpa Docker
```bash
npm install
npm run build
npm start                   # http://localhost:8787 (atau PORT dari .env)
```
Jalankan di balik Nginx (lihat `nginx.conf`) atau process manager (pm2/systemd)
supaya tetap hidup setelah terminal ditutup / server restart.

### Opsi C — Vercel (full-stack satu domain)
Ikuti **`PANDUAN-VERCEL.md`** — langkah demi langkah lewat dashboard
(GitHub) atau Vercel CLI. Frontend dilayani statis dari `client/dist` dan
backend berjalan sebagai Serverless Function (`api/index.js` →
`server/handler.mjs`), jadi API + aplikasi staf + halaman QR pelanggan
jalan dalam **satu domain Vercel**. **Catatan data:** filesystem
serverless bersifat sementara — tanpa Supabase, `db.json` disimpan di
`/tmp` dan bisa hilang saat instance restart/redeploy (token QR berubah,
QR harus dicetak ulang). **Aktifkan penyimpanan permanen Supabase**
(PANDUAN-VERCEL bagian 5: jalankan migration 008 sekali + isi
`SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` di Environment Variables
Vercel) supaya data & token QR permanen dan jalur Vercel aman untuk
operasional harian.

### Checklist sebelum go-live
- [ ] Penyimpanan permanen aktif: `GET /api/health` menunjukkan
      `"storage":"supabase"` (atau kamu memang memilih VPS/Docker).
- [ ] Backup data: mode file → salin file `data/db.json` dari server;
      mode Supabase → data tersimpan di proyek Supabase (ekspor tabel
      `app_state` dari dashboard bila ingin salinan lokal). Isinya menu,
      meja + token QR, dan pengaturan yang sedang aktif.
- [ ] Buat ulang token QR bila pernah dibagikan untuk tes publik.
- [ ] `.env` asli **tidak** di-commit / tidak dibagikan; hanya `.env.example`.
- [ ] Payment masih **sandbox** sampai verifikasi live selesai (lihat bawah).
- [ ] Uji scan QR asli yang dicetak, dari HP pelanggan, di domain final —
      hasil pindai harus menampilkan link `https://<domain-final>/…`,
      bukan nomor/token saja.
- [ ] Catat domain final — domain berubah = QR harus dicetak ulang.

### Rollback
Simpan backup JSON + volume `pesenaja-data` sebelum update. Kembali ke versi
sebelumnya: `docker compose down`, pakai source versi lama,
`docker compose up -d --build`, restore volume bila perlu.

---

## 6. Status payment — SANDBOX

- Metode yang jalan sekarang: **Tunai** dan **QRIS sandbox (simulasi)**.
  Pembayaran dicatat server lengkap dengan referensi (`CASH-…` / `QRIS-SBX-…`),
  tapi **tidak ada uang beneran yang berpindah**.
- Gateway live (Xendit/Midtrans) **belum diputuskan & belum terverifikasi**.
  Verifikasi live mensyaratkan akun atas nama **orang tua / penanggung jawab
  usaha**: KTP pemegang akun + rekening bank atas nama yang sama (uang
  penjualan cair ke rekening itu). Checklist dokumennya sudah disiapkan
  terpisah (PDF checklist untuk orang tua).
- Setelah verifikasi disetujui: isi key live di `.env` **server saja**
  (`PAYMENT_MODE=live` + secret key gateway), lalu buat adapter webhook di
  server yang menandai pesanan `paid` **hanya** dari webhook terverifikasi
  signature — jangan pernah menandai lunas dari client.
- **Keamanan:** jangan kirim nomor KTP, OTP, PIN, atau password lewat chat;
  pengisian dokumen selalu langsung di situs resmi gateway.

---

## 7. Perbedaan jujur dari versi Muse

| Hal | Versi Muse | Paket standalone ini |
|---|---|---|
| Runtime | Server actions + DB bawaan platform Muse | Server Node mandiri (`server/`) + API REST `/api/<action>` |
| Database runtime | Database per-aplikasi Muse | File lokal `data/db.json` (1 server), ATAU mode Supabase permanen (state JSON di tabel `app_state`, migration 008) bila env Supabase diisi; skema PostgreSQL per-tabel setara di `supabase/migrations/` 001–009 |
| Sinkronisasi layar | Polling berkala (React Query) | Sama — polling berkala (React Query) |
| Payment | QRIS/Tunai sandbox | Sama — QRIS/Tunai sandbox |
| Kode layar (App.tsx) | Asli (sudah termasuk login PIN staf) | Sama — termasuk login PIN staf (admin 123456, PIN staf acak dari admin); hanya 2 penyesuaian: klien API diganti REST dan macro atribut form diganti proxy kosong |

Artinya: paket ini **benar-benar bisa dijalankan & di-deploy tanpa Muse**,
dengan perilaku aplikasi yang sama. Yang belum berubah di kedua versi:
payment live (menunggu verifikasi gateway atas nama orang tua).
