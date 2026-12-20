// PesenAja standalone — logika bisnis server.
// Port 1:1 dari server actions versi Muse (server/src/actions.ts):
// harga & total SELALU dihitung ulang di server dari katalog, transisi status
// divalidasi dengan daftar izin per status, pembayaran Tunai/QRIS bersifat
// SANDBOX sampai gateway live terhubung (lihat README — Status Payment).
// v1.3.0: + callWaiter/resolveServiceCall (tombol Panggil Pelayan di halaman
// pelanggan → notifikasi di Waiter) dan setProductAvailable (status menu
// habis sekali ketuk dari Admin).
// v1.4.0: + HPP/biaya modal per produk (costPrice, diatur Admin bersama
// nama & harga) + snapshot HPP di order item untuk laporan laba kotor,
// + label menu (tags: pedas/best-seller/vegetarian/dll), + submitReview
// (rating & ulasan pelanggan SETELAH pesanan lunas, 1 ulasan per pesanan,
// token QR dicek di server).
// v1.5.0: tema UI pelanggan "Rasa Nusantara" (murni tampilan di client) +
// tagline & deskripsi seed bernuansa cerita resep keluarga — hanya
// berlaku untuk database BARU; data live yang sudah ada tidak diubah.
// v1.6.0: tema UI pelanggan diganti "Merah Putih" ala referensi
// @interface_vault (murni tampilan di client, server tidak berubah).
// v1.6.1: perbaikan responsivitas & ketepatan visual halaman pelanggan
// di HP (murni tampilan di client, server tidak berubah).
// v1.7.0: halaman pelanggan di-porsi harfiah dari file desain HTML
// pemilik ("Choose Your Favorite Food", font Figtree, merah #a30b11) —
// desain tidak diubah; hanya gambar/data asli + fitur yang dimasukkan
// (murni tampilan di client, server tidak berubah).
// v1.7.1: umpan balik pemilik — foto menu dirapikan (cover + posisi
// eksplisit), seksi kedua berganti judul "Menu", tab nav Favorit →
// Progress (lacak status), dan akses fitur Beranda v1.6.1 dikembalikan
// (mulai sesi, Panggil Pelayan, ID/EN, label kartu) memakai pola
// desain (murni tampilan di client, server tidak berubah).
// v1.7.2: layar detail produk dipadatkan atas izin pemilik (hero +
// foto diperkecil, celah putih di bawah panel dibuang, bar aksi
// menempel permanen di dasar layar detail) — murni tampilan di
// client, server tidak berubah.
// v1.8.0: redesign penuh Hallmark (tema Dose, genre editorial) atas
// perintah pemilik — seluruh tampilan pelanggan + staf diganti
// sistemnya (token warna/font, ikon SVG, tanpa emoji); logika,
// API, dan database TIDAK berubah.
// v1.8.1: halaman pelanggan responsif di layar lebar — wadah tetap
// maks 480px di HP, tetapi dari 1024px melebar ke token --cx-wide
// (1120px, tetap di tengah), grid menu 3 kolom (4 kolom dari
// 1280px), layar detail dibatasi --cx-detail-wide (720px). Murni
// tampilan di client (customer.css + tokens.css), server tidak
// berubah.
// v1.10.0: 11 fitur pilihan pemilik + import gambar menu — pesan ulang,
// estimasi selesai (ETA dari antrean dapur), level pedas per item, tip
// pelayan (di luar pajak/service), mode gelap pelanggan (client), alarm
// + timer + urutan masak KDS, tanda stok menipis, peta meja waiter,
// grafik penjualan admin, dan foto menu unggahan sendiri (data URL
// terkompresi maks ~300KB, divalidasi server).
// v1.8.2: perbaikan halaman pelanggan tidak bisa di-scroll di
// Windows/desktop — overflow-x: clip dipindah dari html/body ke
// #root (base.css + theme.css) agar tidak merambat ke viewport dan
// mengunci roda mouse; tampilan HP tidak berubah. Murni tampilan
// di client, server tidak berubah.
import { loadDb, saveDb, uid } from "./db.mjs";

const settingsOut = (s) =>
  s == null
    ? null
    : {
        restaurantName: s.restaurantName,
        tagline: s.tagline,
        address: s.address,
        openTime: s.openTime,
        closeTime: s.closeTime,
        isOpen: !!s.isOpen,
        taxPercent: s.taxPercent,
        servicePercent: s.servicePercent,
        takeawayEnabled: !!s.takeawayEnabled,
        qrisEnabled: !!s.qrisEnabled,
        cashEnabled: !!s.cashEnabled,
      };

const productOut = (p) => ({
  id: p.id,
  categoryId: p.categoryId,
  name: p.name,
  description: p.description,
  price: p.price,
  costPrice: p.costPrice ?? 0,
  tags: p.tags ?? [],
  imageKey: p.imageKey ?? null,
  imageData: p.imageData ?? null,
  spicyOption: !!p.spicyOption,
  cookMinutes: p.cookMinutes ?? 10,
  lowStock: !!p.lowStock,
  lowStockBy: p.lowStockBy ?? null,
  lowStockAt: p.lowStockAt ?? null,
  isAvailable: !!p.isAvailable,
  isPopular: !!p.isPopular,
  isActive: !!p.isActive,
  variants: p.variants ?? [],
  addons: p.addons ?? [],
  soldCount: p.soldCount ?? 0,
});

const reviewOut = (r) => ({
  id: r.id, orderId: r.orderId, orderCode: r.orderCode ?? "",
  tableId: r.tableId ?? null, tableLabel: r.tableLabel ?? "",
  productId: r.productId ?? null, rating: r.rating, comment: r.comment ?? "",
  guestName: r.guestName ?? "", createdAt: r.createdAt,
});

const SPICY_LEVELS = ["tidak-pedas", "sedang", "pedas", "ekstra"];
const SPICY_LABELS = { "tidak-pedas": "Tidak Pedas", sedang: "Pedas Sedang", pedas: "Pedas", ekstra: "Ekstra Pedas" };
const ACTIVE_KITCHEN = ["pending", "confirmed", "preparing"];
// Estimasi selesai (menit) jujur sebagai perkiraan: waktu masak terlama
// item pesanan ini + antrean pesanan aktif yang masuk lebih dulu (tiap
// pesanan di depan dihitung waktu masak terlamanya, dibatasi agar tidak
// meledak). Status siap/diantar = 0; selesai/batal = null.
function etaMinutes(db, o) {
  if (["ready", "delivering", "served"].includes(o.status)) return 0;
  if (!ACTIVE_KITCHEN.includes(o.status)) return null;
  const cookOf = (ord) => Math.max(3, ...db.orderItems.filter((i) => i.orderId === ord.id).map((i) => i.cookMinutes ?? 10));
  const ahead = db.orders.filter((x) => x.id !== o.id && ACTIVE_KITCHEN.includes(x.status) && x.createdAt < o.createdAt);
  const queue = Math.min(45, ahead.reduce((sum, x) => sum + Math.min(15, cookOf(x)), 0));
  const elapsedMin = Math.floor((Date.now() - o.createdAt) / 60000);
  return Math.max(1, queue + cookOf(o) - elapsedMin);
}

function orderOut(db, o) {
  return {
    id: o.id,
    code: o.code,
    sessionId: o.sessionId ?? null,
    tableId: o.tableId ?? null,
    tableLabel: o.tableLabel,
    source: o.source,
    orderType: o.orderType,
    customerName: o.customerName,
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod ?? null,
    subtotal: o.subtotal,
    discount: o.discount,
    taxAmount: o.taxAmount,
    serviceAmount: o.serviceAmount,
    tipAmount: o.tipAmount ?? 0,
    etaMinutes: etaMinutes(db, o),
    total: o.total,
    note: o.note,
    cancelReason: o.cancelReason,
    claimedBy: o.claimedBy ?? null,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    paidAt: o.paidAt ?? null,
    items: db.orderItems
      .filter((i) => i.orderId === o.id)
      .map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.productName,
        unitPrice: i.unitPrice,
        qty: i.qty,
        variantName: i.variantName,
        unitCost: i.unitCost ?? 0,
        addons: i.addons ?? [],
        spicyLevel: i.spicyLevel ?? null,
        cookMinutes: i.cookMinutes ?? 10,
        note: i.note,
        lineTotal: i.lineTotal,
      })),
  };
}

/* ---------- Login staf berbasis PIN ----------
   Setiap karyawan masuk dengan PIN 6 digit miliknya sendiri. PIN staf dibuat
   acak oleh admin (generateStaffPin); PIN admin ditetapkan pemilik: 123456.
   PIN tidak pernah dikirim lewat getState — hanya status hasPin. Daftar PIN
   lengkap hanya bisa dibaca lewat listStaffPins dengan PIN admin. */
const ADMIN_PIN = "123456";

function randomPin(taken) {
  for (let i = 0; i < 200; i++) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    if (!taken.has(pin)) return pin;
  }
  throw new Error("Gagal membuat PIN unik — coba lagi.");
}

function takenPins(db, exceptId = null) {
  return new Set(
    db.employees
      .filter((e) => e.id !== exceptId)
      .map((e) => e.pin)
      .filter((p) => p != null && p !== ""),
  );
}

function requireAdmin(db, adminPin) {
  const admin = db.employees.find(
    (e) =>
      e.pin === adminPin &&
      e.isActive &&
      (e.role === "admin" || e.role === "owner"),
  );
  if (!admin) throw new Error("PIN admin tidak valid.");
  return admin;
}

// Migrasi lembut untuk db.json dari paket versi sebelumnya (belum ada PIN):
// admin/owner aktif yang belum punya PIN diberi PIN admin bawaan 123456,
// supaya tidak terkunci dari aplikasinya sendiri setelah upgrade.
function ensureAdminPin(db) {
  const admins = db.employees.filter(
    (e) => e.isActive && (e.role === "admin" || e.role === "owner"),
  );
  if (admins.length === 0 || admins.some((e) => e.pin)) return;
  if (takenPins(db).has(ADMIN_PIN)) return;
  admins[0].pin = ADMIN_PIN;
  saveDb();
}

function pushHistory(db, orderId, fromStatus, toStatus, actorRole, actorName, reason) {
  db.history.push({
    id: `his-${uid()}`,
    orderId,
    fromStatus: fromStatus ?? "",
    toStatus,
    actorRole: actorRole ?? "",
    actorName: actorName ?? "",
    reason: reason ?? "",
    createdAt: Date.now(),
  });
}

export const Actions = {
  // Seluruh state untuk aplikasi staf (Waiter, KDS, Kasir, Admin).
  async getState() {
    const db = loadDb();
    ensureAdminPin(db);
    const openByTable = new Map(
      db.sessions.filter((s) => s.status === "open").map((s) => [s.tableId, s.id]),
    );
    const codeById = new Map(db.orders.map((o) => [o.id, o.code]));
    const byCreatedDesc = (a, b) => b.createdAt - a.createdAt;
    return {
      seeded: db.settings != null,
      settings: settingsOut(db.settings),
      categories: [...db.categories]
        .sort((a, b) => a.sort - b.sort)
        .map((c) => ({ id: c.id, name: c.name, sort: c.sort })),
      products: [...db.products].sort((a, b) => a.name.localeCompare(b.name)).map(productOut),
      tables: [...db.tables]
        .sort((a, b) => a.label.localeCompare(b.label, "id", { numeric: true }))
        .map((t) => ({
          id: t.id, label: t.label, capacity: t.capacity, status: t.status,
          qrToken: t.qrToken, openSessionId: openByTable.get(t.id) ?? null,
        })),
      sessions: db.sessions
        .filter((s) => s.status === "open")
        .map((s) => ({ id: s.id, tableId: s.tableId, status: s.status, guestName: s.guestName, openedAt: s.openedAt })),
      orders: [...db.orders].sort(byCreatedDesc).slice(0, 300).map((o) => orderOut(db, o)),
      employees: [...db.employees]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((e) => ({
          id: e.id, name: e.name, role: e.role, isActive: !!e.isActive,
          hasPin: e.pin != null && e.pin !== "",
        })),
      payments: [...db.payments].sort(byCreatedDesc).slice(0, 100)
        .map((p) => ({
          id: p.id, orderId: p.orderId, orderCode: codeById.get(p.orderId) ?? "",
          method: p.method, amount: p.amount, status: p.status,
          reference: p.reference, createdAt: p.createdAt,
        })),
      history: [...db.history].sort(byCreatedDesc).slice(0, 100)
        .map((h) => ({ ...h, orderCode: codeById.get(h.orderId) ?? "" })),
      // Panggilan pelayan dari halaman pelanggan (tombol Panggil Pelayan):
      // yang masih menunggu ditangani tampil lebih dulu.
      reviews: [...(db.reviews ?? [])].sort(byCreatedDesc).slice(0, 100).map(reviewOut),
      serviceCalls: [...(db.serviceCalls ?? [])].sort(byCreatedDesc).slice(0, 50)
        .map((c) => ({
          id: c.id, tableId: c.tableId, tableLabel: c.tableLabel,
          sessionId: c.sessionId ?? null, type: c.type, status: c.status,
          guestName: c.guestName ?? "", createdAt: c.createdAt,
          handledBy: c.handledBy ?? null, handledAt: c.handledAt ?? null,
        })),
    };
  },

  // Halaman pelanggan: HANYA data meja pemilik token + menu + pesanan sesi
  // aktif meja itu. Token tidak valid → valid:false tanpa data staf apa pun.
  async getCustomerState({ qrToken } = {}) {
    const db = loadDb();
    const tbl = db.tables.find((t) => t.qrToken === qrToken);
    if (!tbl) {
      return { valid: false, settings: null, table: null, categories: [], products: [], orders: [], serviceCalls: [], reviews: [] };
    }
    const openSes = db.sessions.find((s) => s.tableId === tbl.id && s.status === "open");
    const ords = openSes
      ? db.orders.filter((o) => o.sessionId === openSes.id)
          .sort((a, b) => b.createdAt - a.createdAt).slice(0, 50)
      : [];
    return {
      valid: true,
      settings: settingsOut(db.settings),
      table: {
        id: tbl.id, label: tbl.label, capacity: tbl.capacity, status: tbl.status,
        openSessionId: openSes?.id ?? null,
      },
      categories: [...db.categories].sort((a, b) => a.sort - b.sort)
        .map((c) => ({ id: c.id, name: c.name, sort: c.sort })),
      products: [...db.products].sort((a, b) => a.name.localeCompare(b.name)).map(productOut),
      orders: ords.map((o) => orderOut(db, o)),
      // Panggilan pelayan milik meja ini saja (untuk status "pelayan
      // dipanggil" di halaman pelanggan) — bukan data meja lain.
      // Ulasan milik pesanan meja ini saja (untuk status "sudah diulas"
      // di halaman pelanggan) — bukan ulasan meja lain.
      reviews: [...(db.reviews ?? [])]
        .filter((r) => r.tableId === tbl.id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 50)
        .map(reviewOut),
      serviceCalls: [...(db.serviceCalls ?? [])]
        .filter((c) => c.tableId === tbl.id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 20)
        .map((c) => ({
          id: c.id, type: c.type, status: c.status, createdAt: c.createdAt,
          handledAt: c.handledAt ?? null,
        })),
    };
  },

  // Katalog awal persis versi Muse — hanya jalan bila database masih kosong.
  async seedCatalog() {
    const db = loadDb();
    if (db.settings) return { seeded: false };
    const now = Date.now();
    db.settings = {
      id: 1, restaurantName: "Restoran PesenAja",
      tagline: "Rasa Nusantara — Resep Keluarga, Dimasak dengan Cinta",
      address: "Jl. Kuliner Nusantara No. 12, Jakarta",
      openTime: "08:00", closeTime: "22:00", isOpen: 1,
      taxPercent: 11, servicePercent: 5,
      takeawayEnabled: 1, qrisEnabled: 1, cashEnabled: 1, updatedAt: now,
    };
    db.categories = [
      { id: "makanan", name: "Makanan", sort: 1 },
      { id: "minuman", name: "Minuman", sort: 2 },
      { id: "dessert", name: "Dessert", sort: 3 },
      { id: "snack", name: "Snack", sort: 4 },
    ];
    const stdAddons = [
      { name: "Telur Mata Sapi", price: 3000 },
      { name: "Kerupuk Tambahan", price: 1000 },
    ];
    // HPP bawaan seed ≈ 55–65% harga jual (contoh awal — pemilik bisa
    // mengubahnya kapan saja di Admin → Menu, sebaris dengan nama & harga).
    // tags = label menu untuk pelanggan: pedas / best-seller / vegetarian /
    // sehat / manis / segar (ditampilkan + bisa difilter di halaman QR).
    const COOK = { makanan: 12, minuman: 3, dessert: 5, snack: 6 };
    const P = (id, cat, name, desc, price, img, popular, variants, addons, costPrice = 0, tags = []) => ({
      id, categoryId: cat, name, description: desc, price, costPrice, tags, imageKey: img,
      imageData: null, spicyOption: tags.includes("pedas") ? 1 : 0,
      cookMinutes: COOK[cat] ?? 10, lowStock: 0, lowStockBy: null, lowStockAt: null,
      isAvailable: 1, isPopular: popular, isActive: 1, variants, addons,
      soldCount: 0, createdAt: now, updatedAt: now,
    });
    const V = (name, priceDelta) => ({ name, priceDelta });
    const A = (name, price) => ({ name, price });
    db.products = [
      P("nasi-goreng", "makanan", "Nasi Goreng Spesial", "Resep keluarga sejak dulu — nasi goreng kampung dengan telur, ayam, dan kerupuk, dibumbui kecap manis & bawang goreng.", 35000, "nasi-goreng", 1, [V("Reguler", 0), V("Jumbo", 8000)], stdAddons, 21000, ["best-seller"]),
      P("ayam-bakar", "makanan", "Ayam Bakar Madu", "Ayam bakar olesan madu dengan lalapan dan sambal — dibakar perlahan sampai harum, seperti bakar-bakar di halaman rumah.", 42000, "ayam-bakar", 1, [V("Paha", 0), V("Dada", 2000)], [A("Nasi Putih", 5000), A("Sambal Extra", 2000)], 25000, ["best-seller"]),
      P("mie-ayam", "makanan", "Mie Ayam", "Mie ayam bakso dengan pangsit goreng dan sawi — racikan kaldu ayam kampung ala rumahan.", 30000, "mie-ayam", 0, [V("Biasa", 0), V("Komplit Bakso", 7000)], [A("Pangsit Goreng", 4000), A("Bakso Sapi", 6000)], 18000, []),
      P("soto-ayam", "makanan", "Soto Ayam", "Soto ayam kuah kuning dengan suwiran ayam dan telur — kunyit & serai segar, menghangatkan seperti masakan ibu.", 32000, "soto-ayam", 0, [V("Reguler", 0)], [A("Nasi Putih", 5000), A("Perkedel", 4000)], 19000, ["sehat"]),
      P("rendang", "makanan", "Rendang Sapi", "Rendang sapi empuk kaya rempah khas Minang — dimasak perlahan berjam-jam sampai bumbu meresap.", 48000, "rendang", 1, [V("Reguler", 0)], [A("Nasi Putih", 5000)], 30000, ["best-seller"]),
      P("ayam-geprek", "makanan", "Ayam Geprek", "Ayam crispy digeprek dengan sambal korek pedas — sambalnya diulek dadakan setiap ada pesanan.", 28000, "ayam-geprek", 0, [V("Level 1", 0), V("Level 3", 0), V("Level 5", 0)], [A("Keju Mozzarella", 7000), A("Nasi Putih", 5000)], 16000, ["pedas"]),
      P("capcay", "makanan", "Capcay", "Tumisan sayur segar dengan ayam dan bakso — sayurnya dipotong segar setiap hari.", 30000, "capcay", 0, [V("Kuah", 0), V("Goreng", 0)], [A("Nasi Putih", 5000)], 17000, ["vegetarian", "sehat"]),
      P("nasi-putih", "makanan", "Nasi Putih Telur Dadar", "Nasi putih hangat dengan telur dadar sayur — sederhana dan akrab, seperti sarapan di rumah.", 18000, "nasi-putih", 0, [V("Reguler", 0)], stdAddons, 10000, ["vegetarian"]),
      P("es-teh", "minuman", "Es Teh Manis", "Teh manis dingin menyegarkan — diseduh pekat dari daun teh pilihan.", 8000, "es-teh", 1, [V("Reguler", 0), V("Jumbo", 3000)], [], 4000, ["best-seller", "segar"]),
      P("es-jeruk", "minuman", "Es Jeruk", "Jeruk peras asli dengan es batu — diperas dadakan, tanpa pengawet.", 10000, "es-jeruk", 0, [V("Reguler", 0), V("Jumbo", 4000)], [], 5000, ["segar"]),
      P("pisang-goreng", "snack", "Pisang Goreng", "Pisang goreng crispy tabur wijen — camilan sore khas warung kopi.", 15000, "pisang-goreng", 0, [V("Original", 0), V("Keju Susu", 5000)], [], 8000, ["manis"]),
    ];
    const caps = [2, 4, 4, 2, 4, 6, 2, 6, 4, 4, 8, 4];
    db.tables = caps.map((cap, i) => ({
      id: `meja-${i + 1}`, label: `Meja ${i + 1}`, capacity: cap, status: "available",
      qrToken: `PA-MEJA-${i + 1}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    }));
    // Karyawan contoh + PIN login: Admin memakai PIN yang ditetapkan pemilik
    // (123456); staf lain langsung dibuatkan PIN acak unik oleh server.
    const seedTaken = new Set([ADMIN_PIN]);
    const seedPin = (role) => {
      if (role === "admin" || role === "owner") return ADMIN_PIN;
      const pin = randomPin(seedTaken);
      seedTaken.add(pin);
      return pin;
    };
    db.employees = [
      { id: "emp-budi", name: "Budi Santoso", role: "waiter", isActive: 1, createdAt: now },
      { id: "emp-kasir", name: "Kasir Utama", role: "cashier", isActive: 1, createdAt: now },
      { id: "emp-sari", name: "Sari Wulandari", role: "kitchen", isActive: 1, createdAt: now },
      { id: "emp-admin", name: "Admin", role: "admin", isActive: 1, createdAt: now },
    ].map((e) => ({ ...e, pin: seedPin(e.role) }));
    saveDb();
    return { seeded: true };
  },

  async openSession({ tableId, qrToken, guestName } = {}) {
    const db = loadDb();
    const tbl = db.tables.find((t) => t.id === tableId);
    if (!tbl) throw new Error("Meja tidak ditemukan.");
    if (qrToken != null && qrToken !== tbl.qrToken) {
      throw new Error("Kode QR tidak valid untuk meja ini.");
    }
    const open = db.sessions.find((s) => s.tableId === tbl.id && s.status === "open");
    if (open) return { sessionId: open.id, tableLabel: tbl.label };
    const id = `ses-${uid()}`;
    db.sessions.push({ id, tableId: tbl.id, status: "open", guestName: guestName ?? "", openedAt: Date.now(), closedAt: null });
    tbl.status = "occupied";
    saveDb();
    return { sessionId: id, tableLabel: tbl.label };
  },

  async createOrder(args = {}) {
    const db = loadDb();
    const s = db.settings;
    if (!s) throw new Error("Restoran belum dikonfigurasi.");
    if (!s.isOpen && args.source === "customer") throw new Error("Restoran sedang tutup.");
    if (args.orderType === "takeaway" && !s.takeawayEnabled) throw new Error("Layanan takeaway sedang nonaktif.");
    if (!Array.isArray(args.items) || args.items.length < 1) throw new Error("Pesanan kosong.");
    let tableLabel = "Takeaway";
    let tableId = null;
    let sessionId = null;
    if (args.orderType === "dine_in") {
      if (!args.tableId) throw new Error("Pilih meja untuk dine-in.");
      const tbl = db.tables.find((t) => t.id === args.tableId);
      if (!tbl) throw new Error("Meja tidak ditemukan.");
      tableLabel = tbl.label;
      tableId = tbl.id;
      if (args.sessionId) {
        const ses = db.sessions.find((x) => x.id === args.sessionId);
        if (!ses || ses.status !== "open" || ses.tableId !== tbl.id) {
          throw new Error("Sesi meja tidak valid atau sudah ditutup.");
        }
        sessionId = ses.id;
      } else {
        let open = db.sessions.find((x) => x.tableId === tbl.id && x.status === "open");
        if (!open) {
          open = { id: `ses-${uid()}`, tableId: tbl.id, status: "open", guestName: args.customerName ?? "", openedAt: Date.now(), closedAt: null };
          db.sessions.push(open);
        }
        sessionId = open.id;
      }
      tbl.status = "occupied";
    }
    let subtotal = 0;
    const lines = [];
    for (const item of args.items) {
      const p = db.products.find((x) => x.id === item.productId);
      if (!p || !p.isActive) throw new Error("Ada produk yang tidak ditemukan.");
      if (!p.isAvailable) throw new Error(`"${p.name}" sedang habis / tidak tersedia.`);
      const qty = Math.max(1, Math.min(99, Math.trunc(item.qty) || 1));
      const variants = p.variants ?? [];
      const variant = item.variantName ? variants.find((v) => v.name === item.variantName) : variants[0];
      if (item.variantName && !variant) throw new Error(`Variasi tidak valid untuk "${p.name}".`);
      const chosen = [];
      for (const name of item.addonNames ?? []) {
        const found = (p.addons ?? []).find((a) => a.name === name);
        if (!found) throw new Error(`Add-on "${name}" tidak valid untuk "${p.name}".`);
        chosen.push(found);
      }
      const unit = p.price + (variant?.priceDelta ?? 0) + chosen.reduce((sum, a) => sum + a.price, 0);
      subtotal += unit * qty;
      let spicyLevel = null;
      if (item.spicyLevel != null && item.spicyLevel !== "") {
        if (!SPICY_LEVELS.includes(item.spicyLevel)) throw new Error(`Level pedas tidak valid untuk "${p.name}".`);
        if (!p.spicyOption && !(p.tags ?? []).includes("pedas")) throw new Error(`"${p.name}" tidak punya pilihan level pedas.`);
        spicyLevel = item.spicyLevel;
      }
      lines.push({ productId: p.id, productName: p.name, unitPrice: unit, unitCost: Math.max(0, Math.trunc(p.costPrice ?? 0)), qty, variantName: variant?.name ?? "", addons: chosen, spicyLevel, cookMinutes: Math.max(1, Math.min(120, Math.trunc(p.cookMinutes ?? 10))), note: item.note ?? "", lineTotal: unit * qty });
    }
    const discount = args.discountPercent && args.source !== "customer"
      ? Math.round((subtotal * Math.min(100, Math.max(0, args.discountPercent))) / 100) : 0;
    const taxable = subtotal - discount;
    const taxAmount = Math.round((taxable * s.taxPercent) / 100);
    const serviceAmount = Math.round((taxable * s.servicePercent) / 100);
    // Tip pelayan (v1.10.0): sukarela, masuk total bayar tetapi TIDAK
    // kena pajak/service dan tercatat terpisah (tipAmount).
    const tipAmount = Math.max(0, Math.min(500000, Math.trunc(args.tipAmount ?? 0) || 0));
    const total = taxable + taxAmount + serviceAmount + tipAmount;
    const now = new Date();
    const dayKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const todayCount = db.orders.filter((o) => o.code.includes(dayKey)).length;
    const code = `PA-${dayKey}-${String(todayCount + 1).padStart(3, "0")}`;
    const orderId = `ord-${uid()}`;
    const ts = Date.now();
    db.orders.push({
      id: orderId, code, sessionId, tableId, tableLabel,
      source: args.source, orderType: args.orderType,
      customerName: args.customerName ?? "", status: "pending",
      paymentStatus: "unpaid", paymentMethod: null,
      subtotal, discount, taxAmount, serviceAmount, tipAmount, total,
      note: args.note ?? "", cancelReason: "", claimedBy: null,
      createdAt: ts, updatedAt: ts, paidAt: null,
    });
    for (const line of lines) {
      db.orderItems.push({ id: `itm-${uid()}`, orderId, ...line });
      const p = db.products.find((x) => x.id === line.productId);
      if (p) p.soldCount = (p.soldCount ?? 0) + line.qty;
    }
    pushHistory(db, orderId, "", "pending", args.source, args.customerName ?? "", "");
    saveDb();
    return { orderId, code, total, tipAmount };
  },

  async transitionOrder({ orderId, toStatus, actorRole, actorName, reason } = {}) {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Pesanan tidak ditemukan.");
    const allowed = {
      pending: ["confirmed", "cancelled"],
      confirmed: ["preparing", "cancelled"],
      preparing: ["ready", "cancelled"],
      ready: ["delivering", "served"],
      delivering: ["served"],
      served: ["completed"],
      completed: [], cancelled: [],
    };
    if (!(allowed[order.status] ?? []).includes(toStatus)) {
      throw new Error(`Transisi status ${order.status} → ${toStatus} tidak diizinkan.`);
    }
    if (toStatus === "cancelled" && !reason?.trim()) throw new Error("Alasan pembatalan wajib diisi.");
    if (toStatus === "completed" && order.paymentStatus !== "paid") {
      throw new Error("Pesanan belum lunas — selesaikan pembayaran dulu.");
    }
    const from = order.status;
    if (toStatus === "delivering") {
      if (order.claimedBy && order.claimedBy !== (actorName ?? "")) {
        throw new Error(`Pesanan sudah diambil oleh ${order.claimedBy}.`);
      }
      order.claimedBy = actorName ?? "Waiter";
    }
    if (toStatus === "cancelled") order.cancelReason = reason ?? "";
    order.status = toStatus;
    order.updatedAt = Date.now();
    pushHistory(db, order.id, from, toStatus, actorRole, actorName, reason);
    saveDb();
    return { ok: true };
  },

  async payOrder({ orderId, method, cashReceived, actorName } = {}) {
    const db = loadDb();
    const s = db.settings;
    if (!s) throw new Error("Restoran belum dikonfigurasi.");
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Pesanan tidak ditemukan.");
    if (order.status === "cancelled") throw new Error("Pesanan sudah dibatalkan.");
    if (order.paymentStatus === "paid") throw new Error("Pesanan ini sudah lunas.");
    if (method === "qris" && !s.qrisEnabled) throw new Error("QRIS sedang nonaktif.");
    if (method === "tunai" && !s.cashEnabled) throw new Error("Pembayaran tunai sedang nonaktif.");
    let change = 0;
    if (method === "tunai") {
      if (cashReceived == null) throw new Error("Masukkan nominal uang yang diterima.");
      if (cashReceived < order.total) throw new Error("Uang yang diterima kurang dari total tagihan.");
      change = cashReceived - order.total;
    }
    const reference = method === "qris"
      ? `QRIS-SBX-${Date.now().toString(36).toUpperCase()}`
      : `CASH-${Date.now().toString(36).toUpperCase()}`;
    const ts = Date.now();
    db.payments.push({
      id: `pay-${uid()}`, orderId: order.id, method, amount: order.total,
      status: "success", reference, cashReceived: cashReceived ?? null,
      changeAmount: change, createdAt: ts,
    });
    order.paymentStatus = "paid";
    order.paymentMethod = method;
    order.paidAt = ts;
    order.updatedAt = ts;
    pushHistory(db, order.id, order.status, order.status, "payment", actorName,
      `Pembayaran ${String(method).toUpperCase()} berhasil (${reference}) — mode sandbox, bukan gateway live.`);
    saveDb();
    return { ok: true, change, reference };
  },

  async refundOrder({ orderId, actorName, reason } = {}) {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Pesanan tidak ditemukan.");
    if (order.paymentStatus !== "paid") throw new Error("Hanya pesanan lunas yang bisa di-refund.");
    const ts = Date.now();
    db.payments.push({
      id: `pay-${uid()}`, orderId: order.id, method: order.paymentMethod ?? "tunai",
      amount: -order.total, status: "refunded",
      reference: `RFND-${ts.toString(36).toUpperCase()}`, createdAt: ts,
    });
    order.paymentStatus = "refunded";
    order.updatedAt = ts;
    pushHistory(db, order.id, order.status, order.status, "payment", actorName, `Refund: ${reason ?? ""}`);
    saveDb();
    return { ok: true };
  },

  async notifyWaiter({ orderId, actorName } = {}) {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Pesanan tidak ditemukan.");
    if (order.status !== "ready") throw new Error("Pesanan belum siap diambil.");
    pushHistory(db, order.id, order.status, order.status, "kitchen-notify", actorName ?? "Dapur",
      "Dapur memanggil waiter: pesanan siap diambil.");
    saveDb();
    return { ok: true };
  },

  async requestBill({ tableId } = {}) {
    const db = loadDb();
    const tbl = db.tables.find((t) => t.id === tableId);
    if (tbl) tbl.status = "billing";
    saveDb();
    return { ok: true };
  },

  // Tombol "Panggil Pelayan" di halaman pelanggan (v1.3.0). Pelanggan hanya
  // bisa memanggil untuk meja pemilik token QR-nya sendiri (token dicek di
  // server, sama seperti openSession). Jenis panggilan:
  //   panggil → minta pelayan datang, bill → minta tagihan,
  //   tambah  → minta dibantu tambah pesanan.
  // Anti-spam: satu jenis panggilan yang masih "pending" untuk meja yang
  // sama tidak digandakan — panggilan yang ada dikembalikan apa adanya.
  async callWaiter({ qrToken, tableId, type, guestName } = {}) {
    const db = loadDb();
    const tbl = db.tables.find((t) => t.id === tableId);
    if (!tbl) throw new Error("Meja tidak ditemukan.");
    if (qrToken == null || qrToken !== tbl.qrToken) {
      throw new Error("Kode QR tidak valid untuk meja ini.");
    }
    const TYPES = ["panggil", "bill", "tambah"];
    if (!TYPES.includes(type)) throw new Error("Jenis panggilan tidak dikenal.");
    if (!Array.isArray(db.serviceCalls)) db.serviceCalls = [];
    const existing = db.serviceCalls.find(
      (c) => c.tableId === tbl.id && c.type === type && c.status === "pending",
    );
    if (existing) return { ok: true, callId: existing.id, alreadyCalled: true };
    const openSes = db.sessions.find((s) => s.tableId === tbl.id && s.status === "open");
    const call = {
      id: `call-${uid()}`,
      tableId: tbl.id,
      tableLabel: tbl.label,
      sessionId: openSes?.id ?? null,
      type,
      status: "pending",
      guestName: guestName ?? openSes?.guestName ?? "",
      createdAt: Date.now(),
      handledBy: null,
      handledAt: null,
    };
    db.serviceCalls.push(call);
    // Minta tagihan juga menandai meja "billing" (sama seperti requestBill),
    // supaya kasir ikut melihatnya di daftar meja.
    if (type === "bill" && openSes) tbl.status = "billing";
    saveDb();
    return { ok: true, callId: call.id, alreadyCalled: false };
  },

  // Waiter/staf menandai panggilan pelanggan selesai ditangani.
  async resolveServiceCall({ callId, actorName } = {}) {
    const db = loadDb();
    const call = (db.serviceCalls ?? []).find((c) => c.id === callId);
    if (!call) throw new Error("Panggilan tidak ditemukan.");
    if (call.status === "pending") {
      call.status = "done";
      call.handledBy = actorName ?? "Waiter";
      call.handledAt = Date.now();
      saveDb();
    }
    return { ok: true };
  },

  async closeSession({ sessionId } = {}) {
    const db = loadDb();
    const ses = db.sessions.find((s) => s.id === sessionId);
    if (!ses) throw new Error("Sesi tidak ditemukan.");
    if (ses.status === "closed") throw new Error("Sesi sudah ditutup.");
    const sessionOrders = db.orders.filter((o) => o.sessionId === ses.id);
    const active = sessionOrders.filter((o) => !["completed", "cancelled", "served"].includes(o.status));
    if (active.length > 0) throw new Error("Masih ada pesanan yang belum selesai disajikan.");
    const unpaid = sessionOrders.filter((o) => o.status !== "cancelled" && o.paymentStatus !== "paid");
    if (unpaid.length > 0) throw new Error("Masih ada tagihan yang belum dibayar.");
    for (const o of sessionOrders) {
      if (o.status === "served") { o.status = "completed"; o.updatedAt = Date.now(); }
    }
    ses.status = "closed";
    ses.closedAt = Date.now();
    const tbl = db.tables.find((t) => t.id === ses.tableId);
    if (tbl) tbl.status = "available";
    saveDb();
    return { ok: true };
  },

  async upsertProduct(args = {}) {
    const db = loadDb();
    const now = Date.now();
    // Import gambar sendiri (v1.10.0): data URL hasil kompres browser
    // (maks lebar 800px JPEG ~0.72). Server menolak bukan-gambar dan
    // yang terlalu besar agar app_state Supabase tidak membengkak.
    let imageData = null;
    if (args.imageData != null && args.imageData !== "") {
      const m = String(args.imageData).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) throw new Error("File gambar tidak valid. Unggah file JPG/PNG/WebP.");
      const bytes = Math.floor((m[2].length * 3) / 4);
      if (bytes > 320 * 1024) throw new Error("Gambar terlalu besar setelah dikompres (maks ±300KB). Pilih gambar lain.");
      imageData = String(args.imageData);
    }
    const fields = {
      categoryId: args.categoryId, name: args.name,
      description: args.description ?? "", price: args.price,
      costPrice: Math.max(0, Math.trunc(args.costPrice ?? 0)),
      tags: Array.isArray(args.tags) ? args.tags.filter((x) => typeof x === "string" && x).slice(0, 6) : [],
      imageKey: args.imageKey ?? null,
      imageData,
      spicyOption: args.spicyOption ? 1 : 0,
      cookMinutes: Math.max(1, Math.min(120, Math.trunc(args.cookMinutes ?? 10) || 10)),
      isAvailable: args.isAvailable ? 1 : 0, isPopular: args.isPopular ? 1 : 0,
      variants: args.variants ?? [], addons: args.addons ?? [], updatedAt: now,
    };
    if (args.id) {
      const p = db.products.find((x) => x.id === args.id);
      if (p) Object.assign(p, fields);
      saveDb();
      return { id: args.id };
    }
    const id = `prod-${uid()}`;
    db.products.push({ id, isActive: 1, soldCount: 0, createdAt: now, ...fields });
    saveDb();
    return { id };
  },

  async setProductActive({ id, isActive } = {}) {
    const db = loadDb();
    const p = db.products.find((x) => x.id === id);
    if (p) { p.isActive = isActive ? 1 : 0; p.updatedAt = Date.now(); }
    saveDb();
    return { ok: true };
  },

  // Status habis SEKALI KETUK (v1.3.0): admin menandai menu habis/tersedia
  // tanpa membuka form edit. Menu habis langsung hilang dari halaman
  // pelanggan, dan createOrder di server tetap menolaknya sebagai
  // pengaman ganda.
  async setProductAvailable({ id, isAvailable } = {}) {
    const db = loadDb();
    const p = db.products.find((x) => x.id === id);
    if (!p) throw new Error("Produk tidak ditemukan.");
    p.isAvailable = isAvailable ? 1 : 0;
    p.updatedAt = Date.now();
    saveDb();
    return { ok: true };
  },

  // Tanda "stok menipis" (v1.10.0) dari dapur/waiter: terlihat di Admin
  // Menu, admin bisa menandai habis atau membersihkan tandanya.
  async setLowStock({ id, lowStock, actorName } = {}) {
    const db = loadDb();
    const p = db.products.find((x) => x.id === id);
    if (!p) throw new Error("Produk tidak ditemukan.");
    p.lowStock = lowStock ? 1 : 0;
    p.lowStockBy = lowStock ? (actorName ?? "Staf") : null;
    p.lowStockAt = lowStock ? Date.now() : null;
    p.updatedAt = Date.now();
    saveDb();
    return { ok: true };
  },

  async upsertCategory(args = {}) {
    const db = loadDb();
    if (args.id) {
      const c = db.categories.find((x) => x.id === args.id);
      if (c) c.name = args.name;
      saveDb();
      return { id: args.id };
    }
    const id = `cat-${uid()}`;
    db.categories.push({ id, name: args.name, sort: db.categories.length + 1 });
    saveDb();
    return { id };
  },

  async deleteCategory({ id } = {}) {
    const db = loadDb();
    const used = db.products.filter((p) => p.categoryId === id);
    if (used.some((p) => p.isActive)) {
      throw new Error("Kategori masih dipakai produk aktif — nonaktifkan produknya dulu.");
    }
    db.categories = db.categories.filter((c) => c.id !== id);
    saveDb();
    return { ok: true };
  },

  async upsertTable(args = {}) {
    const db = loadDb();
    if (args.id) {
      const t = db.tables.find((x) => x.id === args.id);
      if (t) { t.label = args.label; t.capacity = args.capacity; }
      saveDb();
      return { id: args.id };
    }
    const id = `meja-${uid()}`;
    db.tables.push({
      id, label: args.label, capacity: args.capacity, status: "available",
      qrToken: `PA-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
    });
    saveDb();
    return { id };
  },

  async deleteTable({ id } = {}) {
    const db = loadDb();
    const open = db.sessions.some((s) => s.tableId === id && s.status === "open");
    if (open) throw new Error("Meja masih memiliki sesi aktif.");
    db.tables = db.tables.filter((t) => t.id !== id);
    saveDb();
    return { ok: true };
  },

  async regenerateQr({ id } = {}) {
    const db = loadDb();
    const token = `PA-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    const t = db.tables.find((x) => x.id === id);
    if (t) t.qrToken = token;
    saveDb();
    return { qrToken: token };
  },

  async upsertEmployee(args = {}) {
    const db = loadDb();
    if (args.id) {
      const e = db.employees.find((x) => x.id === args.id);
      if (e) { e.name = args.name; e.role = args.role; }
      saveDb();
      return { id: args.id };
    }
    const id = `emp-${uid()}`;
    db.employees.push({ id, name: args.name, role: args.role, isActive: 1, createdAt: Date.now() });
    saveDb();
    return { id };
  },

  async setEmployeeActive({ id, isActive } = {}) {
    const db = loadDb();
    const e = db.employees.find((x) => x.id === id);
    if (e) e.isActive = isActive ? 1 : 0;
    saveDb();
    return { ok: true };
  },

  // Login staf dengan PIN 6 digit: server mencocokkan PIN ke karyawan aktif
  // dan mengembalikan identitas + role-nya. PIN salah / nonaktif ditolak.
  async staffLogin({ pin } = {}) {
    const db = loadDb();
    ensureAdminPin(db);
    if (!/^\d{6}$/.test(String(pin ?? ""))) throw new Error("PIN harus 6 digit angka.");
    const emp = db.employees.find((e) => e.pin === pin);
    if (!emp) throw new Error("PIN tidak dikenali. Periksa lagi atau minta PIN baru ke admin.");
    if (!emp.isActive) throw new Error("Akun karyawan ini sudah nonaktif. Hubungi admin.");
    return { id: emp.id, name: emp.name, role: emp.role };
  },

  // Admin membuat PIN login acak 6 digit untuk seorang karyawan (PIN lama
  // langsung tidak berlaku). Memerlukan PIN admin yang valid.
  async generateStaffPin({ adminPin, employeeId } = {}) {
    const db = loadDb();
    ensureAdminPin(db);
    if (!/^\d{6}$/.test(String(adminPin ?? ""))) throw new Error("PIN admin tidak valid.");
    requireAdmin(db, adminPin);
    const target = db.employees.find((e) => e.id === employeeId);
    if (!target) throw new Error("Karyawan tidak ditemukan.");
    const pin = randomPin(takenPins(db));
    target.pin = pin;
    saveDb();
    return { pin };
  },

  // Admin membaca daftar PIN login semua karyawan (untuk disampaikan ke
  // staf). Memerlukan PIN admin yang valid; PIN tidak tersedia lewat getState.
  async listStaffPins({ adminPin } = {}) {
    const db = loadDb();
    ensureAdminPin(db);
    if (!/^\d{6}$/.test(String(adminPin ?? ""))) throw new Error("PIN admin tidak valid.");
    requireAdmin(db, adminPin);
    return {
      pins: [...db.employees]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((e) => ({
          employeeId: e.id,
          pin: e.pin && e.pin !== "" ? e.pin : null,
        })),
    };
  },

  // Rating & ulasan SETELAH BAYAR (v1.4.0). Hanya untuk pesanan yang
  // sudah LUNAS, token QR harus milik meja pesanan itu, rating 1–5,
  // dan satu pesanan hanya boleh diulas sekali (anti-spam di server).
  async submitReview({ qrToken, orderId, rating, comment, guestName } = {}) {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Pesanan tidak ditemukan.");
    const tbl = db.tables.find((x) => x.id === order.tableId);
    if (!tbl || qrToken == null || qrToken !== tbl.qrToken) {
      throw new Error("Kode QR tidak valid untuk pesanan ini.");
    }
    if (order.paymentStatus !== "paid") {
      throw new Error("Ulasan hanya bisa diberikan setelah pesanan dibayar lunas.");
    }
    const r = Math.trunc(rating);
    if (!(r >= 1 && r <= 5)) throw new Error("Rating harus antara 1 sampai 5 bintang.");
    if (!Array.isArray(db.reviews)) db.reviews = [];
    if (db.reviews.some((x) => x.orderId === order.id)) {
      throw new Error("Pesanan ini sudah diulas — terima kasih!");
    }
    const review = {
      id: `rev-${uid()}`, orderId: order.id, orderCode: order.code,
      tableId: tbl.id, tableLabel: tbl.label,
      rating: r, comment: String(comment ?? "").trim().slice(0, 500),
      guestName: guestName ?? order.customerName ?? "",
      createdAt: Date.now(),
    };
    db.reviews.push(review);
    saveDb();
    return { ok: true, reviewId: review.id };
  },

  async updateSettings(args = {}) {
    const db = loadDb();
    if (!db.settings) db.settings = { id: 1 };
    Object.assign(db.settings, {
      restaurantName: args.restaurantName, tagline: args.tagline, address: args.address,
      openTime: args.openTime, closeTime: args.closeTime,
      isOpen: args.isOpen ? 1 : 0, taxPercent: args.taxPercent, servicePercent: args.servicePercent,
      takeawayEnabled: args.takeawayEnabled ? 1 : 0,
      qrisEnabled: args.qrisEnabled ? 1 : 0, cashEnabled: args.cashEnabled ? 1 : 0,
      updatedAt: Date.now(),
    });
    saveDb();
    return { ok: true };
  },
};
