import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Area,
AreaChart,
CartesianGrid,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import { QRCodeSVG } from "qrcode.react";
import { api, type ApiResponse } from "./api";
import "./customer.css";
import imgNasiGoreng from "./assets/nasi-goreng.jpg";
import imgAyamBakar from "./assets/ayam-bakar.jpg";
import imgMieAyam from "./assets/mie-ayam.webp";
import imgSoto from "./assets/soto-ayam.jpg";
import imgRendang from "./assets/rendang.jpg";
import imgGeprek from "./assets/ayam-geprek.jpg";
import imgCapcay from "./assets/capcay.webp";
import imgNasiPutih from "./assets/nasi-putih.jpg";
import imgEsTeh from "./assets/es-teh.webp";
import imgEsJeruk from "./assets/es-jeruk.jpg";
import imgPisang from "./assets/pisang-goreng.jpg";

// Standalone: pengganti macro actionFields dari runtime Muse.
// Mengembalikan proxy rekursif yang aman di-spread ke atribut <input>
// (tidak menambahkan atribut apa pun — semua atribut diatur manual di JSX).
//
// PERBAIKAN v1.1.1 (layar putih di Vercel): target proxy TIDAK BOLEH berupa
// function. Object function punya properti own non-configurable
// ("prototype"/"arguments"/"caller"), sehingga trap ownKeys yang
// mengembalikan [] melanggar invariant Proxy dan browser melempar
//   TypeError: 'ownKeys' on proxy: trap result did not include 'prototype'
// saat React me-render spread {...FIELDS.…} — halaman pun putih total.
// Target sekarang object kosong biasa (tidak punya properti own
// non-configurable), jadi ownKeys [] sah, dan getOwnPropertyDescriptor
// mengembalikan undefined untuk properti yang memang tidak ada.
function makeFields(): any {
  return new Proxy(
    {},
    {
      get: (_t, p) => (p === "then" || typeof p === "symbol" ? undefined : makeFields()),
      ownKeys: () => [],
      getOwnPropertyDescriptor: () => undefined,
    },
  );
}
const FIELDS: any = makeFields();

type State = ApiResponse<typeof api, "getState">;
type CustomerState = ApiResponse<typeof api, "getCustomerState">;

/* ---------- Pemisahan halaman pelanggan (QR) ----------
   Halaman pelanggan TIDAK digabung ke aplikasi staf. Pelanggan masuk lewat
   tautan di domain yang sama dengan token QR meja: /pesan/<token>
   (format lama #/pesan/<token> dan ?t=<token> tetap diterima). Tanpa
   token, yang tampil hanya aplikasi staf. */
function readCustomerToken(): string | null {
  if (typeof window === "undefined") return null;
  const fromPath = window.location.pathname.match(/\/pesan\/([A-Za-z0-9-]+)/);
  if (fromPath?.[1]) return fromPath[1];
  const fromHash = window.location.hash.match(/pesan[/=]([A-Za-z0-9-]+)/);
  if (fromHash?.[1]) return fromHash[1];
  const params = new URLSearchParams(window.location.search);
  return params.get("t") ?? params.get("token") ?? params.get("qr");
}
function customerHash(token: string) {
  return `/pesan/${token}`;
}
/* Link web LENGKAP untuk pelanggan — inilah isi QR meja.
   Contoh: https://pesen-aja.vercel.app/pesan/PA-MEJA-1-XXXXXX
   Sejak v1.2.1 memakai URL PATH bersih TANPA tanda '#': link ber-'#'
   (https://domain/#/pesan/...) dibaca sebagian aplikasi pemindai QR
   (mis. pemindai bawaan Xiaomi/MIUI) sebagai TEKS biasa — hanya muncul
   tombol "Salin teks", tidak bisa langsung diketuk untuk membuka web.
   URL path bersih dikenali semua pemindai/kamera sebagai tautan web.
   Server mendukung path ini: rewrite /pesan/:token di vercel.json dan
   SPA fallback di server/handler.mjs; token dibaca dari pathname oleh
   readCustomerToken() (format hash lama tetap diterima).
   Domain diambil dari alamat yang sedang dibuka admin/staf, jadi QR
   WAJIB dibuat/dicetak ulang dari domain final: buka Admin dari domain
   final (mis. *.vercel.app), baru unduh/cetak QR-nya. QR yang dibuat
   saat membuka localhost akan berisi alamat localhost. */
function customerUrl(token: string) {
  if (typeof window === "undefined" || !window.location.origin) return `/pesan/${token}`;
  let base = window.location.pathname.replace(/index\.html$/, "");
  const idx = base.indexOf("/pesan/");
  if (idx >= 0) base = base.slice(0, idx + 1);
  if (!base.endsWith("/")) base += "/";
  return `${window.location.origin}${base}pesan/${token}`;
}
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
type Product = State["products"][number];
type Order = State["orders"][number];
type RestoTable = State["tables"][number];
type Role = "waiter" | "kitchen" | "cashier" | "admin";

/* ---------- Sesi login staf (PIN) ----------
   Staf masuk dengan PIN 6 digit miliknya (dibuat acak oleh admin). Sesi
   disimpan di perangkat ini (localStorage) supaya tidak perlu memasukkan PIN
   setiap kali membuka aplikasi; tombol Keluar menghapusnya. Role pada sesi
   menentukan tampilan yang terbuka: admin/owner bebas berpindah tampilan,
   role lain terkunci ke tampilannya sendiri. */
type StaffSession = { id: string; name: string; role: string; pin: string };
const SESSION_KEY = "pesenaja-staff-session";
function loadSession(): StaffSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StaffSession;
    if (!parsed.id || !parsed.name || !parsed.role || !parsed.pin) return null;
    return parsed;
  } catch {
    return null;
  }
}
function roleToView(role: string): Role {
  if (role === "waiter") return "waiter";
  if (role === "kitchen") return "kitchen";
  if (role === "cashier") return "cashier";
  return "admin";
}

const IMAGES: Record<string, string> = {
  "nasi-goreng": imgNasiGoreng,
  "ayam-bakar": imgAyamBakar,
  "mie-ayam": imgMieAyam,
  "soto-ayam": imgSoto,
  rendang: imgRendang,
  "ayam-geprek": imgGeprek,
  capcay: imgCapcay,
  "nasi-putih": imgNasiPutih,
  "es-teh": imgEsTeh,
  "es-jeruk": imgEsJeruk,
  "pisang-goreng": imgPisang,
};

export const rp = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;
const jam = (ts: number) =>
  new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const tgl = (ts: number) =>
  new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Menunggu Konfirmasi", cls: "bg-warn-soft text-warn-deep" },
  confirmed: { label: "Dikonfirmasi", cls: "bg-info-soft text-info-deep" },
  preparing: { label: "Sedang Disiapkan", cls: "bg-warn text-ink" },
  ready: { label: "Siap Diambil", cls: "bg-accent-soft text-accent-deep" },
  delivering: { label: "Dalam Pengantaran", cls: "bg-info text-on-board" },
  served: { label: "Disajikan", cls: "bg-accent text-accent-ink" },
  completed: { label: "Selesai", cls: "bg-paper-3 text-ink-2" },
  cancelled: { label: "Dibatalkan", cls: "bg-error-soft text-error" },
};

/* ---------- v1.4.0: Bahasa ganda ID/EN khusus halaman pelanggan ----------
   Pelanggan (termasuk tamu asing) bisa mengganti bahasa halaman QR lewat
   tombol ID | EN di bagian atas; pilihan tersimpan di perangkat pelanggan
   (localStorage). Aplikasi staf tetap Bahasa Indonesia. */
type Lang = "id" | "en";
const L: Record<string, { id: string; en: string }> = {
  welcome: { id: "Selamat Datang!", en: "Welcome!" },
  at: { id: "Di", en: "At" },
  open: { id: "Buka", en: "Open" },
  closed: { id: "Tutup", en: "Closed" },
  orderingFor: { id: "Anda memesan untuk", en: "You are ordering for" },
  fromQr: { id: "dari QR meja", en: "from the table QR code" },
  sessionActive: { id: "Sesi aktif", en: "Active session" },
  sessionNote: { id: "Pesanan tambahan masuk ke sesi yang sama.", en: "Additional orders join the same session." },
  connectedTo: { id: "Anda terhubung ke", en: "You are connected to" },
  viaQr: { id: "lewat QR meja. Masukkan nama (opsional), lalu mulai pesan. Pesanan langsung masuk ke dapur & kasir.", en: "via the table QR code. Enter your name (optional), then start ordering. Orders go straight to the kitchen & cashier." },
  yourName: { id: "Nama Anda (opsional)", en: "Your name (optional)" },
  startOrder: { id: "Mulai Pesan di", en: "Start Ordering at" },
  startShort: { id: "Mulai", en: "Start" },
  nameShort: { id: "Nama (opsional)", en: "Name (optional)" },
  cartShort: { id: "Keranjang", en: "Cart" },
  ordersShort: { id: "Pesanan", en: "Orders" },
  needHelp: { id: "Butuh bantuan pelayan?", en: "Need a waiter?" },
  sent: { id: "Terkirim", en: "Sent" },
  callSent: { id: "Panggilanmu sudah masuk ke pelayan. Mohon tunggu, pelayan sedang menuju mejamu.", en: "Your request reached our waiter. Please wait, they are on their way." },
  menu: { id: "Menu", en: "Menu" },
  myOrders: { id: "Pesanan Saya", en: "My Orders" },
  searchMenu: { id: "Cari", en: "Search" },
  headingLine1: { id: "Pilih Makanan", en: "Choose Your" },
  headingLine2Pre: { id: "Favoritmu", en: "Favorite Food" },
  filterLabel: { id: "Filter label menu", en: "Filter menu labels" },
  favorites: { id: "Favorit", en: "Favorites" },
  favTitle: { id: "Favorit", en: "Favorites" },
  favEmpty: { id: "Belum ada menu favorit. Ketuk ikon hati pada kartu menu untuk menyimpannya di sini.", en: "No favorite menu yet. Tap the heart icon on a menu card to save it here." },
  /* v1.7.1: tab nav kedua diganti Favorit → Progress (lacak status
     pesanan), atas perintah pemilik. */
  progressTitle: { id: "Progress", en: "Progress" },
  seeAll: { id: "Lihat Semua", en: "See All" },
  detailTab: { id: "Detail", en: "Details" },
  reviewsTab: { id: "Ulasan", en: "Reviews" },
  noReviews: { id: "Belum ada ulasan untuk menu ini. Ulasan dari pelanggan yang memesan menu ini akan muncul di sini.", en: "No reviews for this menu yet. Reviews from customers who ordered it will appear here." },
  seeMore: { id: "Lihat selengkapnya", en: "See more" },
  seeLess: { id: "Lihat lebih sedikit", en: "See less" },
  orderedTimes: { id: "dipesan", en: "ordered" },
  all: { id: "Semua", en: "All" },
  noMenu: { id: "Tidak ada menu yang cocok dengan pencarian Anda.", en: "No menu matches your search." },
  add: { id: "+ Tambah", en: "+ Add" },
  soldOut: { id: "Habis", en: "Sold out" },
  noOrders: { id: "Belum ada pesanan", en: "No orders yet" },
  noOrdersNote: { id: "Pesanan yang Anda buat di sesi ini akan muncul di sini untuk dilacak.", en: "Orders you place in this session will appear here for tracking." },
  viewCart: { id: "Lihat Keranjang →", en: "View Cart →" },
  items: { id: "item", en: "items" },
  trackTitle: { id: "Lacak Pesanan", en: "Track Order" },
  payNow: { id: "Bayar Sekarang", en: "Pay Now" },
  paidOk: { id: "✓ Pesanan Berhasil Dibayar", en: "✓ Order Paid Successfully" },
  via: { id: "via", en: "via" },
  total: { id: "Total", en: "Total" },
  noteLabel: { id: "Catatan", en: "Note" },
  cancelledBecause: { id: "Dibatalkan", en: "Cancelled" },
  giveReview: { id: "Beri Rating & Ulasan", en: "Rate & Review" },
  heroKicker: { id: "Rasa Nusantara, Resep Keluarga", en: "Nusantara Flavours, Family Recipes" },
  ourStory: { id: "Dari dapur keluarga kami", en: "From our family kitchen" },
  storyText: { id: "Setiap masakan dimasak perlahan dengan rempah segar pilihan, seperti masakan rumah untuk keluarga sendiri.", en: "Every dish is slow-cooked with fresh, hand-picked spices, like a home-cooked meal for our own family." },
  recipeFrom: { id: "Resep keluarga", en: "Family recipe" },
  popularTitle: { id: "Menu Populer", en: "Popular Food" },
  allMenu: { id: "Semua Menu", en: "All Menu" },
  /* v1.7.1: judul seksi kedua diganti "Terdekat" → "Menu" atas
     perintah pemilik (isi & geometri seksi tidak berubah). */
  nearestTitle: { id: "Menu", en: "Menu" },
  showLess: { id: "Tutup", en: "Show Less" },
  sortDefault: { id: "Bawaan", en: "Default" },
  sortLow: { id: "Harga: murah ke mahal", en: "Price: low to high" },
  sortHigh: { id: "Harga: mahal ke murah", en: "Price: high to low" },
  allTags: { id: "Semua Label", en: "All Labels" },
  cartTitle: { id: "Keranjang Saya", en: "My Cart" },
  cartEmpty: { id: "Keranjangmu kosong. Tambah makanan dari layar utama.", en: "Your cart is empty. Add food from the home screen." },
  addToCart: { id: "Tambah ke Keranjang", en: "Add to Cart" },
  checkoutBtn: { id: "Checkout", en: "Checkout" },
  myTable: { id: "Meja", en: "Table" },
  restaurant: { id: "Restoran", en: "Restaurant" },
  openHours: { id: "Jam Buka", en: "Opening Hours" },
  address: { id: "Alamat", en: "Address" },
  sessionLabel: { id: "Sesi Meja", en: "Table Session" },
  sessionInactive: { id: "Belum Mulai", en: "Not Started" },
  callTitle: { id: "Panggil Pelayan", en: "Call a Waiter" },
  paymentLabel: { id: "Pembayaran", en: "Payment" },
  serverNote: { id: "Total final dihitung ulang & divalidasi server dari katalog saat pesanan dibuat.", en: "The final total is recalculated & validated by the server from the catalog when the order is placed." },
  callNote: { id: "Pelayan kami siap membantu, seperti keluarga sendiri.", en: "Our waiters are happy to help, like family." },
  reviewed: { id: "Sudah diulas. Terima kasih!", en: "Reviewed. Thank you!" },
  status_pending: { id: "Pesananmu diterima, menunggu konfirmasi dapur.", en: "Your order was received, waiting for kitchen confirmation." },
  status_confirmed: { id: "Dikonfirmasi. Dapur akan segera menyiapkan pesananmu.", en: "Confirmed. The kitchen will prepare your order shortly." },
  status_preparing: { id: "Sedang dimasak. Pesananmu lagi disiapkan dapur.", en: "Being cooked. The kitchen is preparing your order." },
  status_ready: { id: "Siap! Pesananmu sudah matang dan siap diantar pelayan.", en: "Ready! Your order is cooked and ready to be served." },
  status_delivering: { id: "Sedang diantar. Pelayan lagi menuju mejamu.", en: "On its way. The waiter is bringing it to your table." },
  status_served: { id: "Sudah disajikan. Selamat menikmati!", en: "Served. Enjoy your meal!" },
  status_completed: { id: "Selesai. Terima kasih sudah makan di sini!", en: "Completed. Thank you for dining with us!" },
  status_cancelled: { id: "Pesanan ini dibatalkan.", en: "This order was cancelled." },
  reorder: { id: "Pesan Lagi", en: "Order Again" },
  reorderNote: { id: "Pesanan terakhirmu, satu ketuk masuk keranjang", en: "Your last order, one tap to cart" },
  eta: { id: "Estimasi selesai", en: "Estimated ready" },
  etaMin: { id: "menit lagi", en: "min to go" },
  etaNote: { id: "perkiraan dari antrean dapur", en: "estimate from the kitchen queue" },
  tipTitle: { id: "Tip untuk Pelayan (sukarela)", en: "Waiter Tip (optional)" },
  tipCustom: { id: "Nominal lain", en: "Custom amount" },
  spicyTitle: { id: "Level Pedas", en: "Spice Level" },
  darkMode: { id: "Mode gelap", en: "Dark mode" },
  lightMode: { id: "Mode terang", en: "Light mode" },
};
const tr = (lang: Lang, key: string) => L[key]?.[lang] ?? L[key]?.id ?? key;

/* Label menu (v1.4.0, fitur 9): tags produk dari Admin, tampil sebagai
   badge di kartu menu pelanggan + bisa diketuk untuk memfilter. */
/* v1.6.0: semua lencana label memakai bahasa merah/putih yang sama —
   Best Seller terisi merah penuh, label lain merah muda dengan teks
   merah pekat. Tidak ada warna aksen lain di halaman pelanggan. */
const TAG_META: Record<string, { id: string; en: string; icon: string }> = {
  pedas: { id: "Pedas", en: "Spicy", icon: "flame" },
  "best-seller": { id: "Best Seller", en: "Best Seller", icon: "star" },
  vegetarian: { id: "Vegetarian", en: "Vegetarian", icon: "sprout" },
  sehat: { id: "Sehat", en: "Healthy", icon: "leaf" },
  manis: { id: "Manis", en: "Sweet", icon: "cake" },
  segar: { id: "Segar", en: "Fresh", icon: "citrus" },
};
/* Catatan per item (v1.4.0, fitur 6): chip cepat di modal detail produk —
   level pedas & permintaan umum; chip menempel ke catatan bebas item. */
const NOTE_CHIPS: { id: string; en: string }[] = [
  { id: "Tidak pedas", en: "Not spicy" },
  { id: "Pedas sedang", en: "Medium spicy" },
  { id: "Pedas", en: "Spicy" },
  { id: "Ekstra pedas", en: "Extra spicy" },
  { id: "Tanpa bawang", en: "No onion" },
  { id: "Tanpa kacang", en: "No peanuts" },
  { id: "Tanpa MSG", en: "No MSG" },
  { id: "Sedikit gula", en: "Less sugar" },
  { id: "Tanpa es", en: "No ice" },
  { id: "Kuah dipisah", en: "Sauce on the side" },
];

/* Level pedas (v1.10.0 fitur 8): pilihan terstruktur di detail untuk
   menu yang ditandai bisa level pedas (spicyOption / label pedas);
   tersimpan di item pesanan dan tampil di KDS/waiter/struk. */
const SPICY_LEVELS: { id: string; labelId: string; labelEn: string }[] = [
  { id: "tidak-pedas", labelId: "Tidak Pedas", labelEn: "Not Spicy" },
  { id: "sedang", labelId: "Pedas Sedang", labelEn: "Medium" },
  { id: "pedas", labelId: "Pedas", labelEn: "Spicy" },
  { id: "ekstra", labelId: "Ekstra Pedas", labelEn: "Extra Spicy" },
];
const spicyLabel = (lvl?: string | null, lang: Lang = "id") =>
  SPICY_LEVELS.find((x) => x.id === lvl)?.[lang === "en" ? "labelEn" : "labelId"] ?? "";

/* Cetak struk printer thermal (v1.4.0, fitur 29): membuka jendela cetak
   berisi struk monospace selebar kertas thermal (58mm / 80mm) lalu
   memanggil dialog print browser. Printer thermal Bluetooth/USB yang
   sudah terpasang/di-pair di perangkat (sebagai printer sistem) tinggal
   dipilih di dialog itu — tanpa driver tambahan di aplikasi. */
function printThermalReceipt(order: Order, s: NonNullable<State["settings"]>, paper: "58" | "80" = "80") {
  const width = paper === "58" ? 32 : 42;
  const line = "-".repeat(width);
  const row = (a: string, b: string) => {
    const s2 = `${a} ${b}`;
    return s2.length <= width ? a + " ".repeat(width - a.length - b.length) + b : `${a}\n${" ".repeat(Math.max(0, width - b.length))}${b}`;
  };
  const ctr = (x: string) => " ".repeat(Math.max(0, Math.floor((width - x.length) / 2))) + x;
  const body = [
    ctr(s.restaurantName), ctr(s.address), line,
    `No : ${order.code}`, `Meja: ${order.tableLabel}`,
    `Waktu: ${new Date(order.createdAt).toLocaleString("id-ID")}`, line,
    ...order.items.flatMap((i) => [
      i.productName + (i.variantName ? ` (${i.variantName})` : ""),
      ...(i.addons.length ? [`  + ${i.addons.map((a) => a.name).join(", ")}`] : []),
      ...((i as any).spicyLevel ? [`  Level pedas: ${spicyLabel((i as any).spicyLevel)}`] : []),
      ...(i.note ? [`  * ${i.note}`] : []),
      row(`  ${i.qty} x ${rp(i.unitPrice)}`, rp(i.lineTotal)),
    ]),
    line,
    row("Subtotal", rp(order.subtotal)),
    ...(order.discount ? [row("Diskon", `-${rp(order.discount)}`)] : []),
    row(`Pajak (${s.taxPercent}%)`, rp(order.taxAmount)),
    row(`Service (${s.servicePercent}%)`, rp(order.serviceAmount)),
    ...((order as any).tipAmount ? [row("Tip Pelayan", rp((order as any).tipAmount))] : []),
    row("TOTAL", rp(order.total)),
    `Status: ${order.paymentStatus === "paid" ? `LUNAS (${(order.paymentMethod ?? "").toUpperCase()})` : "BELUM BAYAR"}`,
    line, ctr("Terima kasih sudah berkunjung!"), "",
  ].join("\n");
  const w = window.open("", "_blank", "width=420,height=640");
  if (!w) { toast("Popup cetak diblokir browser. Izinkan popup untuk mencetak struk.", false); return; }
  w.document.write(`<html><head><title>Struk ${order.code}</title><style>@page{size:${paper}mm auto;margin:2mm}body{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:${paper === "58" ? 11 : 12}px;margin:0}pre{white-space:pre-wrap;margin:0}</style></head><body><pre>${body.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre><script>window.onload=()=>{window.print();}<\/script></body></html>`);
  w.document.close();
}

/* Zoom foto menu (v1.4.0, fitur 9): lightbox layar penuh. */
function ImageZoomModal({ p, onClose }: { p: Product; onClose: () => void }) {
  const src = (p as any).imageData || (p.imageKey ? IMAGES[p.imageKey] : undefined);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-ink/90 p-4" role="dialog" aria-label={`Foto ${p.name}`} onClick={onClose}>
      {src ? <img src={src} alt={p.name} className="max-h-[78vh] w-auto max-w-full rounded-card object-contain" /> : <div className="flex h-64 w-64 items-center justify-center rounded-card bg-paper text-7xl font-bold text-accent-deep">{p.name.slice(0, 1)}</div>}
      <p className="mt-3 text-center text-lg font-bold text-on-board">{p.name}</p>
      <p className="tnum text-center font-display text-lg font-bold text-accent">{rp(p.price)}</p>
      <p className="mt-1 max-w-md text-center text-sm text-on-board-muted">{p.description}</p>
      <button className="mt-4 rounded-full bg-accent px-5 py-2 text-sm font-bold text-accent-ink" onClick={onClose}><AppIcon n="x" size={14} /> Tutup</button>
    </div>
  );
}

/* Jenis panggilan tombol "Panggil Pelayan" di halaman pelanggan (v1.3.0) */
const CALL_LABELS: Record<string, string> = {
  panggil: "Panggil Pelayan",
  bill: "Minta Tagihan",
  tambah: "Minta Tambahan Pesanan",
};
const CALL_ICONS: Record<string, string> = {
  panggil: "bell",
  bill: "receipt",
  tambah: "plus",
};

function useNow(stepMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(t);
  }, [stepMs]);
  return now;
}

function elapsed(from: number, now: number) {
  const s = Math.max(0, Math.floor((now - from) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/* ---------- Toast ---------- */
let toastFn: ((msg: string, ok?: boolean) => void) | null = null;
function toast(msg: string, ok = true) {
  toastFn?.(msg, ok);
}

/* ---------- Small UI ---------- */
function Chip({ status }: { status: string }) {
  const m = STATUS[status] ?? { label: status, cls: "bg-paper-2 text-ink-2" };
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${m.cls}`}>
      {m.label}
    </span>
  );
}

function PayChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    paid: "bg-accent text-accent-ink",
    unpaid: "bg-error-soft text-error border border-error",
    refunded: "bg-paper-3 text-muted",
  };
  const label = status === "paid" ? "Lunas" : status === "refunded" ? "Refund" : "Belum Bayar";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${map[status] ?? ""}`}>
      {label}
    </span>
  );
}

function Modal({
  title,
  onClose,
  children,
  wide,
  cust,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /* cust = tema Merah Putih pelanggan (v1.6.0) — hanya modal pelanggan
     yang memakainya; modal staf tampil seperti sebelumnya. */
  cust?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4" role="dialog" aria-label={title}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-card bg-surface shadow-xl sm:rounded-card ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <div className={`sticky top-0 flex items-center justify-between border-b bg-surface px-5 py-3 ${cust ? "border-rule" : "border-rule"}`}>
          <h3 className={cust ? "text-lg font-bold text-ink" : "text-base font-bold"}>{title}</h3>
          <button aria-label="Tutup" onClick={onClose} className={`rounded-full px-3 text-lg leading-none ${cust ? "bg-accent-soft font-bold text-accent-deep" : "bg-paper-2"}`}>×</button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/* QR MEJA ASLI (sejak v1.2.0) — QR beneran yang bisa dipindai kamera HP.
   Isinya BUKAN nomor/token saja, melainkan link web lengkap dari
   customerUrl(): https://<domain>/pesan/<token>. Pelanggan memindai
   dengan kamera biasa → muncul tautan → ketuk → halaman pemesanan meja
   itu langsung terbuka di browser.
   (Versi ≤1.1.1 memakai pola hiasan dari hash token yang TIDAK bisa
   dipindai sebagai link — itulah yang diganti di sini.)
   QRCodeSVG berasal dari paket "qrcode.react". Bungkus data-table-qr
   dipakai tombol "Unduh QR" untuk mengambil SVG ini. */
function TableQrCode({ token, size = 150 }: { token: string; size?: number }) {
  const url = customerUrl(token);
  return (
    <div data-table-qr={token} className="inline-block rounded-input bg-surface p-2" title={url}>
      <QRCodeSVG value={url} size={size} level="M" marginSize={2} bgColor="#ffffff" fgColor="#14201a" role="img" aria-label={`Kode QR ${url}`} />
    </div>
  );
}

/* Pola hiasan KHUSUS simulasi QRIS sandbox di Kasir — bukan QR meja dan
   bukan QR pembayaran asli, jadi memang tidak untuk dipindai. QR meja
   pelanggan memakai TableQrCode di atas. */
function QrPattern({ token, size = 120 }: { token: string; size?: number }) {
  const cells = useMemo(() => {
    let h = 2166136261;
    const out: boolean[] = [];
    for (let i = 0; i < 21 * 21; i++) {
      h ^= token.charCodeAt(i % token.length) + i;
      h = Math.imul(h, 16777619);
      out.push(((h >>> 9) & 1) === 1);
    }
    return out;
  }, [token]);
  const finder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
  const finderFill = (x: number, y: number) => {
    const lx = x > 13 ? x - 14 : x;
    const ly = y > 13 ? y - 14 : y;
    if (lx === 0 || lx === 6 || ly === 0 || ly === 6) return true;
    return lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
  };
  return (
    <svg width={size} height={size} viewBox="0 0 21 21" aria-label={`Kode QR ${token}`} className="rounded bg-surface">
      <rect width="21" height="21" className="qr-bg" />
      {cells.map((on, i) => {
        const x = i % 21;
        const y = Math.floor(i / 21);
        const fill = finder(x, y) ? finderFill(x, y) : on;
        return fill ? <rect key={i} x={x} y={y} width="1" height="1" className="qr-fg" /> : null;
      })}
    </svg>
  );
}

/* v1.7.1: titik fokus foto per imageKey untuk tampilan pelanggan.
   Kotak gambar desain ukurannya tetap; foto asli rasio campur diisi
   dengan object-fit: cover (customer.css) — foto potret ekstrem perlu
   posisi khusus agar subjeknya (mangkuk) yang tampil, bukan latarnya:
   mie-ayam (potret 3:4, mangkuk di paruh bawah) & nasi-goreng (potret
   2:3, mangkuk di tengah-bawah). Foto lain cukup tengah (50% 50%). */
const CX_IMG_POS: Record<string, string> = {
  "mie-ayam": "50% 68%",
  "nasi-goreng": "50% 55%",
};

function ProductImg({ p, className, cust }: { p: Product; className: string; cust?: boolean }) {
  const src = (p as any).imageData || (p.imageKey ? IMAGES[p.imageKey] : undefined);
  if (src)
    return (
      <img
        src={src}
        alt={p.name}
        className={className}
        loading="lazy"
        {...(cust ? { style: { objectPosition: CX_IMG_POS[p.imageKey!] ?? "50% 50%" } } : {})}
      />
    );
  /* Placeholder tanpa foto: varian pelanggan (cust) merah muda v1.6.0;
     tampilan staf memakai placeholder lama yang tidak berubah. */
  if (cust) {
    return (
      <div className={className} aria-label={p.name}>
        {p.name.slice(0, 1)}
      </div>
    );
  }
  return (
    <div className={`${className} flex items-center justify-center bg-paper-2 font-display text-3xl font-bold text-accent-deep`} aria-label={p.name}>
      {p.name.slice(0, 1)}
    </div>
  );
}

function downloadText(filename: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const btnGreen =
  "rounded-full bg-board px-5 py-2.5 text-sm font-bold text-on-board transition-colors hover:bg-board-2 disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed";
const btnGhost =
  "rounded-full border border-rule bg-surface px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-paper-2 disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed";
const btnDark =
  "rounded-full bg-accent px-5 py-2.5 text-sm font-extrabold text-accent-ink transition-colors hover:bg-gold-soft disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed";
const inputCls =
  "w-full rounded-input border border-rule bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent";
/* v1.6.0 MERAH PUTIH — gaya KHUSUS halaman pelanggan: tombol pil merah
   pekat + input putih membulat penuh. Komponen staf tidak memakai ini. */
const btnCust =
  "rounded-full bg-accent px-4 py-2 text-sm font-extrabold text-accent-ink transition-colors hover:bg-gold-soft disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed";
const btnCustGhost =
  "rounded-full border border-rule bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-paper-2 disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed";
const inputCust =
  "w-full rounded-full border border-rule bg-surface px-4 py-2.5 text-sm text-ink outline-none placeholder:text-muted focus:border-accent";

/* ---------- Cart model (shared customer + POS) ---------- */
type CartLine = {
  key: string;
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
  variantName: string;
  addonNames: string[];
  spicyLevel?: string;
  note: string;
};

function totals(lines: CartLine[], taxPct: number, servicePct: number, discountPct = 0, tip = 0) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const discount = Math.round((subtotal * discountPct) / 100);
  const taxable = subtotal - discount;
  const tax = Math.round((taxable * taxPct) / 100);
  const service = Math.round((taxable * servicePct) / 100);
  return { subtotal, discount, tax, service, tip, total: taxable + tax + service + tip };
}

/* ================= LOGIN STAF (PIN) ================= */
function StaffLogin({ restaurantName, onLogin }: { restaurantName?: string; onLogin: (s: StaffSession) => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const login = useMutation({
    mutationFn: (p: string) => api.staffLogin({ pin: p }),
    onSuccess: (res) => onLogin({ id: res.id, name: res.name, role: res.role, pin }),
    onError: (e) => setError(e instanceof Error ? e.message : "PIN tidak dikenali. Coba lagi."),
  });
  const submit = () => {
    if (!/^\d{6}$/.test(pin)) {
      setError("PIN harus 6 digit angka.");
      return;
    }
    setError("");
    login.mutate(pin);
  };
  return (
    <div className="mx-auto max-w-sm py-10">
      <div className="rounded-card border border-rule bg-surface p-6 shadow-card" style={{ borderTop: "6px solid var(--color-gold)" }}>
        <div className="text-center">
          <span className="mx-auto flex items-center justify-center text-accent-deep" aria-hidden><AppIcon n="lock" size={40} /></span>
          <h2 className="mt-3 text-xl font-bold">Masuk Staf</h2>
          {restaurantName && <p className="mt-1 text-sm font-bold text-ink">{restaurantName}</p>}
          <p className="mt-1 text-sm text-muted">
            Masukkan PIN 6 digit milikmu untuk membuka tampilan sesuai role-mu.
          </p>
        </div>
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="block text-sm font-bold" htmlFor="staff-pin">PIN Staf</label>
          <input
            id="staff-pin"
            {...FIELDS.staffLogin.pin}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            aria-describedby={error ? "staff-pin-error" : undefined}
            className={`${inputCls} tnum mt-1 text-center text-2xl font-bold tracking-[0.5em]`}
            placeholder="••••••"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          {error && (
            <p id="staff-pin-error" role="alert" className="mt-2 rounded-input bg-error-soft px-3 py-2 text-center text-[13px] font-medium text-error">
              {error}
            </p>
          )}
          <button className={`${btnGreen} mt-4 w-full !py-3 text-base`} type="submit" disabled={login.isPending || pin.length !== 6}>
            {login.isPending ? "Memeriksa PIN…" : "Masuk"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs leading-relaxed text-muted">
          Belum punya PIN atau lupa? Minta admin membuatkan PIN acak baru untukmu di menu Admin → Karyawan.
        </p>
      </div>
    </div>
  );
}

/* ================= APP SHELL ================= */
export function App() {
  const queryClient = useQueryClient();
  const [role, setRole] = useState<Role>("admin");
  const [session, setSession] = useState<StaffSession | null>(() => loadSession());
  const [custToken, setCustToken] = useState<string | null>(() => readCustomerToken());

  const loginStaff = (s: StaffSession) => {
    try {
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    } catch {
      /* penyimpanan tidak tersedia — sesi hanya berlaku selama halaman terbuka */
    }
    setSession(s);
    setRole(roleToView(s.role));
    toast(`Selamat datang, ${s.name}!`);
  };
  const logoutStaff = () => {
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      /* abaikan */
    }
    setSession(null);
    toast("Kamu sudah keluar. Sampai jumpa!");
  };

  useEffect(() => {
    const onNav = () => setCustToken(readCustomerToken());
    window.addEventListener("hashchange", onNav);
    window.addEventListener("popstate", onNav);
    return () => {
      window.removeEventListener("hashchange", onNav);
      window.removeEventListener("popstate", onNav);
    };
  }, []);
  const [toasts, setToasts] = useState<{ id: number; msg: string; ok: boolean }[]>([]);
  const seededRef = useRef(false);

  useEffect(() => {
    toastFn = (msg, ok = true) => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t, { id, msg, ok }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
    };
    return () => {
      toastFn = null;
    };
  }, []);

  const state = useQuery({
    queryKey: ["pesenaja-state"],
    queryFn: () => api.getState({}),
    refetchInterval: 4000,
    enabled: !custToken,
  });

  const seed = useMutation({
    mutationFn: () => api.seedCatalog({}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pesenaja-state"] }),
  });

  useEffect(() => {
    if (state.data && !state.data.seeded && !seededRef.current) {
      seededRef.current = true;
      seed.mutate();
    }
  }, [state.data, seed]);

  const data = state.data;

  // Sesi gugur otomatis bila karyawan dinonaktifkan atau dihapus admin.
  useEffect(() => {
    if (!session || !data?.seeded) return;
    const me = data.employees.find((e) => e.id === session.id);
    if (!me || !me.isActive) logoutStaff();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, session]);

  const canSwitch = session != null && (session.role === "admin" || session.role === "owner");
  const view: Role = session ? (canSwitch ? role : roleToView(session.role)) : role;
  const roles: { id: Role; label: string; icon: string }[] = [
    { id: "waiter", label: "Pelayan", icon: "bell" },
    { id: "kitchen", label: "Dapur (KDS)", icon: "flame" },
    { id: "cashier", label: "Kasir (POS)", icon: "receipt" },
    { id: "admin", label: "Admin", icon: "chart" },
  ];

  return (
    <div className="min-h-screen">
      <AppSprite />
      {!custToken && (
      <header className="sticky top-0 z-40 bg-board text-on-board shadow">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-2.5">
          <div className="flex items-center gap-2 pr-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gold text-board" aria-hidden><AppIcon n="utensils" size={20} /></span>
            <div className="leading-tight">
              <p className="font-display text-[17px] font-bold">PesenAja</p>
              <p className="hidden items-center text-[11px] text-on-board-muted sm:flex">
                {data?.settings ? (
                  <>
                    <span>{data.settings.restaurantName}</span>
                    <span className="ml-2 border-l border-on-board/30 pl-2">{data.settings.isOpen ? "Buka" : "Tutup"} {data.settings.openTime}-{data.settings.closeTime}</span>
                  </>
                ) : "Solusi Restoran Terintegrasi"}
              </p>
            </div>
          </div>
          {session && canSwitch && (
            <nav aria-label="Pilih tampilan peran" className="ml-auto flex flex-wrap gap-1.5">
              {roles.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setRole(r.id)}
                  aria-pressed={role === r.id}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${role === r.id ? "bg-accent text-accent-ink" : "bg-on-board/10 text-on-board hover:bg-on-board/20"}`}
                >
                  <AppIcon n={r.icon} size={15} /> {r.label}
                </button>
              ))}
            </nav>
          )}
          {session && (
            <div className={`flex items-center gap-2 ${canSwitch ? "" : "ml-auto"}`}>
              <span className="hidden items-center gap-1.5 rounded-full bg-on-board/10 px-3 py-1.5 text-[13px] font-bold sm:flex">
                <AppIcon n="user" size={15} /> {session.name}
                <span className="border-l border-on-board/30 pl-1.5 font-medium text-on-board-muted">{ROLE_LABEL[session.role] ?? session.role}</span>
              </span>
              <button
                onClick={logoutStaff}
                className="rounded-full bg-on-board/10 px-3 py-1.5 text-[13px] font-bold text-on-board hover:bg-on-board/20"
                aria-label={`Keluar dari akun ${session.name}`}
              >
                Keluar
              </button>
            </div>
          )}
        </div>
      </header>
      )}

      <main className="mx-auto max-w-7xl px-3 pb-24 pt-4 sm:px-4">
        {custToken ? (
          <CustomerGate token={custToken} />
        ) : state.isPending || (data && !data.seeded) ? (
          <div className="py-20 text-center text-muted">
            <p className="text-lg font-medium text-ink">Menyiapkan PesenAja…</p>
            <p className="mt-1 text-sm">Memuat menu, meja, dan pesanan dari server.</p>
          </div>
        ) : state.error || !data ? (
          <div className="py-20 text-center">
            <p className="font-medium text-error">Gagal memuat data dari server.</p>
            <button className={`${btnGreen} mt-3`} onClick={() => state.refetch()}>Coba Lagi</button>
          </div>
        ) : !session ? (
          <StaffLogin restaurantName={data.settings?.restaurantName} onLogin={loginStaff} />
        ) : (
          <>
            {view === "waiter" && <WaiterView data={data} actorName={session.name} />}
            {view === "kitchen" && <KitchenView data={data} actorName={session.name} />}
            {view === "cashier" && <CashierView data={data} actorName={session.name} />}
            {view === "admin" && <AdminView data={data} adminPin={session.pin} />}
          </>
        )}
      </main>

      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto w-full rounded-input px-4 py-2.5 text-center text-sm font-medium text-on-board shadow-lg ${t.ok ? "bg-board" : "bg-error"}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}

function useAction<TArgs, TRes>(
  fn: (args: TArgs) => Promise<TRes>,
  successMsg?: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pesenaja-state"] });
      if (successMsg) toast(successMsg);
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Terjadi kesalahan.", false),
  });
}

/* ================= GERBANG PELANGGAN (tautan QR bertoken) ================= */
function CustomerGate({ token }: { token: string }) {
  // v1.7.0: latar #f5f5f5 file desain menutupi seluruh halaman
  // pelanggan (body diwarnai selama gerbang pelanggan terbuka, lalu
  // dikembalikan).
  useEffect(() => {
    const prev = document.body.style.background;
    document.body.style.background = "var(--color-paper)";
    return () => {
      document.body.style.background = prev;
    };
  }, []);
  const q = useQuery({
    queryKey: ["customer-state", token],
    queryFn: () => api.getCustomerState({ qrToken: token }),
    refetchInterval: 4000,
  });
  const [preview] = useState(
    () =>
      typeof window !== "undefined" &&
      window.sessionStorage.getItem("pa-staff-preview") === "1",
  );
  // Mode gelap pelanggan (v1.10.0 fitur 13): pilihan perangkat ini,
  // hanya halaman pelanggan — staf tidak berubah.
  const [dark, setDark] = useState(() => { try { return window.localStorage.getItem("pa-cust-dark") === "1"; } catch { return false; } });
  const toggleDark = () => setDark((d) => { try { window.localStorage.setItem("pa-cust-dark", d ? "0" : "1"); } catch { /* abaikan */ } return !d; });
  const backToStaff = () => {
    window.sessionStorage.removeItem("pa-staff-preview");
    if (window.location.pathname.includes("/pesan/")) {
      // Dibuka lewat URL path bersih (/pesan/<token>): kembali ke root.
      window.location.href =
        window.location.origin + window.location.pathname.split("/pesan/")[0] + "/";
    } else {
      window.location.hash = "";
    }
  };
  return (
    <div className={`cx-gate${dark ? " cx-dark" : ""}`}>
      {/* v1.6.1: wadah pelanggan selebar HP — maks 480px di tengah,
          padding samping konsisten 16px (ala referensi). */}
      <div className="cx">
      {preview && (
        <div className="mb-3 mt-4 flex flex-wrap items-center gap-2 rounded-card bg-accent px-4 py-2.5 text-sm text-accent-ink">
          <span className="flex items-start gap-2">
            <AppIcon n="eye" size={18} />
            <span><strong>Pratinjau staf:</strong> ini halaman pelanggan yang terbuka saat QR
            meja dipindai. Terpisah dari aplikasi staf.</span>
          </span>
          <button
            className="ml-auto whitespace-nowrap rounded-full bg-surface px-3 py-1 text-[13px] font-bold text-accent-deep"
            onClick={backToStaff}
          >
            Kembali ke Aplikasi Staf
          </button>
        </div>
      )}
      {q.isPending ? (
        <div className="py-20 text-center text-muted">
          <p className="text-xl font-bold text-ink">Memuat menu…</p>
          <p className="mt-1 text-sm">Memvalidasi kode QR meja Anda.</p>
        </div>
      ) : q.error || !q.data ? (
        <div className="py-20 text-center">
          <p className="font-medium text-error">Gagal memuat halaman pemesanan.</p>
          <button className={`${btnCust} mt-3`} onClick={() => q.refetch()}>
            Coba Lagi
          </button>
        </div>
      ) : !q.data.valid || !q.data.table ? (
        <div className="mx-auto max-w-md py-16 text-center">
          <p className="flex justify-center text-error" aria-hidden><AppIcon n="ban" size={48} /></p>
          <h2 className="mt-3 text-xl font-bold text-ink">Kode QR Tidak Valid</h2>
          <p className="mt-2 text-sm text-muted">
            Token pada QR ini tidak dikenali. Mungkin QR meja sudah dibuat ulang oleh
            restoran. Silakan minta bantuan pelayan untuk mendapatkan QR yang terbaru.
          </p>
        </div>
      ) : !q.data.settings ? (
        <div className="py-20 text-center text-muted">
          <p className="text-lg font-bold text-ink">Restoran belum siap menerima pesanan.</p>
          <p className="mt-1 text-sm">Silakan hubungi staf restoran.</p>
        </div>
      ) : (
        <CustomerView data={q.data} token={token} dark={dark} onToggleDark={toggleDark} />
      )}
      </div>
    </div>
  );
}

/* =====================================================================
   v1.7.0 — Komponen pelanggan: PORSI HARFIAH file desain HTML pemilik
   ("Choose Your Favorite Food", ekspor Stitch; referensi tersimpan di
   .src/validate/design-reference-v170.html, gaya di customer.css).
   Struktur & elemen menyalin file itu apa adanya; yang diganti hanya
   gambar → foto/data menu asli, dan fitur aplikasi dimasukkan memakai
   pola elemen yang sudah ada di desain (lihat customer.css).
   Layar: menu (avatar+lonceng, judul, cari+filter, pil kategori,
   Popular Food, Nearest), Favorit, Keranjang, Profil/Meja (sesi, bahasa,
   panggil pelayan, pesanan saya + lacak status), dan Detail produk
   (panel merah raksasa ala desain). Modal keranjang/checkout lama
   digantikan layar Keranjang bawaan desain (.ci/.qc/.tot/.btn);
   modal pembayaran & ulasan tetap dipakai seperti v1.6.1.

   v1.7.1 (umpan balik pemilik): seksi "Nearest" berganti judul "Menu";
   tab nav kedua Favorit → Progress (isi: lacak status pesanan yang
   sama, blok CxOrderBlock); foto kartu/hero dirapikan (cover + posisi
   eksplisit, per foto di CX_IMG_POS); dan akses fitur v1.6.1 yang
   dulu di Beranda dikembalikan ke Beranda memakai pola desain —
   baris mulai sesi (kolom .search + tombol .atc), baris Panggil
   Pelayan (pil .chips), pil ID/EN di kepala, label menu sebagai teks
   merah kecil di tumpukan teks kartu. Layar Favorit dihapus; hati di
   kartu tetap penanda favorit lokal seperti desain.
   ===================================================================== */

/* Sprite ikon: path SVG yang sama persis dengan <defs> file desain. */
function CxSprite() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <defs>
        <symbol id="cx-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></symbol>
        <symbol id="cx-sl" viewBox="0 0 24 24"><path d="M4 8h8M18 8h2M4 16h2M12 16h8" /><circle cx="15" cy="8" r="2.4" /><circle cx="9" cy="16" r="2.4" /></symbol>
        <symbol id="cx-bell" viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0112 0v5l1.6 2H4.4zM10 21h4" /></symbol>
        <symbol id="cx-heart" viewBox="0 0 24 24"><path d="M12 20s-8-5-8-11a4.5 4.5 0 018-2.5A4.5 4.5 0 0120 9c0 6-8 11-8 11z" /></symbol>
        <symbol id="cx-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></symbol>
        <symbol id="cx-minus" viewBox="0 0 24 24"><path d="M5 12h14" /></symbol>
        <symbol id="cx-back" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></symbol>
        <symbol id="cx-dots" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></symbol>
        <symbol id="cx-home" viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z" /></symbol>
        {/* v1.7.1: ikon Progress (batang menaik) untuk tab nav kedua —
            digambar dengan gaya garis yang sama persis seperti ikon
            file desain (viewBox 24, stroke 2, ujung membulat). */}
        <symbol id="cx-prog" viewBox="0 0 24 24"><path d="M6 20v-6M12 20V5M18 20v-9" /></symbol>
        <symbol id="cx-receipt" viewBox="0 0 24 24"><path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z" /><path d="M9 8h6M9 12h6" /></symbol>
        <symbol id="cx-cart" viewBox="0 0 24 24"><path d="M3 4h2.5l2.2 11h10.3l2-8H6.5" /><circle cx="9" cy="19.5" r="1.4" /><circle cx="17" cy="19.5" r="1.4" /></symbol>
        <symbol id="cx-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7z" /></symbol>
        <symbol id="cx-check" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5" /></symbol>
        <symbol id="cx-grid" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></symbol>
        <symbol id="cx-food" viewBox="0 0 24 24"><path d="M7 3v18" /><path d="M4 3v5a3 3 0 0 0 6 0V3" /><path d="M17 3c-1.8 1.2-2.5 3.6-2.5 6 0 2.2 1 3.5 2.5 3.5V21" /></symbol>
        <symbol id="cx-drink" viewBox="0 0 24 24"><path d="M5 4h14l-1.6 16a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8z" /><path d="M5.6 10h12.8" /><path d="M14 4l2.5-2" /></symbol>
        <symbol id="cx-cake" viewBox="0 0 24 24"><path d="M4 21h16" /><path d="M5 21v-5h14v5" /><path d="M5 16c1.5 1.2 3 1.2 4.5 0 1.5 1.2 3 1.2 4.5 0 1.5 1.2 3.5 1.2 5 0" /><path d="M12 10V7" /><circle cx="12" cy="5" r="1.1" /></symbol>
        <symbol id="cx-snack" viewBox="0 0 24 24"><path d="M12 3l2.2 4.6L19 9l-3.6 3.4.9 5L12 15l-4.3 2.4.9-5L5 9l4.8-1.4z" /></symbol>
      </defs>
    </svg>
  );
}

function CxIcon({ n }: { n: string }) {
  return (
    <svg className="cx-i" aria-hidden>
      <use href={`#cx-${n}`} />
    </svg>
  );
}

/* v1.8.0 (Hallmark): ikon staf digambar sebagai SVG garis (bukan emoji),
   satu sprite bersama untuk Login/Waiter/KDS/Kasir/Admin. Gaya garis
   sama seperti sprite pelanggan: viewBox 24, stroke 2, ujung membulat. */
function AppSprite() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <defs>
        <symbol id="ai-lock" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></symbol>
        <symbol id="ai-utensils" viewBox="0 0 24 24"><path d="M7 3v18" /><path d="M4 3v5a3 3 0 0 0 6 0V3" /><path d="M17 3c-1.8 1.2-2.5 3.6-2.5 6 0 2.2 1 3.5 2.5 3.5V21" /></symbol>
        <symbol id="ai-bell" viewBox="0 0 24 24"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.6 2H4.4z" /><path d="M10 21h4" /></symbol>
        <symbol id="ai-flame" viewBox="0 0 24 24"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></symbol>
        <symbol id="ai-receipt" viewBox="0 0 24 24"><path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21z" /><path d="M9 8h6M9 12h6" /></symbol>
        <symbol id="ai-chart" viewBox="0 0 24 24"><path d="M3 20h18" /><path d="M6 20v-6M12 20V6M18 20v-9" /></symbol>
        <symbol id="ai-qr" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM18 18h3v3h-3zM21 14v.01M14 21v.01" /></symbol>
        <symbol id="ai-users" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 6.3M17.5 15.4c2 .7 3.4 2.1 4 4.6" /></symbol>
        <symbol id="ai-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5 5l2.1 2.1M16.9 16.9 19 19M19 5l-2.1 2.1M7.1 16.9 5 19" /></symbol>
        <symbol id="ai-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7z" /></symbol>
        <symbol id="ai-eye" viewBox="0 0 24 24"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></symbol>
        <symbol id="ai-ban" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M5.8 5.8l12.4 12.4" /></symbol>
        <symbol id="ai-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></symbol>
        <symbol id="ai-printer" viewBox="0 0 24 24"><path d="M7 8V3h10v5" /><rect x="3" y="8" width="18" height="8" rx="2" /><path d="M7 13h10v8H7z" /></symbol>
        <symbol id="ai-download" viewBox="0 0 24 24"><path d="M12 3v11M6.5 10 12 15.5 17.5 10" /><path d="M4 20h16" /></symbol>
        <symbol id="ai-link" viewBox="0 0 24 24"><path d="M10 14a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 0 0-7.1-7.1L11 5.9" /><path d="M14 10a5 5 0 0 0-7.1 0L4.5 12.4a5 5 0 0 0 7.1 7.1L13 18.1" /></symbol>
        <symbol id="ai-dice" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" /><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" /><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" /><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" /></symbol>
        <symbol id="ai-star" viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" /></symbol>
        <symbol id="ai-leaf" viewBox="0 0 24 24"><path d="M5 19C5 9 13 4 20 4c0 7-5 15-15 15z" /><path d="M5 19c3-6 7-10 11-12" /></symbol>
        <symbol id="ai-sprout" viewBox="0 0 24 24"><path d="M12 21v-8" /><path d="M12 13c0-3.5-2.5-5.5-6.5-5.5 0 4 2 6.5 6.5 6.5z" /><path d="M12 11c0-3 2-5 6-5 0 3.5-1.8 6-6 6z" /></symbol>
        <symbol id="ai-cake" viewBox="0 0 24 24"><path d="M4 21h16" /><path d="M5 21v-5h14v5" /><path d="M5 16c1.5 1.2 3 1.2 4.5 0 1.5 1.2 3 1.2 4.5 0 1.5 1.2 3.5 1.2 5 0" /><path d="M12 10V7" /><circle cx="12" cy="5" r="1.1" /></symbol>
        <symbol id="ai-citrus" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" /><path d="M12 5c0-1.6 1-2.6 3-3" /><path d="M12 13l4.5-4.5M12 13v6.5M12 13l-5.5 2.5M12 13L7.5 8.5" /></symbol>
        <symbol id="ai-check" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5" /></symbol>
        <symbol id="ai-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></symbol>
      </defs>
    </svg>
  );
}

function AppIcon({ n, size = 18 }: { n: string; size?: number }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <use href={`#ai-${n}`} />
    </svg>
  );
}

/* Label utama produk untuk kartu (v1.7.1): satu label pertama —
   Best Seller (dari isPopular/tag) didahulukan — ditampilkan sebagai
   teks merah kecil menyatu di baris kategori kartu, format yang sama
   persis seperti baris .ct di detail produk ("Makanan • Best Seller").
   Tanpa lencana, tanpa bentuk baru; baris teks kartu tidak bertambah
   sehingga geometri kartu tetap persis desain. */
function cxCardLabel(p: Product, lang: Lang): string {
  const name = (k: string) => (TAG_META[k] ? (lang === "en" ? TAG_META[k].en : TAG_META[k].id) : k);
  if (p.isPopular || p.tags?.includes("best-seller")) return name("best-seller");
  const first = (p.tags ?? [])[0];
  return first ? name(first) : "";
}

/* Kartu menu — elemen .card file desain apa adanya: hati di kanan atas
   kartu, foto, nama (b), kategori (small), baris harga + tombol tambah
   (.pr/.ad). Ketuk kartu membuka detail; tombol + menambah 1 porsi
   standar langsung ke keranjang (perilaku file desain). Menu habis:
   foto diredupkan + harga diganti label "Habis" + tombol + nonaktif —
   bahasa visual desain untuk keadaan nonaktif, tanpa elemen baru. */
/* Ikon tile kategori (desain 8): ditebak dari nama kategori. */
function cxCatIcon(name: string): string {
  const n = name.toLowerCase();
  if (/minum|drink|kopi|coffee|teh|jus/.test(n)) return "drink";
  if (/dessert|manis|cake|kue|puding/.test(n)) return "cake";
  if (/snack|camilan|goreng/.test(n)) return "snack";
  return "food";
}

function CxCard({
  p,
  lang,
  categoryName,
  isFav,
  canOrder,
  onToggleFav,
  onOpen,
  onQuickAdd,
}: {
  p: Product;
  lang: Lang;
  categoryName: string;
  isFav: boolean;
  canOrder: boolean;
  onToggleFav: () => void;
  onOpen: () => void;
  onQuickAdd: () => void;
}) {
  const soldOut = !p.isAvailable;
  return (
    <div
      className="cx-card"
      role="button"
      tabIndex={0}
      aria-label={p.name}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
    >
      <button
        className={`cx-hr${isFav ? " on" : ""}`}
        aria-pressed={isFav}
        aria-label={isFav ? `Hapus ${p.name} dari favorit` : `Simpan ${p.name} ke favorit`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFav();
        }}
      >
        <CxIcon n="heart" />
      </button>
      <ProductImg p={p} cust className={`cx-im${soldOut ? " cx-im-off" : ""}`} />
      <div className="cx-card-body">
      <span className="cx-badge">{cxCardLabel(p, lang) || categoryName}</span>
      <b>{p.name}</b>
      <small>{p.description || categoryName}</small>
      <div className="cx-pr">
        {soldOut ? (
          <b className="cx-off">{tr(lang, "soldOut")}</b>
        ) : (
          <b>{rp(p.price)}</b>
        )}
        <button
          className="cx-ad"
          disabled={soldOut || !canOrder}
          aria-label={`Tambah ${p.name} ke keranjang`}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAdd();
          }}
        >
          <CxIcon n="plus" />
        </button>
      </div>
      </div>
    </div>
  );
}

/* Nama langkah lacak status (pendek, agar muat di pil desain). */
const CX_STEPS: { id: string; en: string }[] = [
  { id: "Diterima", en: "Received" },
  { id: "Dikonfirmasi", en: "Confirmed" },
  { id: "Dimasak", en: "Cooking" },
  { id: "Siap", en: "Ready" },
  { id: "Diantar", en: "Delivering" },
  { id: "Disajikan", en: "Served" },
];

/* Blok satu pesanan di layar Profil/Meja (lacak status v1.4.0):
   permukaan & tipografi menyalin .li/.ds desain; kemajuan status
   ditampilkan sebagai pil desain (.cx-pills) yang terisi merah sampai
   langkah saat ini. Tombol bayar/ulasan memakai .btn desain. */
function CxOrderBlock({
  order,
  lang,
  reviewed,
  onPay,
  onReview,
  onReorder,
}: {
  order: Order;
  lang: Lang;
  reviewed: boolean;
  onPay: () => void;
  onReview: () => void;
  onReorder?: () => void;
}) {
  const stepIdx = TRACK_STEPS.indexOf(order.status);
  return (
    <article className="cx-ob">
      <div className="cx-ob-h">
        <b>#{order.code}</b>
        <span>{STATUS[order.status]?.label ?? order.status}</span>
      </div>
      <div className="cx-ob-it">
        <span>{order.tableLabel}</span>
        <span className="cx-v">{rp(order.total)}</span>
      </div>
      {order.items.map((i) => (
        <div className="cx-ob-it" key={i.id}>
          <span>
            {i.productName} ×{i.qty}
            {i.variantName ? ` (${i.variantName})` : ""}
            {i.addons.length > 0 ? ` + ${i.addons.map((a) => a.name).join(", ")}` : ""}
            {(i as any).spicyLevel ? ` · ${spicyLabel((i as any).spicyLevel, lang)}` : ""}
          </span>
          <span>{rp(i.lineTotal)}</span>
        </div>
      ))}
      {order.note && (
        <p className="cx-ds cx-mt">
          {tr(lang, "noteLabel")}: {order.note}
        </p>
      )}
      {order.status === "cancelled" ? (
        <p className="cx-ds cx-mt">
          {tr(lang, "cancelledBecause")}: {order.cancelReason}
        </p>
      ) : (
        <>
          <p className="cx-ds cx-mt">
            {tr(lang, `status_${order.status}`)}
          </p>
          <p className="cx-ds">
            {jam(order.createdAt)}, {tgl(order.createdAt)}
          </p>
          {(order as any).etaMinutes != null && (order as any).etaMinutes > 0 && (
            <p className="cx-eta" role="status">
              {tr(lang, "eta")}: <b>±{(order as any).etaMinutes} {tr(lang, "etaMin")}</b>
              <span> ({tr(lang, "etaNote")})</span>
            </p>
          )}
          <div className="cx-pills cx-mt">
            {CX_STEPS.map((st, i) => (
              <span key={st.en} className={i <= stepIdx || order.status === "completed" ? "on" : ""}>
                {lang === "en" ? st.en : st.id}
              </span>
            ))}
          </div>
        </>
      )}
      <div className="cx-ob-it">
        <span>{tr(lang, "paymentLabel")}</span>
        <span className="cx-v">
          {order.paymentStatus === "paid"
            ? "Lunas"
            : order.paymentStatus === "refunded"
              ? "Refund"
              : "Belum Bayar"}
        </span>
      </div>
      {order.paymentStatus === "paid" && (
        <p className="cx-ds cx-mt">
          {tr(lang, "paidOk")}
          {order.paymentMethod ? ` ${tr(lang, "via")} ${order.paymentMethod.toUpperCase()}` : ""}
        </p>
      )}
      {(order as any).tipAmount > 0 && (
        <div className="cx-ob-it">
          <span>{tr(lang, "tipTitle")}</span>
          <span className="cx-v">{rp((order as any).tipAmount)}</span>
        </div>
      )}
      {order.paymentStatus === "unpaid" && order.status !== "cancelled" && (
        <button className="cx-btn" onClick={onPay}>
          {tr(lang, "payNow")}
        </button>
      )}
      {onReorder && order.status !== "cancelled" && (
        <button className="cx-btn cx-btn-ghost" onClick={onReorder}>
          {tr(lang, "reorder")}
        </button>
      )}
      {order.paymentStatus === "paid" &&
        order.status !== "cancelled" &&
        (reviewed ? (
          <p className="cx-ds cx-mt">
            {tr(lang, "reviewed")}
          </p>
        ) : (
          <button className="cx-btn" onClick={onReview}>
            {tr(lang, "giveReview")}
          </button>
        ))}
    </article>
  );
}

/* Baris tombol Panggil Pelayan — pil .chips file desain apa adanya
   (panggil / tambah / bill; keadaan sudah terkirim = pil terisi + ✓,
   nonaktif selama panggilan sejenis masih menunggu — anti-dobel di
   server + daftar pendingCalls). Dipakai di Beranda (v1.7.1:
   dikembalikan seperti v1.6.1) dan tetap di layar Profil/Meja. */
function CxCallRow({
  lang,
  pendingCalls,
  busy,
  onCall,
}: {
  lang: Lang;
  pendingCalls: any[];
  busy: boolean;
  onCall: (type: string) => void;
}) {
  return (
    <>
      <div className="cx-chips" role="group" aria-label={tr(lang, "callTitle")}>
        {["panggil", "tambah", "bill"].map((type) => {
          const sent = pendingCalls.some((c: any) => c.type === type);
          return (
            <button
              key={type}
              className={sent ? "on" : ""}
              disabled={sent || busy}
              onClick={() => onCall(type)}
            >
              {sent ? <CxIcon n="check" /> : <CxIcon n={CALL_ICONS[type] ?? "bell"} />}
              {CALL_LABELS[type]}
            </button>
          );
        })}
      </div>
      {pendingCalls.length > 0 && (
        <p className="cx-em">
          {tr(lang, "callSent")} ({pendingCalls.map((c: any) => `${CALL_LABELS[c.type] ?? c.type}, ${jam(c.createdAt)}`).join("; ")})
        </p>
      )}
    </>
  );
}

/* Detail produk — layar .p2 file desain apa adanya: panel merah raksasa
   (.hero) berisi foto besar (ketuk = zoom, fitur lama), tombol kembali
   bulat putih, tombol titik-tiga = favorit (perilaku file desain), lalu
   nama + harga merah (.tr), kategori + label (.ct), tab pil Detail |
   Ulasan (.tabs), deskripsi "See more." (.ds) / ulasan (.rv), dan kaki
   berisi stepper (.qty) + Add to Cart (.atc). Varian, tambahan, dan
   catatan per item tinggal di tab Detail sebagai pil desain (.cx-pills)
   + kolom catatan berpola .search — pola elemen desain, bukan gaya baru. */
function CxDetail({
  product,
  lang,
  categoryName,
  reviews,
  isFav,
  onToggleFav,
  onClose,
  onZoom,
  onAdd,
}: {
  product: Product;
  lang: Lang;
  categoryName: string;
  reviews: { id: string; rating: number; comment: string; guestName: string; createdAt: number }[];
  isFav: boolean;
  onToggleFav: () => void;
  onClose: () => void;
  onZoom: () => void;
  onAdd: (line: CartLine) => void;
}) {
  const [variant, setVariant] = useState(product.variants[0]?.name ?? "");
  const [addons, setAddons] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const canSpicy = !!(product as any).spicyOption || (product.tags ?? []).includes("pedas");
  const [spicy, setSpicy] = useState("sedang");
  const [dtab, setDtab] = useState<"detail" | "ulasan">("detail");
  const [descOpen, setDescOpen] = useState(false);
  const v = product.variants.find((x) => x.name === variant);
  const unit =
    product.price +
    (v?.priceDelta ?? 0) +
    product.addons.filter((a) => addons.includes(a.name)).reduce((s, a) => s + a.price, 0);
  const soldOut = !product.isAvailable;
  const en = lang === "en";
  const desc = product.description ?? "";
  const descLong = desc.length > 130;
  const tagText = (product.tags ?? [])
    .map((tg) => (TAG_META[tg] ? (en ? TAG_META[tg].en : TAG_META[tg].id) : tg))
    .filter(Boolean);
  const ctItems = [categoryName, ...(product.isPopular ? ["Best Seller"] : []), ...tagText]
    .filter((x, i, a) => x && a.indexOf(x) === i);
  return (
    <div className="cx-detail" role="dialog" aria-label={product.name}>
      <div className="cx-hero">
        <button className="cx-back" onClick={onClose} aria-label={en ? "Back" : "Kembali"}>
          <CxIcon n="back" />
        </button>
        <button
          className="cx-dots"
          onClick={onToggleFav}
          aria-pressed={isFav}
          aria-label={en ? "Favorite" : "Favorit"}
        >
          <CxIcon n="dots" />
        </button>
        <button className="cx-hb" onClick={onZoom} aria-label={en ? `Enlarge photo of ${product.name}` : `Perbesar foto ${product.name}`}>
          <ProductImg p={product} cust className={soldOut ? "cx-hb-off" : ""} />
        </button>
      </div>
      <div className="cx-info">
        <div className="cx-tr">
          <h2>{product.name}</h2>
          <span>{rp(unit)}</span>
        </div>
        <div className="cx-ct">{ctItems.map((x) => (<span key={x}>{x}</span>))}</div>
        <div className="cx-tabs" role="tablist" aria-label="Detail produk">
          <button role="tab" aria-selected={dtab === "detail"} className={dtab === "detail" ? "on" : ""} onClick={() => setDtab("detail")}>
            {tr(lang, "detailTab")}
          </button>
          <button role="tab" aria-selected={dtab === "ulasan"} className={dtab === "ulasan" ? "on" : ""} onClick={() => setDtab("ulasan")}>
            {tr(lang, "reviewsTab")}
            {reviews.length > 0 ? ` (${reviews.length})` : ""}
          </button>
        </div>
        {dtab === "detail" ? (
          <>
            <p className="cx-ds">
              {descOpen || !descLong ? desc : `${desc.slice(0, 130)}.. `}
              {descLong && (
                <button onClick={() => setDescOpen((x) => !x)}>
                  {descOpen ? `${tr(lang, "seeLess")}.` : `${tr(lang, "seeMore")}.`}
                </button>
              )}
            </p>
            {product.variants.length > 0 && (
              <div className="cx-sec">
                <h3>{en ? "Variants" : "Pilihan Variasi"}</h3>
                <div className="cx-pills">
                  {product.variants.map((x) => (
                    <button key={x.name} className={variant === x.name ? "on" : ""} aria-pressed={variant === x.name} onClick={() => setVariant(x.name)}>
                      {x.name}
                      {x.priceDelta ? <span className="cx-pp">+{rp(x.priceDelta)}</span> : null}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {product.addons.length > 0 && (
              <div className="cx-sec">
                <h3>{en ? "Add-ons" : "Pilihan Tambahan"}</h3>
                <div className="cx-pills">
                  {product.addons.map((a) => {
                    const on = addons.includes(a.name);
                    return (
                      <button
                        key={a.name}
                        className={on ? "on" : ""}
                        aria-pressed={on}
                        onClick={() => setAddons((prev) => (on ? prev.filter((n) => n !== a.name) : [...prev, a.name]))}
                      >
                        {a.name}
                        <span className="cx-pp">+{rp(a.price)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {canSpicy && (
              <div className="cx-sec">
                <h3>{tr(lang, "spicyTitle")}</h3>
                <div className="cx-pills" role="radiogroup" aria-label={tr(lang, "spicyTitle")}>
                  {SPICY_LEVELS.map((x) => (
                    <button key={x.id} role="radio" aria-checked={spicy === x.id} className={spicy === x.id ? "on" : ""} onClick={() => setSpicy(x.id)}>
                      {en ? x.labelEn : x.labelId}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="cx-sec">
              <h3>{en ? "Quick Notes" : "Catatan Cepat"}</h3>
              <div className="cx-pills">
                {NOTE_CHIPS.filter((c) => !canSpicy || !["Tidak pedas", "Pedas sedang", "Pedas", "Ekstra pedas"].includes(c.id)).map((c) => {
                  const label = en ? c.en : c.id;
                  const active = note.split(", ").includes(c.id);
                  return (
                    <button
                      key={c.id}
                      aria-pressed={active}
                      className={active ? "on" : ""}
                      onClick={() =>
                        setNote((prev) => {
                          const parts = prev.split(", ").filter(Boolean);
                          return parts.includes(c.id)
                            ? parts.filter((x) => x !== c.id).join(", ")
                            : [...parts, c.id].join(", ");
                        })
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="cx-sec">
              <label className="cx-search cx-field" style={{ marginBottom: 0 }}>
                <input
                  {...FIELDS.createOrder.items.note}
                  placeholder={en ? "Special note, e.g. no onion" : "Catatan khusus, cth: tanpa bawang"}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  aria-label={en ? "Special note" : "Catatan khusus"}
                />
              </label>
            </div>
          </>
        ) : reviews.length === 0 ? (
          <p className="cx-em">{tr(lang, "noReviews")}</p>
        ) : (
          reviews.map((r) => (
            <div className="cx-rv" key={r.id}>
              <b>{r.guestName || (en ? "Customer" : "Pelanggan")}</b>
              <i aria-label={`${r.rating} dari 5 bintang`}>
                {"★".repeat(r.rating)}
                {"☆".repeat(5 - r.rating)}
              </i>
              <p>{r.comment || "—"}</p>
            </div>
          ))
        )}
      </div>
      <div className="cx-ft">
        <div className="cx-qty">
          <button aria-label="Kurangi jumlah" disabled={soldOut} onClick={() => setQty((q) => Math.max(1, q - 1))}>
            <CxIcon n="minus" />
          </button>
          <span aria-label="Jumlah">{qty}</span>
          <button aria-label="Tambah jumlah" disabled={soldOut} onClick={() => setQty((q) => Math.min(99, q + 1))}>
            <CxIcon n="plus" />
          </button>
        </div>
        <button
          className="cx-atc"
          disabled={soldOut}
          onClick={() =>
            onAdd({
              key: `${product.id}|${variant}|${addons.slice().sort().join(",")}|${canSpicy ? spicy : ""}|${note}`,
              productId: product.id,
              name: product.name,
              unitPrice: unit,
              qty,
              variantName: variant,
              addonNames: addons,
              spicyLevel: canSpicy ? spicy : undefined,
              note,
            })
          }
        >
          {soldOut ? tr(lang, "soldOut") : tr(lang, "addToCart")}
        </button>
      </div>
    </div>
  );
}

/* ================= CUSTOMER ================= */
function CustomerView({ data, token, dark, onToggleDark }: { data: CustomerState; token: string; dark?: boolean; onToggleDark?: () => void }) {
  const s = data.settings;
  const table = data.table;
  const tableId = table?.id ?? "";
  const [sessionId, setSessionId] = useState<string | null>(null);

  // Lanjutkan sesi aktif meja ini (ponsel kedua di meja yang sama / pelanggan kembali).
  useEffect(() => {
    if (table?.openSessionId && table.openSessionId !== sessionId) {
      setSessionId(table.openSessionId);
    }
  }, [table?.openSessionId, sessionId]);
  const [guestName, setGuestName] = useState("");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("semua");
  const [detail, setDetail] = useState<Product | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderNote, setOrderNote] = useState("");
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  // Tiga layar: Beranda (menu), Progress, Keranjang. v1.9.0 atas
  // perintah Maulana: bar navigasi bawah + Profil dihapus total;
  // keranjang jadi pil melayang kecil di bawah menu (hanya bila ada
  // isi), Progress jadi chip kecil di atas menu (hanya bila ada
  // pesanan). Data dimuat ulang berkala oleh query induk (refetch
  // 4 dtk) sehingga lacak status otomatis segar.
  const [tab, setTab] = useState<"home" | "prog" | "cart">("home");
  // Bahasa pelanggan (ID/EN): bawaan selalu Bahasa Indonesia; pilihan
  // tersimpan hanya ditulis saat pelanggan sendiri mengetuk tombolnya.
  const [lang, setLang] = useState<Lang>(() => { try { return window.localStorage.getItem("pa-cust-lang") === "en" ? "en" : "id"; } catch { return "id"; } });
  const changeLang = (l: Lang) => { setLang(l); try { window.localStorage.setItem("pa-cust-lang", l); } catch { /* abaikan */ } };
  const [zoomProduct, setZoomProduct] = useState<Product | null>(null);
  const [reviewOrder, setReviewOrder] = useState<Order | null>(null);
  const [tagFilter, setTagFilter] = useState<string>("semua");
  // Favorit lokal pelanggan (ikon hati di kartu): murni perangkat ini.
  const [favs, setFavs] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(window.localStorage.getItem("pa-cust-favs") ?? "[]") as string[]); } catch { return new Set(); }
  });
  const toggleFav = (id: string) =>
    setFavs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      try { window.localStorage.setItem("pa-cust-favs", JSON.stringify([...next])); } catch { /* abaikan */ }
      return next;
    });
  const toggleFavToast = (p: Product) => {
    const was = favs.has(p.id);
    toggleFav(p.id);
    toast(was ? (lang === "en" ? "Removed from favorites" : "Dihapus dari favorit") : (lang === "en" ? "Added to favorites" : "Ditambahkan ke favorit"));
  };
  // Menu dropdown pada tombol filter desain: urutan harga (dari file
  // desain) + filter label aplikasi — tombol yang sama, pola menu yang
  // sama persis dengan desain.
  const [menuOpen, setMenuOpen] = useState(false);
  const [sort, setSort] = useState(0);
  const srRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (srRef.current && !srRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, [menuOpen]);
  // "See All" desain: baris ↔ grid membungkus, per seksi.
  const [gridPop, setGridPop] = useState(false);
  const [gridNear, setGridNear] = useState(false);
  const submitReview = useAction((a: Parameters<typeof api.submitReview>[0]) => api.submitReview(a));
  const reviewedOrderIds = new Set(((data as any).reviews ?? []).map((r: any) => r.orderId));

  const openSession = useAction((a: { tableId: string; guestName?: string; qrToken?: string }) =>
    api.openSession(a),
  );
  const createOrder = useAction((a: Parameters<typeof api.createOrder>[0]) =>
    api.createOrder(a),
  );
  const pay = useAction((a: Parameters<typeof api.payOrder>[0]) => api.payOrder(a));
  const callWaiter = useAction(
    (a: { qrToken: string; tableId: string; type: string; guestName?: string }) =>
      api.callWaiter(a),
  );
  const pendingCalls = (data.serviceCalls ?? []).filter(
    (c: any) => c.status === "pending",
  );
  const callService = (type: string) => {
    callWaiter.mutate(
      { qrToken: token, tableId, type, guestName: guestName || undefined },
      {
        onSuccess: (r) => {
          if (r?.alreadyCalled) {
            toast("Panggilanmu sudah terkirim. Pelayan sedang menuju mejamu.");
          } else if (type === "bill") {
            toast("Tagihan diminta. Pelayan/kasir akan datang ke mejamu.");
          } else {
            toast("Pelayan dipanggil. Mohon tunggu sebentar, ya.");
          }
        },
      },
    );
  };

  // Menu habis (isAvailable=false): DITAMPILKAN redup berlabel "Habis"
  // dan tidak bisa dipesan — server tetap menolak sebagai pengaman.
  // Menu nonaktif (isActive=false) tidak ditampilkan sama sekali.
  const activeProducts = data.products.filter((p) => p.isActive);
  const matches = (p: Product) =>
    (cat === "semua" || p.categoryId === cat) &&
    (tagFilter === "semua" || p.tags?.includes(tagFilter) || (tagFilter === "best-seller" && p.isPopular)) &&
    p.name.toLowerCase().includes(query.toLowerCase());
  const applySort = (arr: Product[]) =>
    sort === 1
      ? [...arr].sort((a, b) => a.price - b.price)
      : sort === 2
        ? [...arr].sort((a, b) => b.price - a.price)
        : arr;
  const filtered = applySort(activeProducts.filter(matches));
  // Baris "Popular Food" — logika popularitas yang sama seperti
  // sebelumnya (populer/paling laris, hanya yang tersedia), kini juga
  // melewati filter kategori/label/pencarian seperti file desain.
  const popular = applySort(
    [...activeProducts]
      .filter((p) => p.isAvailable && (p.isPopular || (p.soldCount ?? 0) > 0))
      .sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0))
      .slice(0, 6)
      .filter(matches),
  );
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? "";
  // Ulasan untuk tab "Ulasan" di detail produk — dari data yang sudah
  // dikirim server, tanpa API baru.
  const custReviews: any[] = (data as any).reviews ?? [];
  const reviewsFor = (p: Product) =>
    custReviews.filter(
      (r) =>
        r.productId === p.id ||
        data.orders.some((o) => o.id === r.orderId && o.items.some((i: any) => i.productId === p.id)),
    );
  const myOrders = data.orders.filter(
    (o) =>
      (sessionId && o.sessionId === sessionId) ||
      (lastOrderId && o.id === lastOrderId),
  );
  // Chip Progress di atas menu: tampil hanya bila ada pesanan yang
  // belum selesai (belum lunas, atau lunas tapi belum diulas) supaya
  // rating setelah lunas tetap terjangkau; selain itu bersih.
  const activeOrders = myOrders.filter(
    (o) => o.status !== "cancelled" && (o.paymentStatus !== "paid" || !reviewedOrderIds.has(o.id)),
  );
  const [tip, setTip] = useState(0);
  const [tipCustom, setTipCustom] = useState("");
  const tipAmount = Math.max(0, Math.min(500000, Math.trunc(tip) || 0));
  const t = s ? totals(cart, s.taxPercent, s.servicePercent, 0, tipAmount) : null;
  const cartCount = cart.reduce((n, l) => n + l.qty, 0);

  const addLine = (line: CartLine, silent = false) => {
    setCart((c) => {
      const found = c.find((l) => l.key === line.key);
      if (found) return c.map((l) => (l.key === line.key ? { ...l, qty: l.qty + line.qty } : l));
      return [...c, line];
    });
    if (!silent) toast(`${line.name} ditambahkan ke keranjang.`);
  };
  // Tombol + pada kartu (perilaku file desain): tambah 1 porsi standar
  // (varian pertama bila ada) langsung ke keranjang.
  const quickAdd = (p: Product) => {
    const v0 = p.variants[0];
    addLine({
      key: `${p.id}|${v0?.name ?? ""}||`,
      productId: p.id,
      name: p.name,
      unitPrice: p.price + (v0?.priceDelta ?? 0),
      qty: 1,
      variantName: v0?.name ?? "",
      addonNames: [],
      note: "",
    });
  };

  // Pesan ulang satu ketuk (v1.10.0 fitur 1): isi keranjang dari
  // pesanan terakhir sesi/meja ini; item yang kini habis/nonaktif
  // dilewati dengan pemberitahuan.
  const lastOrder = myOrders.find((o) => o.status !== "cancelled");
  const reorder = (o: Order) => {
    let added = 0; const skipped: string[] = [];
    for (const i of o.items) {
      const prod = data.products.find((x) => x.id === i.productId);
      if (!prod || !prod.isActive || !prod.isAvailable) { skipped.push(i.productName); continue; }
      const v = prod.variants.find((x) => x.name === i.variantName) ?? prod.variants[0];
      const addonNames = (i.addons ?? []).map((a: any) => a.name).filter((n: string) => prod.addons.some((a) => a.name === n));
      const unit = prod.price + (v?.priceDelta ?? 0) + prod.addons.filter((a) => addonNames.includes(a.name)).reduce((sum, a) => sum + a.price, 0);
      const spicyLevel = (i as any).spicyLevel ?? undefined;
      addLine({
        key: `${prod.id}|${v?.name ?? ""}|${addonNames.slice().sort().join(",")}|${spicyLevel ?? ""}|${i.note ?? ""}`,
        productId: prod.id, name: prod.name, unitPrice: unit, qty: i.qty,
        variantName: v?.name ?? "", addonNames, spicyLevel, note: i.note ?? "",
      }, true);
      added++;
    }
    if (added > 0) setTab("cart");
    toast(
      skipped.length
        ? (lang === "en" ? `Added to cart. Skipped (sold out): ${skipped.join(", ")}` : `Masuk keranjang. Dilewati karena habis: ${skipped.join(", ")}`)
        : (lang === "en" ? "Last order added to your cart." : "Pesanan terakhirmu masuk keranjang."),
      added > 0,
    );
  };

  const startSession = () => {
    if (!tableId) {
      toast("Meja dari QR tidak valid.", false);
      return;
    }
    openSession.mutate(
      { tableId, qrToken: token, guestName: guestName || undefined },
      {
        onSuccess: (r) => {
          setSessionId(r.sessionId);
          toast(`Selamat datang di ${r.tableLabel}! Silakan pesan.`);
        },
      },
    );
  };

  const checkout = (note: string, sid: string) => {
    if (!s || !t) return;
    createOrder.mutate(
      {
        source: "customer",
        orderType: "dine_in",
        tableId,
        sessionId: sid,
        customerName: guestName || undefined,
        note: note || undefined,
        tipAmount: tipAmount || undefined,
        items: cart.map((l) => ({
          productId: l.productId,
          qty: l.qty,
          variantName: l.variantName || undefined,
          addonNames: l.addonNames,
          spicyLevel: l.spicyLevel || undefined,
          note: l.note || undefined,
        })),
      },
      {
        onSuccess: (r) => {
          setCart([]);
          setTip(0); setTipCustom("");
          setOrderNote("");
          setLastOrderId(r.orderId);
          /* v1.7.1: setelah pesan, pelanggan diarahkan ke tab
             Progress — tempat lacak status pesanan kini tinggal. */
          setTab("prog");
          toast(`Pesanan ${r.code} berhasil dibuat!`);
        },
      },
    );
  };

  // Checkout dari layar Keranjang desain: file desain tidak punya kartu
  // sesi — bila sesi belum mulai, checkout membukanya dulu (nama dari
  // kolom nama di layar Keranjang/Profil), lalu pesanan dibuat. Alur &
  // validasi server tidak berubah.
  const doCheckout = () => {
    if (!s || !t) return;
    if (sessionId) {
      checkout(orderNote, sessionId);
      return;
    }
    if (!tableId) {
      toast("Meja dari QR tidak valid.", false);
      return;
    }
    openSession.mutate(
      { tableId, qrToken: token, guestName: guestName || undefined },
      {
        onSuccess: (r) => {
          setSessionId(r.sessionId);
          checkout(orderNote, r.sessionId);
        },
      },
    );
  };

  if (!s || !table) return null;

  const cardFor = (p: Product) => (
    <CxCard
      key={p.id}
      p={p}
      lang={lang}
      categoryName={catName(p.categoryId)}
      isFav={favs.has(p.id)}
      canOrder={!!s.isOpen}
      onToggleFav={() => toggleFav(p.id)}
      onOpen={() => setDetail(p)}
      onQuickAdd={() => quickAdd(p)}
    />
  );

  return (
    <>
      <CxSprite />

      {tab === "home" && (
        <div className="cx-scr">
          <div className="cx-top">
            <span className="cx-avt" aria-hidden>
              <img src={imgNasiGoreng} alt="" style={{ objectPosition: "50% 55%" }} />
            </span>
            <div className="cx-top-actions">
              <button className="cx-darkbtn" onClick={onToggleDark} aria-pressed={!!dark} aria-label={tr(lang, dark ? "lightMode" : "darkMode")}>
                {dark ? (lang === "en" ? "Light" : "Terang") : (lang === "en" ? "Dark" : "Gelap")}
              </button>
              <div className="cx-pills cx-lang" role="group" aria-label="Bahasa / Language">
                {(["id", "en"] as Lang[]).map((l) => (
                  <button
                    key={l}
                    className={lang === l ? "on" : ""}
                    aria-pressed={lang === l}
                    onClick={() => changeLang(l)}
                  >
                    {l.toUpperCase()}
                  </button>
                ))}
              </div>
              {activeOrders.length > 0 && (
                <button className="cx-progchip" onClick={() => setTab("prog")} aria-label={tr(lang, "progressTitle")}>
                  <CxIcon n="prog" />
                  <span>{tr(lang, "progressTitle")}</span>
                  <span className="cx-progchip-n">{activeOrders.length}</span>
                </button>
              )}
            </div>
          </div>
          <h1 className="cx-h1">
            {tr(lang, "headingLine1")}
            <br />
            {tr(lang, "headingLine2Pre")}
          </h1>
          <div className="cx-sr" ref={srRef}>
            <label className="cx-search">
              <CxIcon n="search" />
              <input
                id="search-menu"
                placeholder={tr(lang, "searchMenu")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                aria-label={tr(lang, "searchMenu")}
              />
            </label>
            <button
              className="cx-fb"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label={tr(lang, "filterLabel")}
            >
              <CxIcon n="sl" />
            </button>
            {menuOpen && (
              <div className="cx-menu" role="menu" aria-label={tr(lang, "filterLabel")}>
                {[0, 1, 2].map((n) => (
                  <button
                    key={n}
                    className={sort === n ? "on" : ""}
                    onClick={() => {
                      setSort(n);
                      setMenuOpen(false);
                    }}
                  >
                    {tr(lang, ["sortDefault", "sortLow", "sortHigh"][n])}
                  </button>
                ))}
                <button
                  className={tagFilter === "semua" ? "on" : ""}
                  onClick={() => {
                    setTagFilter("semua");
                    setMenuOpen(false);
                  }}
                >
                  {tr(lang, "allTags")}
                </button>
                {Object.entries(TAG_META).map(([k, m]) => (
                  <button
                    key={k}
                    className={tagFilter === k ? "on" : ""}
                    onClick={() => {
                      setTagFilter(tagFilter === k ? "semua" : k);
                      setMenuOpen(false);
                    }}
                  >
                    {lang === "en" ? m.en : m.id}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* v1.7.1: baris mulai sesi kembali di Beranda (seperti
              v1.6.1) selama sesi belum aktif — satu baris ramping
              memakai pola desain sendiri: kolom pil .search + tombol
              pil .atc, celah yang sama seperti baris pencarian.
              Fungsi & validasi openSession tidak berubah; baris yang
              sama juga tetap ada di layar Profil/Meja. */}
          {!sessionId && (
            <div className="cx-srow">
              <label className="cx-search">
                <input
                  {...FIELDS.openSession.guestName}
                  placeholder={tr(lang, "yourName")}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  aria-label={tr(lang, "yourName")}
                />
              </label>
              <button
                className="cx-atc"
                disabled={openSession.isPending}
                onClick={startSession}
              >
                {openSession.isPending ? "…" : tr(lang, "startShort")}
              </button>
            </div>
          )}
          <div className="cx-cats" role="tablist" aria-label="Kategori menu">
            <button className={cat === "semua" ? "on" : ""} aria-pressed={cat === "semua"} onClick={() => setCat("semua")}>
              <span className="cx-cat-ic"><CxIcon n="grid" /></span>
              <span className="cx-cat-nm">{tr(lang, "all")}</span>
              <span className="cx-cat-dot" aria-hidden />
              <span className="cx-cat-ct">{String(data.products.length).padStart(2, "0")}</span>
            </button>
            {data.categories.map((c) => (
              <button key={c.id} className={cat === c.id ? "on" : ""} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
                <span className="cx-cat-ic"><CxIcon n={cxCatIcon(c.name)} /></span>
                <span className="cx-cat-nm">{c.name}</span>
                <span className="cx-cat-dot" aria-hidden />
                <span className="cx-cat-ct">{String(data.products.filter((p) => p.categoryId === c.id).length).padStart(2, "0")}</span>
              </button>
            ))}
          </div>

          {/* v1.7.1: Panggil Pelayan / Minta Tambahan / Minta Tagihan
              kembali mudah dijangkau dari Beranda (seperti v1.6.1) —
              baris pil desain yang sama seperti di Profil/Meja. */}
          <CxCallRow lang={lang} pendingCalls={pendingCalls} busy={callWaiter.isPending} onCall={callService} />

          {lastOrder && (
            <div className="cx-reorder">
              <div>
                <b>{tr(lang, "reorder")}</b>
                <span>{tr(lang, "reorderNote")} · #{lastOrder.code}</span>
                <span className="cx-reorder-items">{lastOrder.items.map((i) => `${i.productName} ×${i.qty}`).join(", ")}</span>
              </div>
              <button className="cx-reorder-btn" onClick={() => reorder(lastOrder)}>{tr(lang, "reorder")}</button>
            </div>
          )}

          {popular.length > 0 && (
            <>
              <div className="cx-sh">
                <h2>{tr(lang, "popularTitle")}</h2>
                <button onClick={() => setGridPop((v) => !v)}>{gridPop ? tr(lang, "showLess") : tr(lang, "seeAll")}</button>
              </div>
              <div className={`cx-row${gridPop ? " cx-row-g" : ""}`}>{popular.map(cardFor)}</div>
            </>
          )}

          <div className="cx-sh">
            <h2>{tr(lang, "nearestTitle")}</h2>
            <button onClick={() => setGridNear((v) => !v)}>{gridNear ? tr(lang, "showLess") : tr(lang, "seeAll")}</button>
          </div>
          {filtered.length === 0 ? (
            <p className="cx-em">{tr(lang, "noMenu")}</p>
          ) : (
            <div className={`cx-row${gridNear ? " cx-row-g" : ""}`}>{filtered.map(cardFor)}</div>
          )}
        </div>
      )}

      {/* v1.7.1: layar Progress — lacak status pesanan pelanggan
          (blok pesanan yang sama seperti di Profil/Meja: permukaan
          .ob desain + pil langkah terisi merah sampai status kini).
          Data dimuat ulang berkala oleh query induk, jadi status
          bergerak sendiri tanpa pelanggan menyegarkan halaman. */}
      {tab === "prog" && (
        <div className="cx-scr">
          <div className="cx-subhead">
            <button className="cx-backbtn" onClick={() => setTab("home")} aria-label={tr(lang, "menu")}><CxIcon n="back" /></button>
            <h2 className="cx-pt">{tr(lang, "progressTitle")}</h2>
          </div>
          {myOrders.length === 0 ? (
            <p className="cx-em">{tr(lang, "noOrdersNote")}</p>
          ) : (
            myOrders.map((o) => (
              <CxOrderBlock
                key={o.id}
                order={o}
                lang={lang}
                reviewed={reviewedOrderIds.has(o.id)}
                onPay={() => setPayOrder(o)}
                onReview={() => setReviewOrder(o)}
                onReorder={() => reorder(o)}
              />
            ))
          )}
        </div>
      )}

      {tab === "cart" && (
        <div className="cx-scr">
          <div className="cx-subhead">
            <button className="cx-backbtn" onClick={() => setTab("home")} aria-label={tr(lang, "menu")}><CxIcon n="back" /></button>
            <h2 className="cx-pt">{tr(lang, "cartTitle")}</h2>
          </div>
          {cart.length === 0 || !t ? (
            <p className="cx-em">{tr(lang, "cartEmpty")}</p>
          ) : (
            <>
              {cart.map((l) => {
                const prod = data.products.find((p) => p.id === l.productId);
                const sub = [
                  l.variantName || null,
                  l.addonNames.length > 0 ? `+ ${l.addonNames.join(", ")}` : null,
                  l.spicyLevel ? spicyLabel(l.spicyLevel, lang) : null,
                  l.note ? `“${l.note}”` : null,
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <div className="cx-ci" key={l.key}>
                    {prod ? (
                      <ProductImg p={prod} cust className="cx-im" />
                    ) : (
                      <span className="cx-im" aria-hidden />
                    )}
                    <div className="cx-main">
                      <b>{l.name}</b>
                      {sub && <span className="cx-sub">{sub}</span>}
                      <span className="cx-price">{rp(l.unitPrice * l.qty)}</span>
                    </div>
                    <div className="cx-qc">
                      <button
                        aria-label={`Kurangi ${l.name}`}
                        onClick={() =>
                          setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0))
                        }
                      >
                        <CxIcon n="minus" />
                      </button>
                      {l.qty}
                      <button
                        aria-label={`Tambah ${l.name}`}
                        onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: Math.min(99, x.qty + 1) } : x)))}
                      >
                        <CxIcon n="plus" />
                      </button>
                    </div>
                  </div>
                );
              })}
              <div className="cx-pay">
              <div className="cx-li">
                <span>Subtotal</span>
                <span className="cx-v">{rp(t.subtotal)}</span>
              </div>
              {t.discount > 0 && (
                <div className="cx-li">
                  <span>Diskon</span>
                  <span className="cx-v">−{rp(t.discount)}</span>
                </div>
              )}
              <div className="cx-li">
                <span>
                  {lang === "en" ? "Tax" : "Pajak"} ({s.taxPercent}%)
                </span>
                <span className="cx-v">{rp(t.tax)}</span>
              </div>
              <div className="cx-li">
                <span>Service Charge ({s.servicePercent}%)</span>
                <span className="cx-v">{rp(t.service)}</span>
              </div>
              <div className="cx-tip">
                <span className="cx-tip-t">{tr(lang, "tipTitle")}</span>
                <div className="cx-pills" role="radiogroup" aria-label={tr(lang, "tipTitle")}>
                  {[0, 2000, 5000, 10000].map((v) => (
                    <button key={v} role="radio" aria-checked={tipAmount === v && !tipCustom} className={tipAmount === v && !tipCustom ? "on" : ""} onClick={() => { setTip(v); setTipCustom(""); }}>
                      {v === 0 ? (lang === "en" ? "No tip" : "Tanpa tip") : rp(v)}
                    </button>
                  ))}
                </div>
                <label className="cx-search cx-field">
                  <input inputMode="numeric" placeholder={tr(lang, "tipCustom")} value={tipCustom} aria-label={tr(lang, "tipCustom")}
                    onChange={(e) => { setTipCustom(e.target.value); setTip(Math.max(0, Math.min(500000, Number(e.target.value.replace(/[^0-9]/g, "")) || 0))); }} />
                </label>
              </div>
              {tipAmount > 0 && (
                <div className="cx-li">
                  <span>{tr(lang, "tipTitle")}</span>
                  <span className="cx-v">{rp(tipAmount)}</span>
                </div>
              )}
              <div className="cx-tot">
                <span>{tr(lang, "total")}</span>
                <span>{rp(t.total)}</span>
              </div>
              <label className="cx-search cx-field">
                <input
                  {...FIELDS.createOrder.note}
                  placeholder={lang === "en" ? "Order note, e.g. everything not spicy" : "Catatan pesanan, cth: semua tidak pedas"}
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  aria-label={tr(lang, "noteLabel")}
                />
              </label>
              {!sessionId && (
                <label className="cx-search cx-field">
                  <input
                    {...FIELDS.openSession.guestName}
                    placeholder={tr(lang, "yourName")}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    aria-label={tr(lang, "yourName")}
                  />
                </label>
              )}
              <button className="cx-btn" disabled={openSession.isPending || createOrder.isPending} onClick={doCheckout}>
                {openSession.isPending || createOrder.isPending ? "…" : tr(lang, "checkoutBtn")}
              </button>
              <p className="cx-em">{tr(lang, "serverNote")}</p>
              </div>
            </>
          )}
        </div>
      )}

      {/* v1.9.0: tanpa bar bawah. Keranjang = pil melayang kecil di
          bawah menu, hanya bila ada isi (desain 8: panel hitam,
          total kuning, aksi kuning). */}
      {tab === "home" && cartCount > 0 && t && (
        <button className="cx-cartpill" onClick={() => setTab("cart")} aria-label={tr(lang, "viewCart")}>
          <span className="cx-cartpill-ic"><CxIcon n="cart" /><span className="cx-cartpill-n">{cartCount}</span></span>
          <span className="cx-cartpill-tx">
            <b>{tr(lang, "cartShort")}</b>
            <span>{cartCount} {tr(lang, "items")}</span>
          </span>
          <span className="cx-cartpill-total">{rp(t.total)}</span>
          <span className="cx-cartpill-go">{lang === "en" ? "View" : "Lihat"}</span>
        </button>
      )}

      {zoomProduct && <ImageZoomModal p={zoomProduct} onClose={() => setZoomProduct(null)} />}
      {reviewOrder && (
        <ReviewModal order={reviewOrder} lang={lang} busy={submitReview.isPending} onClose={() => setReviewOrder(null)}
          onSubmit={(rating, comment) => submitReview.mutate({ qrToken: token, orderId: reviewOrder.id, rating, comment, guestName: guestName || undefined }, { onSuccess: () => { setReviewOrder(null); toast(lang === "en" ? "Thank you for your review!" : "Terima kasih atas ulasannya!"); } })} />
      )}
      {detail && (
        <CxDetail
          product={detail}
          lang={lang}
          categoryName={catName(detail.categoryId)}
          reviews={reviewsFor(detail)}
          isFav={favs.has(detail.id)}
          onToggleFav={() => toggleFavToast(detail)}
          onZoom={() => setZoomProduct(detail)}
          onClose={() => setDetail(null)}
          onAdd={(line) => {
            addLine(line);
            setDetail(null);
          }}
        />
      )}

      {payOrder && (
        <PaymentModal
          order={payOrder}
          settings={s}
          cust
          onClose={() => setPayOrder(null)}
          onPay={(method, cash) =>
            pay.mutate(
              { orderId: payOrder.id, method, cashReceived: cash },
              {
                onSuccess: (r) => {
                  toast(`Pembayaran berhasil! Ref: ${r.reference}${r.change ? ` (Kembalian ${rp(r.change)})` : ""}`);
                  setPayOrder(null);
                },
              },
            )
          }
          busy={pay.isPending}
        />
      )}
    </>
  );
}


/* Rating & ulasan setelah bayar (v1.4.0, fitur 8): modal bintang 1–5 +
   komentar. Server hanya menerima ulasan untuk pesanan LUNAS milik meja
   token ini, satu kali per pesanan (lihat submitReview di server). */
function ReviewModal({ order, lang, busy, onClose, onSubmit }: { order: Order; lang: Lang; busy: boolean; onClose: () => void; onSubmit: (rating: number, comment: string) => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const en = lang === "en";
  return (
    <Modal title={en ? `Review #${order.code}` : `Ulasan #${order.code}`} onClose={onClose} cust>
      <p className="text-center text-sm text-muted">{en ? "How was your meal? Tap the stars:" : "Gimana makanannya? Ketuk bintangnya:"}</p>
      <div className="mt-2 flex justify-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} bintang`} onClick={() => setRating(n)} className={`text-4xl leading-none ${n <= rating ? "text-warn-deep" : "text-paper-3"}`}>★</button>
        ))}
      </div>
      <p className="mt-1 text-center text-sm font-bold">{["", en ? "Poor" : "Kurang", en ? "Fair" : "Biasa", en ? "Good" : "Lumayan", en ? "Great" : "Enak", en ? "Excellent!" : "Mantap!"][rating]}</p>
      <label className="mt-3 block text-sm font-bold" htmlFor="review-comment">{en ? "Comment (optional)" : "Komentar (opsional)"}</label>
      <textarea id="review-comment" className={`${inputCust} !rounded-card mt-1`} rows={3} maxLength={500} placeholder={en ? "Tasty food, friendly waiter…" : "Makanannya enak, pelayannya ramah…"} value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className={`${btnCust} mt-3 w-full !py-3`} disabled={busy} onClick={() => onSubmit(rating, comment)}>{busy ? (en ? "Sending…" : "Mengirim…") : (en ? "Send Review" : "Kirim Ulasan")}</button>
    </Modal>
  );
}

const TRACK_STEPS = ["pending", "confirmed", "preparing", "ready", "delivering", "served"];
function PaymentModal({
  order,
  settings,
  onClose,
  onPay,
  busy,
  cust,
}: {
  order: Order;
  settings: NonNullable<State["settings"]>;
  onClose: () => void;
  onPay: (method: "tunai" | "qris", cashReceived?: number) => void;
  busy: boolean;
  /* cust = tema Merah Putih pelanggan (v1.6.0) — hanya dari halaman
     pelanggan; Kasir memanggil tanpa prop ini dan tampilannya tidak
     berubah. */
  cust?: boolean;
}) {
  const [method, setMethod] = useState<"qris" | "tunai">("qris");
  const [cash, setCash] = useState("");
  const cashNum = Number(cash) || 0;
  return (
    <Modal title="Pembayaran" onClose={onClose} cust={cust}>
      <p className="text-center text-sm text-muted">Total Tagihan: <span className="font-bold text-ink">#{order.code}</span></p>
      <p className={`tnum text-center text-3xl font-bold ${cust ? "text-accent" : ""}`}>{rp(order.total)}</p>
      <div className="mt-4 flex gap-2">
        <button onClick={() => setMethod("qris")} disabled={!settings.qrisEnabled} aria-pressed={method === "qris"} className={`flex-1 rounded-full px-3 py-2 text-sm font-bold ${method === "qris" ? (cust ? "bg-accent text-accent-ink" : "bg-board text-on-board") : (cust ? "bg-accent-soft text-ink" : "bg-paper-2")} disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed`}>QRIS</button>
        <button onClick={() => setMethod("tunai")} disabled={!settings.cashEnabled} aria-pressed={method === "tunai"} className={`flex-1 rounded-full px-3 py-2 text-sm font-bold ${method === "tunai" ? (cust ? "bg-accent text-accent-ink" : "bg-board text-on-board") : (cust ? "bg-accent-soft text-ink" : "bg-paper-2")} disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed`}>Tunai</button>
      </div>
      {method === "qris" ? (
        <div className="mt-4 text-center">
          <p className="text-lg font-bold tracking-widest">QRIS</p>
          <div className="mt-2 flex justify-center"><QrPattern token={`PESENAJA-${order.code}-${order.total}`} size={180} /></div>
          <p className="mt-2 text-xs text-muted">Scan QR untuk membayar melalui aplikasi e-wallet / m-banking Anda.</p>
          <div className={`mt-3 rounded-input px-3 py-2 text-xs font-medium ${cust ? "bg-accent-soft text-accent-deep" : "bg-warn-soft text-warn-deep"}`}>
            Mode sandbox: belum terhubung ke gateway live (Midtrans/Xendit). Tombol di bawah mensimulasikan konfirmasi pembayaran yang terverifikasi server.
          </div>
          <button className={`${cust ? btnCust : btnGreen} mt-3 w-full !py-3`} disabled={busy} onClick={() => onPay("qris")}>
            {busy ? "Memverifikasi…" : "Simulasikan Pembayaran QRIS Berhasil"}
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <label className="block text-sm font-bold" htmlFor="cash-received">Uang Diterima (Rp)</label>
          <input id="cash-received" {...FIELDS.payOrder.cashReceived} className={`${inputCls} tnum mt-1`} placeholder="Contoh: 50000" value={cash} onChange={(e) => setCash(e.target.value)} />
          <div className="mt-2 flex gap-2">
            {[50000, 100000].map((v) => (
              <button key={v} className={btnGhost} onClick={() => setCash(String(v))}>{rp(v)}</button>
            ))}
            <button className={btnGhost} onClick={() => setCash(String(order.total))}>Uang Pas</button>
          </div>
          {cashNum >= order.total && <p className="tnum mt-2 text-sm font-bold text-accent">Kembalian: {rp(cashNum - order.total)}</p>}
          {cashNum > 0 && cashNum < order.total && <p className="mt-2 text-sm font-medium text-error">Kurang {rp(order.total - cashNum)}</p>}
          <button className={`${cust ? btnCust : btnGreen} mt-3 w-full !py-3`} disabled={busy || cashNum < order.total} onClick={() => onPay("tunai", cashNum)}>
            {busy ? "Memproses…" : "Konfirmasi Pembayaran Tunai"}
          </button>
        </div>
      )}
    </Modal>
  );
}

/* ================= SHARED ORDER BUILDER (Waiter + POS) ================= */
function OrderBuilder({
  data,
  source,
  actorName,
  onCreated,
  withDiscount,
}: {
  data: State;
  source: "waiter" | "cashier";
  actorName: string;
  onCreated: (orderId: string) => void;
  withDiscount?: boolean;
}) {
  const s = data.settings;
  const [orderType, setOrderType] = useState<"dine_in" | "takeaway">("dine_in");
  const [tableId, setTableId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("semua");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountPct, setDiscountPct] = useState(0);
  const createOrder = useAction((a: Parameters<typeof api.createOrder>[0]) => api.createOrder(a));
  if (!s) return null;
  const t = totals(cart, s.taxPercent, s.servicePercent, withDiscount ? discountPct : 0);
  const products = data.products.filter(
    (p) => p.isActive && (cat === "semua" || p.categoryId === cat) && p.name.toLowerCase().includes(query.toLowerCase()),
  );
  const addQuick = (p: Product) => {
    const variant = p.variants[0]?.name ?? "";
    const key = `${p.id}|${variant}||`;
    setCart((c) => {
      const found = c.find((l) => l.key === key);
      if (found) return c.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l));
      return [...c, { key, productId: p.id, name: p.name, unitPrice: p.price + (p.variants[0]?.priceDelta ?? 0), qty: 1, variantName: variant, addonNames: [], note: "" }];
    });
  };
  const submit = () => {
    if (cart.length === 0) return toast("Keranjang masih kosong.", false);
    if (orderType === "dine_in" && !tableId) return toast("Pilih meja untuk pesanan dine-in.", false);
    createOrder.mutate(
      {
        source,
        orderType,
        tableId: orderType === "dine_in" ? tableId : undefined,
        customerName: customerName || actorName,
        discountPercent: withDiscount && discountPct > 0 ? discountPct : undefined,
        items: cart.map((l) => ({ productId: l.productId, qty: l.qty, variantName: l.variantName || undefined, addonNames: l.addonNames, note: l.note || undefined })),
      },
      {
        onSuccess: (r) => {
          setCart([]);
          toast(`Pesanan ${r.code} dibuat oleh ${source === "cashier" ? "kasir" : "pelayan"}.`);
          onCreated(r.orderId);
        },
      },
    );
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div>
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor={`ob-search-${source}`}>Cari menu</label>
          <input id={`ob-search-${source}`} className={`${inputCls} max-w-xs`} placeholder="Cari menu…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="flex gap-1.5" role="tablist" aria-label="Kategori">
            <button onClick={() => setCat("semua")} aria-pressed={cat === "semua"} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${cat === "semua" ? "bg-accent text-accent-ink" : "bg-surface border border-rule"}`}>Semua</button>
            {data.categories.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${cat === c.id ? "bg-accent text-accent-ink" : "bg-surface border border-rule"}`}>{c.name}</button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => (
            <button key={p.id} onClick={() => addQuick(p)} disabled={!p.isAvailable} className="overflow-hidden rounded-card border border-rule bg-surface text-left disabled:bg-paper-2 disabled:cursor-not-allowed" aria-label={`Tambah ${p.name} ke pesanan`}>
              <ProductImg p={p} className="h-24 w-full object-cover" />
              <div className="p-2.5">
                <p className="text-[13px] font-bold leading-snug">{p.name}</p>
                <p className="tnum text-[13px] font-bold text-accent">{rp(p.price)}</p>
                {!p.isAvailable && <p className="text-[11px] font-bold text-error">Habis</p>}
              </div>
            </button>
          ))}
          {products.length === 0 && <p className="col-span-full py-8 text-center text-sm text-muted">Tidak ada produk pada kategori ini.</p>}
        </div>
      </div>
      <aside className="h-fit rounded-card border border-rule bg-surface p-4 lg:sticky lg:top-20">
        <div className="flex items-center justify-between">
          <h3 className="font-bold">Pesanan ({cart.reduce((n, l) => n + l.qty, 0)})</h3>
          {cart.length > 0 && <button className="text-xs font-bold text-error" onClick={() => setCart([])}>Hapus Semua</button>}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => setOrderType("dine_in")} aria-pressed={orderType === "dine_in"} className={`rounded-input px-2 py-2 text-[13px] font-bold ${orderType === "dine_in" ? "bg-accent text-accent-ink" : "bg-paper-2"}`}>Dine-in</button>
          <button onClick={() => setOrderType("takeaway")} disabled={!s.takeawayEnabled} aria-pressed={orderType === "takeaway"} className={`rounded-input px-2 py-2 text-[13px] font-bold ${orderType === "takeaway" ? "bg-accent text-accent-ink" : "bg-paper-2"} disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed`}>Takeaway</button>
        </div>
        {orderType === "dine_in" && (
          <>
            <label className="mt-3 block text-xs font-bold" htmlFor={`ob-table-${source}`}>Meja</label>
            <select id={`ob-table-${source}`} className={`${inputCls} mt-1`} value={tableId} onChange={(e) => setTableId(e.target.value)}>
              <option value="">Pilih meja…</option>
              {data.tables.map((tb) => <option key={tb.id} value={tb.id}>{tb.label} ({tb.status === "available" ? "Kosong" : tb.status === "billing" ? "Minta Tagihan" : "Terisi"})</option>)}
            </select>
          </>
        )}
        <label className="mt-3 block text-xs font-bold" htmlFor={`ob-name-${source}`}>Nama Pelanggan</label>
        <input id={`ob-name-${source}`} {...FIELDS.createOrder.customerName} className={`${inputCls} mt-1`} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nama pelanggan" />
        <ul className="mt-3 flex flex-col gap-2">
          {cart.map((l) => (
            <li key={l.key} className="flex items-center gap-2 text-sm">
              <span className="flex-1 font-medium">{l.name} <span className="tnum text-muted">×{l.qty}</span></span>
              <button aria-label={`Kurangi ${l.name}`} className="h-7 w-7 rounded-full bg-paper-2 font-bold" onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0))}>−</button>
              <button aria-label={`Tambah ${l.name}`} className="h-7 w-7 rounded-full bg-paper-2 font-bold" onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty + 1 } : x)))}>+</button>
              <span className="tnum w-[74px] text-right font-bold">{rp(l.unitPrice * l.qty)}</span>
            </li>
          ))}
          {cart.length === 0 && <li className="py-4 text-center text-sm text-muted">Ketuk produk untuk menambahkan.</li>}
        </ul>
        {withDiscount && (
          <div className="mt-3">
            <label className="block text-xs font-bold" htmlFor={`ob-disc-${source}`}>Diskon (%) sesuai izin kasir</label>
            <input id={`ob-disc-${source}`} {...FIELDS.createOrder.discountPercent} className={`${inputCls} tnum mt-1`} value={discountPct || ""} onChange={(e) => setDiscountPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} placeholder="0" />
          </div>
        )}
        <dl className="mt-3 space-y-1 border-t border-dashed border-rule pt-3 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tnum">{rp(t.subtotal)}</dd></div>
          {t.discount > 0 && <div className="flex justify-between text-accent-deep"><dt>Diskon</dt><dd className="tnum">−{rp(t.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted">Pajak ({s.taxPercent}%)</dt><dd className="tnum">{rp(t.tax)}</dd></div>
          <div className="flex justify-between font-bold"><dt>Total</dt><dd className="tnum">{rp(t.total)}</dd></div>
        </dl>
        <button className={`${btnGreen} mt-3 w-full !py-3`} disabled={createOrder.isPending || cart.length === 0} onClick={submit}>
          {source === "cashier" ? "Buat Pesanan" : "Buat Pesanan untuk Pelanggan"}
        </button>
      </aside>
    </div>
  );
}

/* Tanda stok menipis (v1.10.0 fitur 18): dapur/waiter menandai menu;
   tanda terlihat di Admin Menu untuk ditindaklanjuti. */
function LowStockPanel({ data, actorName }: { data: State; actorName: string }) {
  const setLowStock = useAction((a: Parameters<typeof api.setLowStock>[0]) => api.setLowStock(a));
  const [pick, setPick] = useState("");
  const flagged = data.products.filter((p) => (p as any).lowStock);
  return (
    <div className="mt-4 rounded-card border border-rule bg-surface px-4 py-3">
      <p className="text-sm font-bold">Stok Menipis</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="lowstock-pick">Pilih menu stok menipis</label>
        <select id="lowstock-pick" className={`${inputCls} !w-56`} value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Pilih menu…</option>
          {data.products.filter((p) => p.isActive && !(p as any).lowStock).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className={btnDark} disabled={!pick || setLowStock.isPending} onClick={() => setLowStock.mutate({ id: pick, lowStock: true, actorName }, { onSuccess: () => { setPick(""); toast("Menu ditandai stok menipis. Admin melihat tandanya."); } })}>
          Tandai Stok Menipis
        </button>
      </div>
      {flagged.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {flagged.map((p) => (
            <li key={p.id} className="flex items-center gap-1.5 rounded-full bg-warn-soft py-1 pl-3 pr-1.5 text-[12px] font-bold text-warn-deep">
              {p.name}: stok menipis{(p as any).lowStockBy ? ` (${(p as any).lowStockBy})` : ""}
              <button aria-label={`Bersihkan tanda stok menipis ${p.name}`} className="rounded-full bg-surface px-1.5 text-ink" disabled={setLowStock.isPending} onClick={() => setLowStock.mutate({ id: p.id, lowStock: false, actorName })}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ===== Peta meja isometrik 3D waiter (v1.10.0 fitur 20) =====
   Denah ruangan digambar SVG/CSS mengikuti referensi pilihan Maulana
   (2026-12-20): isometrik miring dari atas, lantai kayu, meja + kursi,
   label chip melayang, status warna, lonceng merah berdenyut untuk
   panggil pelayan, meja minta tagihan menyala kuning. Bukan gambar AI
   dan bukan three.js — ringan di HP staf. Tata letak otomatis:
   kolom dipilih dari jumlah meja (≤4: 2, ≤9: 3, ≤16: 4, >16: 5),
   posisi tiap meja diproyeksikan isometrik (x dari selisih kolom-baris,
   y dari jumlahnya) dalam koordinat desain 760px lalu dipasang persen,
   jadi denah menskala utuh. Di atas 12 meja chip mengecil (status
   disembunyikan, warna + aria-label tetap lengkap) agar tetap terbaca. */
type IsoTableState = "empty" | "occupied" | "order" | "bill" | "call";
const ISO_META: Record<IsoTableState, { label: string; cloth: string; dot: string }> = {
  empty: { label: "Kosong", cloth: "var(--color-cloth)", dot: "var(--color-paper-3)" },
  occupied: { label: "Terisi", cloth: "var(--color-accent)", dot: "var(--color-accent)" },
  order: { label: "Ada Pesanan", cloth: "var(--color-board)", dot: "var(--color-board)" },
  bill: { label: "Minta Tagihan", cloth: "var(--color-cloth)", dot: "var(--color-accent)" },
  call: { label: "Panggil Pelayan", cloth: "var(--color-error-soft)", dot: "var(--color-error)" },
};

function IsoChair({ x, y, front }: { x: number; y: number; front?: boolean }) {
  return (
    <g aria-hidden>
      {!front && <rect x={x - 13} y={y - 24} width={26} height={27} rx={8} fill="var(--color-chair)" />}
      <ellipse cx={x} cy={y + (front ? -2 : 7)} rx={15} ry={6.5} fill="var(--color-chair-seat)" stroke="var(--color-chair)" strokeWidth={2} />
      {front && <rect x={x - 13} y={y + 1} width={26} height={25} rx={8} fill="var(--color-chair)" />}
      <line x1={x - 9} y1={y + (front ? 24 : 12)} x2={x - 10} y2={y + (front ? 32 : 20)} stroke="var(--color-chair)" strokeWidth={3} strokeLinecap="round" />
      <line x1={x + 9} y1={y + (front ? 24 : 12)} x2={x + 10} y2={y + (front ? 32 : 20)} stroke="var(--color-chair)" strokeWidth={3} strokeLinecap="round" />
    </g>
  );
}

function IsoTableArt({ state, round }: { state: IsoTableState; round: boolean }) {
  const cloth = ISO_META[state].cloth;
  return (
    <svg viewBox="0 0 160 128" aria-hidden focusable="false">
      <ellipse cx={80} cy={108} rx={60} ry={12} fill="var(--color-ink)" opacity={0.14} />
      <IsoChair x={42} y={38} />
      <IsoChair x={118} y={38} />
      <rect x={75} y={72} width={10} height={28} rx={3} fill="var(--color-chair)" />
      <ellipse cx={80} cy={103} rx={21} ry={6} fill="var(--color-chair)" />
      {round ? (
        <g>
          <path d="M40 56 a40 20 0 0 0 80 0 l0 8 a40 20 0 0 1 -80 0 Z" fill={cloth} />
          <path d="M40 56 a40 20 0 0 0 80 0 l0 8 a40 20 0 0 1 -80 0 Z" fill="var(--color-ink)" opacity={0.14} />
          <ellipse cx={80} cy={56} rx={40} ry={20} fill={cloth} stroke="var(--color-rule)" strokeWidth={1.5} />
        </g>
      ) : (
        <g>
          <polygon points="38,54 80,75 80,83 38,62" fill={cloth} />
          <polygon points="38,54 80,75 80,83 38,62" fill="var(--color-ink)" opacity={0.16} />
          <polygon points="122,54 80,75 80,83 122,62" fill={cloth} />
          <polygon points="122,54 80,75 80,83 122,62" fill="var(--color-ink)" opacity={0.07} />
          <polygon points="80,33 122,54 80,75 38,54" fill={cloth} stroke="var(--color-rule)" strokeWidth={1.5} strokeLinejoin="round" />
        </g>
      )}
      {state === "order" ? (
        <g aria-hidden>
          <ellipse cx={58} cy={52} rx={13} ry={6.5} fill="var(--color-cloth)" />
          <ellipse cx={58} cy={51} rx={8} ry={4} fill="var(--color-wood-deep)" />
          <ellipse cx={100} cy={60} rx={13} ry={6.5} fill="var(--color-cloth)" />
          <ellipse cx={100} cy={59} rx={8} ry={4} fill="var(--color-leaf)" />
          <ellipse cx={84} cy={44} rx={10} ry={5} fill="var(--color-cloth)" />
          <ellipse cx={84} cy={43} rx={6} ry={3} fill="var(--color-accent)" />
          <rect x={104} y={38} width={7} height={12} rx={2} fill="var(--color-accent)" />
        </g>
      ) : (
        <g aria-hidden>
          <path d="M74 58 h12 l-2 8 h-8 Z" fill="var(--color-wood-deep)" />
          <ellipse cx={80} cy={48} rx={5} ry={9} fill="var(--color-leaf)" />
          <ellipse cx={71} cy={52} rx={4} ry={7} fill="var(--color-leaf-deep)" transform="rotate(-24 71 52)" />
          <ellipse cx={89} cy={52} rx={4} ry={7} fill="var(--color-leaf)" transform="rotate(24 89 52)" />
        </g>
      )}
      <IsoChair x={40} y={86} front />
      <IsoChair x={120} y={86} front />
    </svg>
  );
}

function IsoPlant({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} aria-hidden>
      <path d="M-13 0 h26 l-4 22 h-18 Z" fill="var(--color-wood-deep)" />
      <ellipse cx={0} cy={-20} rx={8} ry={20} fill="var(--color-leaf)" />
      <ellipse cx={-14} cy={-12} rx={6} ry={15} fill="var(--color-leaf-deep)" transform="rotate(-26 -14 -12)" />
      <ellipse cx={14} cy={-12} rx={6} ry={15} fill="var(--color-leaf)" transform="rotate(26 14 -12)" />
      <ellipse cx={-6} cy={-26} rx={5} ry={13} fill="var(--color-leaf-deep)" transform="rotate(-12 -6 -26)" />
      <ellipse cx={7} cy={-27} rx={5} ry={13} fill="var(--color-leaf)" transform="rotate(12 7 -27)" />
    </g>
  );
}

function IsoTableMap({ data, pendingServiceCalls, onPick }: { data: State; pendingServiceCalls: any[]; onPick: (t: RestoTable) => void }) {
  const items = data.tables.map((tb, i) => {
    const sesOrders = data.orders.filter((o) => o.tableId === tb.id && o.sessionId === tb.openSessionId);
    const sesTotal = sesOrders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + o.total, 0);
    const call = pendingServiceCalls.find((c: any) => c.tableId === tb.id);
    const hasOrder = sesOrders.some((o) => !["completed", "cancelled"].includes(o.status));
    const state: IsoTableState = call?.type === "bill" || tb.status === "billing" ? "bill" : call ? "call" : hasOrder ? "order" : tb.openSessionId ? "occupied" : "empty";
    return { tb, i, state, sesTotal };
  });
  const n = Math.max(items.length, 1);
  const cols = n <= 4 ? Math.min(n, 2) : n <= 9 ? 3 : n <= 16 ? 4 : 5;
  const rows = Math.ceil(n / cols);
  const W = 760, TOP = 212;
  const a = Math.min(104, (W - 84) / (cols + rows));
  const iso = (c: number, r: number): [number, number] => [W / 2 + (c - r) * a, TOP + (c + r) * (a / 2)];
  const [ftx, fty] = iso(-0.72, -0.72);
  const [frx, fry] = iso(cols - 0.28, -0.72);
  const [fbx, fby] = iso(cols - 0.28, rows - 0.28);
  const [flx, fly] = iso(-0.72, rows - 0.28);
  const H = Math.round(fby + 36);
  const tw = Math.min(150, a * 1.38);
  const name = (data.settings?.restaurantName ?? "Warung").toUpperCase();
  const emptyCount = items.filter((x) => x.state === "empty").length;
  const plank = (horizontal: boolean) => {
    const lines = [];
    const steps = (horizontal ? rows : cols) * 2;
    for (let s = 1; s < steps; s++) {
      const t = s / 2 - 0.72;
      const [x1, y1] = horizontal ? iso(-0.72, t) : iso(t, -0.72);
      const [x2, y2] = horizontal ? iso(cols - 0.28, t) : iso(t, rows - 0.28);
      lines.push(<line key={`${horizontal ? "h" : "v"}${s}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-wood-line)" strokeWidth={2} opacity={0.55} />);
    }
    return lines;
  };
  return (
    <div className={`iso-map ${n > 12 ? "iso-map--compact" : ""}`}>
      <div className="mb-2 flex flex-wrap gap-2" aria-label="Ringkasan meja">
        <span className="rounded-input border border-rule bg-surface px-3 py-1.5 text-sm"><b className="tnum">{items.length}</b> <span className="text-muted">Meja</span></span>
        <span className="rounded-input bg-accent-soft px-3 py-1.5 text-sm"><b className="tnum">{emptyCount}</b> <span className="text-muted">Kosong</span></span>
        <span className="rounded-input bg-board px-3 py-1.5 text-sm text-on-board"><b className="tnum">{items.length - emptyCount}</b> Terisi</span>
      </div>
      <div className="iso-scene" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg className="iso-room" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden focusable="false">
          <defs>
            <clipPath id="iso-floor-clip"><polygon points={`${ftx},${fty} ${frx},${fry} ${fbx},${fby} ${flx},${fly}`} /></clipPath>
          </defs>
          <rect x={0} y={0} width={W / 2} height={H} fill="var(--color-wall-2)" />
          <rect x={W / 2} y={0} width={W / 2} height={H} fill="var(--color-wall)" />
          {/* jendela dinding kiri */}
          <g aria-hidden>
            <rect x={26} y={34} width={88} height={118} rx={8} fill="var(--color-cloth)" stroke="var(--color-rule)" strokeWidth={3} />
            <rect x={36} y={44} width={31} height={46} fill="var(--color-info-soft)" />
            <rect x={73} y={44} width={31} height={46} fill="var(--color-info-soft)" />
            <rect x={36} y={96} width={31} height={46} fill="var(--color-info-soft)" />
            <rect x={73} y={96} width={31} height={46} fill="var(--color-info-soft)" />
            <ellipse cx={52} cy={142} rx={16} ry={8} fill="var(--color-leaf)" />
            <ellipse cx={88} cy={142} rx={16} ry={8} fill="var(--color-leaf-deep)" />
          </g>
          {/* papan nama */}
          <g aria-hidden>
            <rect x={138} y={42} width={204} height={66} rx={9} fill="var(--color-board)" />
            <rect x={158} y={56} width={34} height={5} rx={2.5} fill="var(--color-accent)" />
            <text x={158} y={92} fill="var(--color-on-board)" fontSize={name.length > 15 ? 14.5 : 20} fontWeight={800} fontFamily="inherit">{name}</text>
          </g>
          {/* lantai kayu + ketebalan tepi depan */}
          <polygon points={`${flx},${fly} ${fbx},${fby} ${fbx},${fby + 16} ${flx},${fly + 16}`} fill="var(--color-wood-deep)" />
          <polygon points={`${fbx},${fby} ${frx},${fry} ${frx},${fry + 16} ${fbx},${fby + 16}`} fill="var(--color-wood-deep)" opacity={0.75} />
          <polygon points={`${ftx},${fty} ${frx},${fry} ${fbx},${fby} ${flx},${fly}`} fill="var(--color-wood)" />
          <g clipPath="url(#iso-floor-clip)">{plank(true)}{plank(false)}</g>
          <polygon points={`${ftx},${fty} ${frx},${fry} ${fbx},${fby} ${flx},${fly}`} fill="none" stroke="var(--color-wood-deep)" strokeWidth={3} strokeLinejoin="round" />
          {/* konter kasir sudut belakang kanan */}
          <g transform={`translate(${W - 136} 232) scale(0.8)`} aria-hidden>
            <polygon points="-86,0 0,22 0,70 -86,48" fill="var(--color-wood)" />
            <polygon points="0,22 86,0 86,48 0,70" fill="var(--color-wood-deep)" />
            <polygon points="-94,-4 0,-28 94,-4 0,22" fill="var(--color-cloth)" stroke="var(--color-rule)" strokeWidth={2} strokeLinejoin="round" />
            <rect x={16} y={-52} width={38} height={27} rx={4} fill="var(--color-board)" />
            <rect x={20} y={-48} width={30} height={19} rx={2} fill="var(--color-accent-soft)" />
            <rect x={30} y={-25} width={10} height={8} fill="var(--color-chair)" />
            <circle cx={-38} cy={-14} r={7} fill="var(--color-cloth)" stroke="var(--color-rule)" strokeWidth={2} />
            <circle cx={-18} cy={-8} r={6} fill="var(--color-cloth)" stroke="var(--color-rule)" strokeWidth={2} />
            <text x={43} y={48} textAnchor="middle" fill="var(--color-board)" fontSize={15} fontWeight={800} fontFamily="inherit">KASIR</text>
          </g>
          <IsoPlant x={Math.max(44, flx + 6)} y={fly - 26} s={1.15} />
          <IsoPlant x={Math.min(W - 44, frx - 4)} y={fry + 42} />
        </svg>
        {items.map(({ tb, i, state, sesTotal }) => {
          const col = i % cols, row = Math.floor(i / cols);
          const [cx, cy] = iso(col, row);
          const m = ISO_META[state];
          return (
            <button
              key={tb.id}
              type="button"
              className="iso-table"
              data-table-state={state}
              style={{ left: `${(cx / W) * 100}%`, top: `${(cy / H) * 100}%`, width: `${(tw / W) * 100}%`, zIndex: 10 + row * cols + col }}
              aria-label={`Detail ${tb.label}, ${m.label}, ${tb.capacity} orang${sesTotal > 0 ? `, total sesi ${rp(sesTotal)}` : ""}`}
              onClick={() => onPick(tb)}
            >
              {(state === "bill" || state === "call") && <span className={`iso-glow iso-glow--${state}`} aria-hidden />}
              <span className={`iso-chip iso-chip--${state}`} aria-hidden>
                <b><i className="iso-dot" />{tb.label}</b>
                <small>{m.label}</small>
              </span>
              {state === "call" && <span className="iso-bell" aria-hidden><AppIcon n="bell" size={18} /></span>}
              <IsoTableArt state={state} round={tb.capacity >= 6 || i % 2 === 0} />
            </button>
          );
        })}
      </div>
      <p className="iso-legend mt-3 text-[12px] font-semibold text-muted" aria-label="Legenda peta meja">
        {(Object.keys(ISO_META) as IsoTableState[]).map((k) => (
          <span key={k}><i style={{ background: ISO_META[k].dot }} />{ISO_META[k].label}</span>
        ))}
        <span className="ml-auto font-medium">Ketuk meja untuk detail</span>
      </p>
    </div>
  );
}

/* ================= WAITER ================= */
function WaiterView({ data, actorName }: { data: State; actorName?: string }) {
  const waiters = data.employees.filter((e) => e.role === "waiter" && e.isActive);
  const [picked, setPicked] = useState(waiters[0]?.name ?? "Budi Santoso");
  const me = actorName ?? picked;
  const [builderOpen, setBuilderOpen] = useState(false);
  const [tableDetail, setTableDetail] = useState<RestoTable | null>(null);
  const transition = useAction((a: Parameters<typeof api.transitionOrder>[0]) => api.transitionOrder(a));
  const closeSession = useAction((a: { sessionId: string }) => api.closeSession(a), "Sesi ditutup. Meja kembali tersedia.");
  const resolveCall = useAction((a: { callId: string; actorName?: string }) => api.resolveServiceCall(a), "Panggilan ditandai selesai ditangani.");
  const pendingServiceCalls = (data.serviceCalls ?? []).filter((c: any) => c.status === "pending");
  const setLowStock = useAction((a: Parameters<typeof api.setLowStock>[0]) => api.setLowStock(a));

  const active = data.orders.filter((o) => !["completed", "cancelled"].includes(o.status));
  const ready = data.orders.filter((o) => o.status === "ready");
  const delivering = data.orders.filter((o) => o.status === "delivering" && o.claimedBy === me);
  const occupied = data.tables.filter((t) => t.status !== "available").length;
  const notifications = data.history.filter((h) => h.actorRole === "kitchen-notify").slice(0, 5);
  const stats = [
    { label: "Meja Terisi", value: occupied, color: "text-accent" },
    { label: "Meja Kosong", value: data.tables.length - occupied, color: "text-accent" },
    { label: "Pesanan Aktif", value: active.length, color: "text-warn-deep" },
    { label: "Siap Ambil", value: ready.length, color: "text-accent" },
    { label: "Sedang Saya Antar", value: delivering.length, color: "text-info-deep" },
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold">Halo, {me.split(" ")[0]}!</h2>
        {!actorName && (
          <label className="ml-auto flex items-center gap-2 text-sm">
            <span className="font-medium text-muted">Bertugas sebagai</span>
            <select aria-label="Pilih pelayan yang bertugas" className={inputCls} value={picked} onChange={(e) => setPicked(e.target.value)}>
              {waiters.map((w) => <option key={w.id} value={w.name}>{w.name}</option>)}
              {waiters.length === 0 && <option value="Budi Santoso">Budi Santoso</option>}
            </select>
          </label>
        )}
        <button className={`${btnGreen} ${actorName ? "ml-auto" : ""}`} onClick={() => setBuilderOpen(true)}>+ Buat Pesanan</button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((x) => (
          <div key={x.label} className="rounded-card border border-rule bg-surface p-4">
            <p className="text-xs font-medium text-muted">{x.label}</p>
            <p className={`tnum mt-1 text-3xl font-bold ${x.color}`}>{x.value}</p>
          </div>
        ))}
      </div>

      {pendingServiceCalls.length > 0 && (
        <div className="mt-4 rounded-card border border-warn bg-warn-soft px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-bold text-warn-deep"><AppIcon n="bell" size={17} /> Panggilan Pelanggan ({pendingServiceCalls.length} menunggu)</p>
          <ul className="mt-2 flex flex-col gap-2">
            {pendingServiceCalls.map((c: any) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-input bg-surface px-3 py-2 text-sm">
                <span className="font-bold">{c.tableLabel}</span>
                <span>{CALL_LABELS[c.type] ?? c.type}{c.guestName ? ` (${c.guestName})` : ""}</span>
                <span className="text-xs text-muted">pukul {jam(c.createdAt)}</span>
                <button className={`${btnGreen} ml-auto !py-1 text-xs`} disabled={resolveCall.isPending} onClick={() => resolveCall.mutate({ callId: c.id, actorName: me })}>
                  Sudah Ditangani ✓
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {notifications.length > 0 && (
        <div className="mt-4 rounded-card border border-accent bg-success-soft px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-bold text-accent-deep"><AppIcon n="bell" size={17} /> Panggilan dari Dapur</p>
          <ul className="mt-1 space-y-0.5 text-sm text-accent-deep">
            {notifications.map((n) => (
              <li key={n.id}>#{n.orderCode}: {n.reason} <span className="text-accent-deep">({jam(n.createdAt)})</span></li>
            ))}
          </ul>
        </div>
      )}

      <LowStockPanel data={data} actorName={me} />
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_380px]">
        <section aria-label="Status meja">
          <h3 className="font-bold">Peta Meja</h3>
          <div className="mt-2">
            <IsoTableMap data={data} pendingServiceCalls={pendingServiceCalls} onPick={setTableDetail} />
          </div>

          <h3 className="mt-6 font-bold">Siap Diantar &amp; Sedang Diantar</h3>
          <div className="mt-2 flex flex-col gap-2">
            {ready.length === 0 && delivering.length === 0 && (
              <p className="rounded-card border border-dashed border-rule bg-surface py-8 text-center text-sm text-muted">Belum ada pesanan yang siap diantar.</p>
            )}
            {ready.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-3 rounded-card border border-accent bg-surface p-3.5">
                <div className="flex-1">
                  <p className="font-bold">#{o.code} <span className="ml-1 border-l border-rule pl-2 font-medium">{o.tableLabel}</span></p>
                  <p className="text-xs text-muted">{o.items.map((i) => `${i.productName} (${i.qty})`).join(", ")}</p>
                  {o.note && <p className="text-xs italic text-muted">Catatan: {o.note}</p>}
                  {o.claimedBy && <p className="text-xs font-medium text-warn-deep">Sudah diklaim {o.claimedBy}</p>}
                </div>
                <button className={btnGreen} disabled={!!o.claimedBy || transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "delivering", actorRole: "waiter", actorName: me }, { onSuccess: () => toast(`Pesanan ${o.code} Anda ambil. Silakan antar ke ${o.tableLabel}.`) })}>
                  Ambil Pesanan
                </button>
              </div>
            ))}
            {delivering.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-3 rounded-card border border-info bg-info-soft p-3.5">
                <div className="flex-1">
                  <p className="font-bold">#{o.code} <span className="ml-1 border-l border-rule pl-2 font-medium">{o.tableLabel}</span></p>
                  <p className="text-xs text-muted">{o.items.map((i) => `${i.productName} (${i.qty})`).join(", ")}</p>
                </div>
                <button className={btnDark} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "served", actorRole: "waiter", actorName: me }, { onSuccess: () => toast(`Pesanan ${o.code} terkonfirmasi disajikan.`) })}>
                  Konfirmasi Sudah Diantar
                </button>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Pesanan terbaru">
          <h3 className="font-bold">Pesanan Terbaru</h3>
          <div className="mt-2 flex flex-col gap-2">
            {data.orders.slice(0, 8).map((o) => (
              <div key={o.id} className="rounded-card border border-rule bg-surface p-3.5">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold">#{o.code}</p>
                  <Chip status={o.status} />
                  <span className="ml-auto text-xs text-muted">{o.tableLabel} <span className="ml-1 border-l border-rule pl-2">{jam(o.createdAt)}</span></span>
                </div>
                <p className="mt-1 text-xs text-muted">{o.items.map((i) => `${i.productName} ×${i.qty}`).join(", ")}</p>
                <div className="mt-1 flex items-center gap-2">
                  <PayChip status={o.paymentStatus} />
                  <span className="tnum ml-auto text-sm font-bold">{rp(o.total)}</span>
                </div>
              </div>
            ))}
            {data.orders.length === 0 && <p className="rounded-card border border-dashed border-rule bg-surface py-8 text-center text-sm text-muted">Belum ada pesanan hari ini.</p>}
          </div>
          <h3 className="mt-5 font-bold">Riwayat Pengantaran Saya</h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {data.history.filter((h) => h.toStatus === "served" && h.actorName === me).slice(0, 6).map((h) => (
              <li key={h.id} className="rounded-input bg-surface px-3 py-2 text-sm">✓ #{h.orderCode} diantar pukul {jam(h.createdAt)}</li>
            ))}
            {data.history.filter((h) => h.toStatus === "served" && h.actorName === me).length === 0 && (
              <li className="text-sm text-muted">Belum ada pengantaran tercatat atas nama Anda.</li>
            )}
          </ul>
        </section>
      </div>

      {builderOpen && (
        <Modal title="Buat Pesanan atas Nama Pelanggan" onClose={() => setBuilderOpen(false)} wide>
          <OrderBuilder data={data} source="waiter" actorName={me} onCreated={() => setBuilderOpen(false)} />
        </Modal>
      )}

      {tableDetail && (
        <Modal title={tableDetail.label} onClose={() => setTableDetail(null)}>
          <p className="text-sm text-muted">Kapasitas {tableDetail.capacity} orang</p>
          <p className="text-sm text-muted">Token QR: <span className="font-mono">{tableDetail.qrToken}</span></p>
          <div className="mt-3 flex justify-center"><TableQrCode token={tableDetail.qrToken} size={160} /></div>
          <p className="mt-1 text-center text-[11px] text-muted">QR ini berisi link web lengkap. Pindai pakai kamera HP untuk membuka:</p>
          <p className="break-all text-center font-mono text-[11px] font-bold">{customerUrl(tableDetail.qrToken)}</p>
          {tableDetail.openSessionId ? (
            <>
              <h4 className="mt-4 text-sm font-bold">Pesanan pada sesi aktif</h4>
              <div className="mt-2 flex flex-col gap-2">
                {data.orders.filter((o) => o.sessionId === tableDetail.openSessionId).map((o) => (
                  <div key={o.id} className="flex items-center gap-2 rounded-input border border-rule px-3 py-2 text-sm">
                    <span className="font-bold">#{o.code}</span><Chip status={o.status} /><PayChip status={o.paymentStatus} />
                    <span className="tnum ml-auto font-bold">{rp(o.total)}</span>
                  </div>
                ))}
                {data.orders.filter((o) => o.sessionId === tableDetail.openSessionId).length === 0 && <p className="text-sm text-muted">Belum ada pesanan di sesi ini.</p>}
              </div>
              <button className={`${btnDark} mt-4 w-full`} disabled={closeSession.isPending} onClick={() => closeSession.mutate({ sessionId: tableDetail.openSessionId! }, { onSuccess: () => setTableDetail(null) })}>
                Tutup Sesi &amp; Bebaskan Meja
              </button>
              <p className="mt-1.5 text-center text-[11px] text-muted">Server menolak penutupan bila masih ada pesanan aktif atau tagihan belum lunas.</p>
            </>
          ) : (
            <p className="mt-3 text-center text-sm text-muted">Meja kosong. Tidak ada sesi aktif.</p>
          )}
        </Modal>
      )}
    </div>
  );
}

/* ================= KITCHEN (KDS) ================= */
function KitchenView({ data, actorName }: { data: State; actorName?: string }) {
  const now = useNow(1000);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const transition = useAction((a: Parameters<typeof api.transitionOrder>[0]) => api.transitionOrder(a));
  const notify = useAction((a: { orderId: string }) => api.notifyWaiter(a), "Waiter diberi tahu. Pesanan siap diambil.");
  const kitchen = data.employees.find((e) => e.role === "kitchen" && e.isActive);
  const actor = actorName ?? kitchen?.name ?? "Dapur";
  const setLowStock = useAction((a: Parameters<typeof api.setLowStock>[0]) => api.setLowStock(a));
  // Alarm pesanan baru (v1.10.0 fitur 16): bunyi WebAudio + kedip layar.
  // Browser memblokir audio sebelum interaksi — tombol "Aktifkan Suara"
  // membuka konteks audio; kedip visual jalan tanpa suara.
  const [soundOn, setSoundOn] = useState(false);
  const [flash, setFlash] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const seenPending = useRef<Set<string> | null>(null);
  const pendingIds = data.orders.filter((o) => o.status === "pending").map((o) => o.id);
  useEffect(() => {
    if (seenPending.current === null) { seenPending.current = new Set(pendingIds); return; }
    const fresh = pendingIds.filter((id) => !seenPending.current!.has(id));
    seenPending.current = new Set(pendingIds);
    if (fresh.length === 0) return;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 4000);
    if (soundOn && audioRef.current) {
      try {
        const ctx = audioRef.current;
        [0, 0.22, 0.44].forEach((off) => {
          const osc = ctx.createOscillator(); const gain = ctx.createGain();
          osc.frequency.value = 880; gain.gain.value = 0.18;
          osc.connect(gain); gain.connect(ctx.destination);
          osc.start(ctx.currentTime + off); osc.stop(ctx.currentTime + off + 0.18);
        });
      } catch { /* audio gagal: kedip tetap jalan */ }
    }
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingIds.join(",")]);
  const enableSound = () => {
    try {
      audioRef.current = audioRef.current ?? new (window.AudioContext || (window as any).webkitAudioContext)();
      void audioRef.current.resume();
      setSoundOn(true);
      toast("Suara alarm KDS aktif. Pesanan baru akan berbunyi.");
    } catch { toast("Browser tidak mendukung audio. Kedip layar tetap aktif.", false); }
  };

  const cols: { id: string; title: string; cls: string; orders: Order[] }[] = [
    { id: "new", title: "PESANAN BARU", cls: "bg-accent text-accent-ink", orders: data.orders.filter((o) => o.status === "pending") },
    { id: "prep", title: "SEDANG DISIAPKAN", cls: "bg-warn text-ink", orders: data.orders.filter((o) => o.status === "confirmed" || o.status === "preparing") },
    { id: "ready", title: "SIAP DIAMBIL", cls: "bg-info text-accent-ink", orders: data.orders.filter((o) => o.status === "ready") },
  ];
  return (
    <div className={`rounded-card bg-board p-3 text-on-board sm:p-4 ${flash ? "kds-flash" : ""}`} data-kds-flash={flash ? "1" : "0"}>
      <div className="flex flex-wrap items-center gap-3 px-1 pb-3">
        <p className="font-bold">PesenAja <span className="font-medium text-accent-soft">| Dapur</span></p>
        <p className="tnum ml-auto text-2xl font-bold">{new Date(now).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</p>
        <span className="flex items-center gap-1.5 rounded-full bg-accent/20 px-3 py-1 text-xs font-bold text-accent-soft"><span className="h-2 w-2 rounded-full bg-accent-soft" /> Aktif <span className="font-medium text-on-board-muted">tersinkron otomatis</span></span>
        <button className="rounded-full bg-accent px-3 py-1.5 text-xs font-extrabold text-accent-ink" onClick={enableSound} aria-pressed={soundOn}>
          {soundOn ? "Suara Alarm Aktif ✓" : "Aktifkan Suara Alarm"}
        </button>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {cols.map((col) => (
          <section key={col.id} aria-label={col.title} className="p-2">
            <h3 className={`flex items-center justify-between rounded-input px-3 py-2 text-sm font-bold ${col.cls}`}>
              {col.title}
              <span className="tnum rounded-full bg-ink/30 px-2 py-0.5">{col.orders.length}</span>
            </h3>
            <div className="mt-2 flex flex-col gap-2">
              {col.orders.length === 0 && <p className="py-8 text-center text-sm text-on-board-muted">Tidak ada pesanan.</p>}
              {col.orders.map((o) => (
                <article key={o.id} className="rounded-input bg-surface p-3 text-ink">
                  <div className="flex items-center gap-2">
                    <p className="font-bold">#{o.code.split("-").slice(2).join("-") || o.code}</p>
                    <span className="text-xs font-medium text-muted">{o.tableLabel}{o.orderType === "takeaway" ? <span className="ml-1 border-l border-rule pl-2">Takeaway</span> : null}</span>
                    <span className={`tnum ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${now - o.createdAt > 20 * 60000 ? "bg-error text-surface" : now - o.createdAt > 10 * 60000 ? "bg-warn text-ink" : "bg-accent-soft text-accent-deep"}`} title="Timer sejak pesanan masuk: kuning >10 menit, merah >20 menit"><AppIcon n="clock" size={13} /> {elapsed(o.createdAt, now)}</span>
                  </div>
                  <ul className="mt-1.5 space-y-1 text-[13px]">
                    {[...o.items]
                      .map((i, idx) => ({ i, idx, cook: (i as any).cookMinutes ?? 10 }))
                      .sort((a, b) => b.cook - a.cook)
                      .map(({ i, cook }, rank) => (
                      <li key={i.id} className="flex flex-wrap items-center gap-x-1.5">
                        <span className="tnum inline-grid h-5 w-5 place-items-center rounded-full bg-board text-[11px] font-extrabold text-accent" title={`Saran urutan masak ${rank + 1} (waktu masak ±${cook} menit, yang terlama dulu)`}>{rank + 1}</span>
                        <span className="font-medium">{i.productName} ({i.qty})</span>
                        <span className="tnum text-[11px] text-muted">±{cook} mnt</span>
                        {i.variantName && <span className="text-muted">, {i.variantName}</span>}
                        {(i as any).spicyLevel && <span className="rounded-full bg-error-soft px-1.5 py-0.5 text-[11px] font-bold text-error">{spicyLabel((i as any).spicyLevel)}</span>}
                        {i.addons.length > 0 && <span className="text-muted"> + {i.addons.map((a) => a.name).join(", ")}</span>}
                        <button className="ml-auto rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn-deep" disabled={setLowStock.isPending || !i.productId}
                          onClick={() => i.productId && setLowStock.mutate({ id: i.productId, lowStock: true, actorName: actor }, { onSuccess: () => toast(`"${i.productName}" ditandai stok menipis.`) })}>
                          Stok Menipis
                        </button>
                        {i.note && <span className="block w-full text-xs italic text-error">“{i.note}”</span>}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-[11px] text-muted">Nomor = saran urutan masak (terlama dulu).</p>
                  {o.note && <p className="mt-1 rounded-input bg-warn-soft px-2 py-1 text-xs font-medium text-warn-deep">Catatan: {o.note}</p>}
                  <div className="mt-2.5 flex gap-2">
                    {o.status === "pending" && (
                      <>
                        <button className={`${btnGreen} flex-1 !py-1.5 text-[13px]`} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "confirmed", actorRole: "kitchen", actorName: actor }, { onSuccess: () => toast(`Pesanan ${o.code} diterima dapur.`) })}>Terima</button>
                        <button className="flex-1 rounded-input bg-error-soft px-3 py-1.5 text-[13px] font-bold text-error" onClick={() => { setRejecting(o.id); setReason(""); }}>Tolak</button>
                      </>
                    )}
                    {o.status === "confirmed" && (
                      <button className="flex-1 rounded-input bg-warn px-3 py-1.5 text-[13px] font-bold text-ink" disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "preparing", actorRole: "kitchen", actorName: actor })}>Mulai Masak</button>
                    )}
                    {o.status === "preparing" && (
                      <button className={`${btnGreen} flex-1 !py-1.5 text-[13px]`} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "ready", actorRole: "kitchen", actorName: actor }, { onSuccess: () => toast(`Pesanan ${o.code} siap. Waiter dapat mengambilnya.`) })}>Tandai Siap ✓</button>
                    )}
                    {o.status === "ready" && (
                      <button className="flex-1 rounded-input bg-info px-3 py-1.5 text-[13px] font-bold text-accent-ink" disabled={notify.isPending} onClick={() => notify.mutate({ orderId: o.id })}>Notify Waiter</button>
                    )}
                  </div>
                  {rejecting === o.id && (
                    <div className="mt-2 flex gap-2">
                      <label className="sr-only" htmlFor={`reject-${o.id}`}>Alasan penolakan</label>
                      <input id={`reject-${o.id}`} {...FIELDS.transitionOrder.reason} className={inputCls} placeholder="Alasan menolak (wajib)" value={reason} onChange={(e) => setReason(e.target.value)} />
                      <button className="whitespace-nowrap rounded-input bg-error px-3 text-[13px] font-bold text-accent-ink disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed" disabled={!reason.trim() || transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "cancelled", actorRole: "kitchen", actorName: actor, reason }, { onSuccess: () => { setRejecting(null); toast(`Pesanan ${o.code} ditolak dengan alasan tercatat.`, false); } })}>
                        Tolak Pesanan
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/* ================= CASHIER POS ================= */
function CashierView({ data, actorName }: { data: State; actorName?: string }) {
  const s = data.settings;
  const cashier = data.employees.find((e) => e.role === "cashier" && e.isActive);
  const actor = actorName ?? cashier?.name ?? "Kasir Utama";
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [receipt, setReceipt] = useState<Order | null>(null);
  const pay = useAction((a: Parameters<typeof api.payOrder>[0]) => api.payOrder(a));
  const transition = useAction((a: Parameters<typeof api.transitionOrder>[0]) => api.transitionOrder(a));
  if (!s) return null;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayPayments = data.payments.filter((p) => p.createdAt >= todayStart.getTime());
  const rekapTunai = todayPayments.filter((p) => p.method === "tunai").reduce((sum, p) => sum + p.amount, 0);
  const rekapQris = todayPayments.filter((p) => p.method === "qris").reduce((sum, p) => sum + p.amount, 0);
  const unpaid = data.orders.filter((o) => o.paymentStatus === "unpaid" && o.status !== "cancelled");
  const justCreated = lastCreatedId ? data.orders.find((o) => o.id === lastCreatedId) : undefined;

  const receiptText = (o: Order) =>
    [
      s.restaurantName, s.address, "-".repeat(34),
      `No. Pesanan : ${o.code}`, `Meja        : ${o.tableLabel}`,
      `Waktu       : ${new Date(o.createdAt).toLocaleString("id-ID")}`,
      "-".repeat(34),
      ...o.items.flatMap((i) => [`${i.productName} x${i.qty}  ${rp(i.lineTotal)}`, ...((i as any).spicyLevel ? [`  Level pedas: ${spicyLabel((i as any).spicyLevel)}`] : [])]),
      "-".repeat(34),
      `Subtotal    : ${rp(o.subtotal)}`,
      o.discount ? `Diskon      : -${rp(o.discount)}` : "",
      `Pajak (${s.taxPercent}%) : ${rp(o.taxAmount)}`,
      `Service (${s.servicePercent}%) : ${rp(o.serviceAmount)}`,
      (o as any).tipAmount ? `Tip Pelayan : ${rp((o as any).tipAmount)}` : "",
      `TOTAL       : ${rp(o.total)}`,
      `Status      : ${o.paymentStatus === "paid" ? `LUNAS (${(o.paymentMethod ?? "").toUpperCase()})` : "BELUM BAYAR"}`,
      "-".repeat(34), "Terima kasih sudah berkunjung!",
    ].filter(Boolean).join("\n");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold">Kasir / POS</h2>
        <span className="text-sm text-muted">Kasir bertugas: <strong className="text-ink">{actor}</strong></span>
        <div className="ml-auto flex gap-2 text-sm">
          <span className="rounded-input bg-surface border border-rule px-3 py-1.5">Tunai hari ini: <strong className="tnum">{rp(rekapTunai)}</strong></span>
          <span className="rounded-input bg-surface border border-rule px-3 py-1.5">QRIS hari ini: <strong className="tnum">{rp(rekapQris)}</strong></span>
          <span className="rounded-input bg-accent-soft border border-accent px-3 py-1.5">Tip pelayan hari ini: <strong className="tnum">{rp(data.orders.filter((o) => o.paymentStatus === "paid" && (o.paidAt ?? 0) >= todayStart.getTime()).reduce((sum, o) => sum + ((o as any).tipAmount ?? 0), 0))}</strong></span>
        </div>
      </div>

      <OrderBuilder
        data={data}
        source="cashier"
        actorName={actor}
        withDiscount
        onCreated={(id) => setLastCreatedId(id)}
      />

      {justCreated && justCreated.paymentStatus === "unpaid" && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-card border border-accent bg-success-soft px-4 py-3">
          <p className="text-sm font-bold text-accent-deep">Pesanan #{justCreated.code} dibuat, total <span className="tnum">{rp(justCreated.total)}</span>. Lanjutkan ke pembayaran?</p>
          <button className={`${btnGreen} ml-auto`} onClick={() => setPayOrder(justCreated)}>Proses Pembayaran</button>
        </div>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section aria-label="Tagihan belum dibayar">
          <h3 className="font-bold">Tagihan Belum Dibayar ({unpaid.length})</h3>
          <div className="mt-2 flex flex-col gap-2">
            {unpaid.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-card border border-rule bg-surface p-3.5">
                <div className="flex-1">
                  <p className="text-sm font-bold">#{o.code} <span className="ml-1 border-l border-rule pl-2 font-medium">{o.tableLabel}</span> <Chip status={o.status} /></p>
                  <p className="text-xs text-muted">{o.items.map((i) => `${i.productName} ×${i.qty}`).join(", ")}</p>
                </div>
                <span className="tnum font-bold">{rp(o.total)}</span>
                <button className={btnGreen} onClick={() => setPayOrder(o)}>Bayar</button>
                <button className={btnGhost} onClick={() => setReceipt(o)}>Struk</button>
              </div>
            ))}
            {unpaid.length === 0 && <p className="rounded-card border border-dashed border-rule bg-surface py-8 text-center text-sm text-muted">Semua tagihan sudah lunas.</p>}
          </div>
        </section>

        <section aria-label="Riwayat transaksi">
          <h3 className="font-bold">Riwayat Transaksi</h3>
          <div className="mt-2 flex flex-col gap-2">
            {data.orders.slice(0, 10).map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-card border border-rule bg-surface p-3.5">
                <div className="flex-1">
                  <p className="text-sm font-bold">#{o.code} <span className="ml-1 border-l border-rule pl-2 font-medium">{o.tableLabel}</span></p>
                  <p className="text-xs text-muted">{jam(o.createdAt)}, {tgl(o.createdAt)} <span className="ml-1 border-l border-rule pl-2">via {o.source === "customer" ? "Pelanggan (QR)" : o.source === "waiter" ? "Pelayan" : "Kasir"}</span></p>
                </div>
                <Chip status={o.status} />
                <PayChip status={o.paymentStatus} />
                <span className="tnum font-bold">{rp(o.total)}</span>
                <button className={btnGhost} onClick={() => setReceipt(o)}>Struk</button>
                {o.status === "served" && o.paymentStatus === "paid" && (
                  <button className={btnDark} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "completed", actorRole: "cashier", actorName: actor }, { onSuccess: () => toast(`Pesanan ${o.code} ditutup.`) })}>Tutup</button>
                )}
              </div>
            ))}
            {data.orders.length === 0 && <p className="rounded-card border border-dashed border-rule bg-surface py-8 text-center text-sm text-muted">Belum ada transaksi.</p>}
          </div>
        </section>
      </div>

      {payOrder && (
        <PaymentModal
          order={payOrder}
          settings={s}
          onClose={() => setPayOrder(null)}
          onPay={(method, cash) =>
            pay.mutate(
              { orderId: payOrder.id, method, cashReceived: cash, actorName: actor },
              {
                onSuccess: (r) => {
                  toast(`Pembayaran ${payOrder.code} lunas. Ref: ${r.reference}${r.change ? ` (Kembalian ${rp(r.change)})` : ""}`);
                  setPayOrder(null);
                  const fresh = data.orders.find((o) => o.id === payOrder.id);
                  if (fresh) setReceipt({ ...fresh, paymentStatus: "paid", paymentMethod: method });
                },
              },
            )
          }
          busy={pay.isPending}
        />
      )}

      {receipt && (
        <Modal title={`Struk #${receipt.code}`} onClose={() => setReceipt(null)}>
          <pre className="overflow-x-auto rounded-card bg-paper-2 p-4 font-mono text-[13px] leading-relaxed">{receiptText(receipt)}</pre>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={`${btnGreen} flex-1`} onClick={() => printThermalReceipt(receipt, s, "80")}><AppIcon n="printer" size={16} /> Cetak Thermal 80mm</button>
            <button className={`${btnDark} flex-1`} onClick={() => printThermalReceipt(receipt, s, "58")}><AppIcon n="printer" size={16} /> Cetak Thermal 58mm</button>
          </div>
          <div className="mt-2 flex gap-2">
            <button className={`${btnGhost} flex-1`} onClick={() => downloadText(`struk-${receipt.code}.txt`, receiptText(receipt))}><AppIcon n="download" size={16} /> Unduh Struk (.txt)</button>
            <button className={btnGhost} onClick={() => setReceipt(null)}>Tutup</button>
          </div>
          <p className="mt-2 text-center text-[11px] text-muted">Cetak thermal (v1.4.0): tombol di atas membuka dialog print dengan lebar kertas 58mm/80mm. Pilih printer thermal Bluetooth/USB yang sudah terhubung/di-pair di perangkat ini sebagai printer sistem, lalu Cetak. Tidak perlu driver tambahan di aplikasi.</p>
        </Modal>
      )}
    </div>
  );
}

/* ================= ADMIN ================= */
type AdminTab = "ringkasan" | "pesanan" | "menu" | "meja" | "karyawan" | "laporan" | "pengaturan";
function AdminView({ data, adminPin }: { data: State; adminPin?: string }) {
  const [tab, setTab] = useState<AdminTab>("ringkasan");
  const tabs: { id: AdminTab; label: string; icon: string }[] = [
    { id: "ringkasan", label: "Ringkasan", icon: "chart" },
    { id: "pesanan", label: "Pesanan", icon: "receipt" },
    { id: "menu", label: "Menu", icon: "utensils" },
    { id: "meja", label: "Meja & QR", icon: "qr" },
    { id: "karyawan", label: "Karyawan", icon: "users" },
    { id: "laporan", label: "Laporan", icon: "chart" },
    { id: "pengaturan", label: "Pengaturan", icon: "gear" },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[210px_1fr]">
      <nav aria-label="Menu admin" className="flex gap-1.5 overflow-x-auto lg:sticky lg:top-20 lg:flex-col lg:overflow-visible">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} aria-pressed={tab === t.id} className={`whitespace-nowrap rounded-input px-3.5 py-2.5 text-left text-sm font-bold ${tab === t.id ? "bg-board text-on-board" : "bg-surface border border-rule"}`}>
            <AppIcon n={t.icon} size={16} /> {t.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0">
        {data.products.some((p) => (p as any).lowStock) && tab !== "menu" && (
          <button className="mb-3 w-full rounded-card border border-warn bg-warn-soft px-4 py-3 text-left text-sm font-bold text-warn-deep" onClick={() => setTab("menu")}>
            ⚠ {data.products.filter((p) => (p as any).lowStock).length} menu ditandai stok menipis oleh dapur/waiter: {data.products.filter((p) => (p as any).lowStock).map((p) => p.name).join(", ")}. Ketuk untuk menindaklanjuti.
          </button>
        )}
        {tab === "ringkasan" && <AdminOverview data={data} />}
        {tab === "pesanan" && <AdminOrders data={data} />}
        {tab === "menu" && <AdminMenu data={data} />}
        {tab === "meja" && <AdminTables data={data} />}
        {tab === "karyawan" && <AdminEmployees data={data} adminPin={adminPin} />}
        {tab === "laporan" && <AdminReports data={data} />}
        {tab === "pengaturan" && <AdminSettings data={data} />}
      </div>
    </div>
  );
}

/* Grafik penjualan (v1.10.0 fitur 31): batang SVG digambar sendiri,
   per jam hari ini / per hari 7 / 30 hari, dari pesanan lunas. */
function SalesChart({ data }: { data: State }) {
  const [mode, setMode] = useState<"jam" | "7" | "30">("jam");
  const paid = data.orders.filter((o) => o.paymentStatus === "paid" && o.paidAt != null);
  const buckets = useMemo(() => {
    const out: { label: string; value: number }[] = [];
    if (mode === "jam") {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      for (let h = 0; h < 24; h++) {
        const from = start.getTime() + h * 3600000;
        out.push({ label: `${String(h).padStart(2, "0")}`, value: paid.filter((o) => o.paidAt! >= from && o.paidAt! < from + 3600000).reduce((sum, o) => sum + o.total, 0) });
      }
    } else {
      const n = mode === "7" ? 7 : 30;
      for (let i = n - 1; i >= 0; i--) {
        const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
        out.push({ label: d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }), value: paid.filter((o) => o.paidAt! >= d.getTime() && o.paidAt! < d.getTime() + 86400000).reduce((sum, o) => sum + o.total, 0) });
      }
    }
    return out;
  }, [data.orders, mode]);
  const max = Math.max(1, ...buckets.map((b) => b.value));
  const total = buckets.reduce((sum, b) => sum + b.value, 0);
  const W = 720, H = 220, base = 190;
  const bw = W / buckets.length;
  return (
    <section className="mt-4 rounded-card border border-rule bg-surface p-4" aria-label="Grafik penjualan">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold">Grafik Penjualan</h3>
        <span className="tnum text-sm font-bold text-accent-deep">{rp(total)}</span>
        <div className="ml-auto flex gap-1.5" role="group" aria-label="Rentang grafik">
          {([["jam", "Per Jam Hari Ini"], ["7", "7 Hari"], ["30", "30 Hari"]] as const).map(([id, label]) => (
            <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)} className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${mode === id ? "bg-board text-on-board" : "bg-paper-2"}`}>{label}</button>
          ))}
        </div>
      </div>
      {total === 0 ? (
        <p className="py-12 text-center text-sm text-muted">Belum ada penjualan lunas pada rentang ini. Grafik terisi otomatis dari transaksi nyata.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`Grafik batang penjualan, total ${rp(total)}`}>
          <line x1="0" y1={base} x2={W} y2={base} stroke="var(--color-rule)" strokeWidth="1" />
          {buckets.map((b, i) => {
            const h = Math.max(b.value > 0 ? 4 : 0, (b.value / max) * 160);
            return (
              <g key={i}>
                <rect x={i * bw + bw * 0.18} y={base - h} width={bw * 0.64} height={h} rx="4" fill={b.value === max ? "var(--color-board)" : "var(--color-accent)"}>
                  <title>{b.label}: {rp(b.value)}</title>
                </rect>
                {(mode !== "30" || i % 5 === 0) && (mode !== "jam" || i % 2 === 0) && (
                  <text x={i * bw + bw / 2} y={base + 18} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{b.label}</text>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </section>
  );
}

function AdminOverview({ data }: { data: State }) {
  const paid = data.orders.filter((o) => o.paymentStatus === "paid");
  const revenue = paid.reduce((sum, o) => sum + o.total, 0);
  const active = data.orders.filter((o) => !["completed", "cancelled"].includes(o.status)).length;
  const avg = paid.length ? Math.round(revenue / paid.length) : 0;
  const days = useMemo(() => {
    const out: { hari: string; pendapatan: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const next = d.getTime() + 86400000;
      const sum = data.orders
        .filter((o) => o.paymentStatus === "paid" && o.paidAt != null && o.paidAt >= d.getTime() && o.paidAt < next)
        .reduce((s2, o) => s2 + o.total, 0);
      out.push({ hari: d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }), pendapatan: sum });
    }
    return out;
  }, [data.orders]);
  const top = [...data.products].filter((p) => p.soldCount > 0).sort((a, b) => b.soldCount - a.soldCount).slice(0, 5);
  const kpis = [
    { label: "Total Pendapatan (lunas)", value: rp(revenue) },
    { label: "Total Pesanan", value: String(data.orders.length) },
    { label: "Pesanan Aktif", value: String(active) },
    { label: "Rata-rata Order", value: rp(avg) },
  ];
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-card border border-rule bg-surface p-4">
            <p className="tnum font-display text-2xl font-bold leading-tight">{k.value}</p>
            <p className="mt-1 border-t border-rule pt-2 text-xs font-medium text-muted">{k.label}</p>
          </div>
        ))}
      </div>
      <SalesChart data={data} />
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_320px]">
        <section className="rounded-card border border-rule bg-surface p-4" aria-label="Grafik penjualan 7 hari">
          <h3 className="font-bold">Grafik Penjualan: 7 Hari Terakhir</h3>
          {revenue === 0 ? (
            <p className="py-12 text-center text-sm text-muted">Belum ada penjualan terbayar. Grafik akan terisi dari transaksi nyata yang lunas.</p>
          ) : (
            <div className="mt-3 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={days}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" />
                  <XAxis dataKey="hari" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`} />
                  <Tooltip formatter={(v) => [rp(Number(v)), "Pendapatan"]} />
                  <Area type="monotone" dataKey="pendapatan" stroke="var(--color-accent)" fill="var(--color-accent)" fillOpacity={0.18} strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
        <section className="rounded-card border border-rule bg-surface p-4" aria-label="Menu terlaris">
          <h3 className="font-bold">Menu Terlaris</h3>
          {top.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">Belum ada penjualan tercatat.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2.5">
              {top.map((p) => (
                <li key={p.id} className="flex items-center gap-2.5">
                  <ProductImg p={p} className="h-10 w-10 rounded-input object-cover" />
                  <span className="flex-1 text-sm font-medium">{p.name}</span>
                  <span className="tnum rounded-full bg-paper-2 px-2 py-0.5 text-xs font-bold">{p.soldCount} terjual</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <section className="rounded-card border border-rule bg-surface p-4" aria-label="Transaksi terbaru">
          <h3 className="font-bold">Transaksi Terbaru</h3>
          <ul className="mt-2 divide-y divide-rule">
            {data.payments.slice(0, 6).map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="font-bold">#{p.orderCode || "—"}</span>
                <span className="text-muted">{p.method.toUpperCase()} <span className="ml-1 border-l border-rule pl-2">{p.reference}</span></span>
                <span className={`tnum ml-auto font-bold ${p.amount < 0 ? "text-error" : ""}`}>{rp(p.amount)}</span>
              </li>
            ))}
            {data.payments.length === 0 && <li className="py-6 text-center text-sm text-muted">Belum ada pembayaran tercatat.</li>}
          </ul>
        </section>
        <section className="rounded-card border border-rule bg-surface p-4" aria-label="Aktivitas terbaru">
          <h3 className="font-bold">Aktivitas Terbaru</h3>
          <ul className="mt-2 divide-y divide-rule">
            {data.history.slice(0, 6).map((h) => (
              <li key={h.id} className="py-2 text-sm">
                <span className="font-bold">#{h.orderCode}</span>{" "}
                <span className="text-muted">
                  {h.actorRole === "payment" ? h.reason : `${h.fromStatus || "dibuat"} → ${h.toStatus}${h.actorName ? ` oleh ${h.actorName}` : ""}${h.reason ? `, ${h.reason}` : ""}`}
                </span>
                <span className="block text-xs text-muted">{jam(h.createdAt)}, {tgl(h.createdAt)}</span>
              </li>
            ))}
            {data.history.length === 0 && <li className="py-6 text-center text-sm text-muted">Belum ada aktivitas tercatat.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

function AdminOrders({ data }: { data: State }) {
  const transition = useAction((a: Parameters<typeof api.transitionOrder>[0]) => api.transitionOrder(a));
  const refund = useAction((a: Parameters<typeof api.refundOrder>[0]) => api.refundOrder(a));
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [filter, setFilter] = useState("semua");
  const list = data.orders.filter((o) => filter === "semua" || o.status === filter);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-bold">Semua Pesanan</h3>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <span className="text-muted">Status</span>
          <select aria-label="Filter status pesanan" className={inputCls} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="semua">Semua</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {list.map((o) => (
          <div key={o.id} className="rounded-card border border-rule bg-surface p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold">#{o.code}</p>
              <Chip status={o.status} /><PayChip status={o.paymentStatus} />
              <span className="text-xs text-muted">{o.tableLabel} <span className="ml-1 border-l border-rule pl-2">{o.orderType === "takeaway" ? "Takeaway" : "Dine-in"}</span> <span className="ml-1 border-l border-rule pl-2">dari {o.source}</span> <span className="ml-1 border-l border-rule pl-2">{jam(o.createdAt)}, {tgl(o.createdAt)}</span></span>
              <span className="tnum ml-auto font-bold">{rp(o.total)}</span>
            </div>
            <p className="mt-1 text-xs text-muted">{o.items.map((i) => `${i.productName} ×${i.qty}`).join(", ")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {!["completed", "cancelled"].includes(o.status) && (
                <button className="rounded-input bg-error-soft px-3 py-1.5 text-xs font-bold text-error" onClick={() => { setCancelId(o.id); setReason(""); }}>Batalkan</button>
              )}
              {o.paymentStatus === "paid" && (
                <button className="rounded-input bg-paper-2 px-3 py-1.5 text-xs font-bold" disabled={refund.isPending} onClick={() => refund.mutate({ orderId: o.id, reason: "Refund oleh admin", actorName: "Admin" }, { onSuccess: () => toast(`Refund ${o.code} tercatat.`) })}>Refund</button>
              )}
            </div>
            {cancelId === o.id && (
              <div className="mt-2 flex gap-2">
                <label className="sr-only" htmlFor={`cancel-${o.id}`}>Alasan pembatalan</label>
                <input id={`cancel-${o.id}`} {...FIELDS.transitionOrder.reason} className={inputCls} placeholder="Alasan pembatalan (wajib)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="whitespace-nowrap rounded-input bg-error px-3 text-[13px] font-bold text-accent-ink disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed" disabled={!reason.trim() || transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "cancelled", actorRole: "admin", actorName: "Admin", reason }, { onSuccess: () => { setCancelId(null); toast(`Pesanan ${o.code} dibatalkan.`, false); } })}>
                  Konfirmasi Batal
                </button>
              </div>
            )}
          </div>
        ))}
        {list.length === 0 && <p className="rounded-card border border-dashed border-rule bg-surface py-10 text-center text-sm text-muted">Tidak ada pesanan dengan status ini.</p>}
      </div>
    </div>
  );
}

/* ---------- Admin: Menu ---------- */
type OptRow = { name: string; price: string };
function AdminMenu({ data }: { data: State }) {
  const upsert = useAction((a: Parameters<typeof api.upsertProduct>[0]) => api.upsertProduct(a));
  const setActive = useAction((a: Parameters<typeof api.setProductActive>[0]) => api.setProductActive(a));
  const toggleAvailable = useAction((a: Parameters<typeof api.setProductAvailable>[0]) => api.setProductAvailable(a));
  const setLowStock = useAction((a: Parameters<typeof api.setLowStock>[0]) => api.setLowStock(a));
  const upsertCat = useAction((a: Parameters<typeof api.upsertCategory>[0]) => api.upsertCategory(a));
  const deleteCat = useAction((a: { id: string }) => api.deleteCategory(a), "Kategori dihapus.");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [newCat, setNewCat] = useState("");

  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [price, setPrice] = useState("");
  const [catId, setCatId] = useState("");
  const [imageKey, setImageKey] = useState<string>("");
  const [available, setAvailable] = useState(true);
  const [popular, setPopular] = useState(false);
  // v1.4.0 — HPP/biaya modal + label menu, diatur sebaris dengan nama & harga
  const [costPrice, setCostPrice] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [variants, setVariants] = useState<OptRow[]>([]);
  const [addons, setAddons] = useState<OptRow[]>([]);
  // v1.10.0: import gambar sendiri + level pedas + waktu masak
  const [imageData, setImageData] = useState<string | null>(null);
  const [spicyOption, setSpicyOption] = useState(false);
  const [cookMinutes, setCookMinutes] = useState("10");
  const onPickImage = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast("File harus gambar JPG, PNG, atau WebP.", false);
    if (file.size > 12 * 1024 * 1024) return toast("Gambar terlalu besar (maks 12MB sebelum dikompres).", false);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 800 / img.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return toast("Browser gagal memproses gambar.", false);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let quality = 0.72;
      let out = canvas.toDataURL("image/jpeg", quality);
      while (out.length > 430000 && quality > 0.35) { quality -= 0.12; out = canvas.toDataURL("image/jpeg", quality); }
      if (out.length > 450000) return toast("Gambar tetap terlalu besar setelah dikompres. Pilih gambar lain.", false);
      setImageData(out);
      toast(`Gambar terpasang (${Math.round(out.length * 0.75 / 1024)}KB setelah kompres).`);
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast("File gambar tidak bisa dibaca.", false); };
    img.src = url;
  };

  const openEdit = (p: Product | "new") => {
    if (p === "new") {
      setName(""); setDesc(""); setPrice(""); setCatId(data.categories[0]?.id ?? "");
      setImageKey(""); setAvailable(true); setPopular(false); setCostPrice(""); setTags([]);
      setImageData(null); setSpicyOption(false); setCookMinutes("10");
      setVariants([{ name: "Reguler", price: "0" }]); setAddons([]);
    } else {
      setName(p.name); setDesc(p.description); setPrice(String(p.price)); setCatId(p.categoryId);
      setImageKey(p.imageKey ?? ""); setAvailable(p.isAvailable); setPopular(p.isPopular);
      setCostPrice(String((p as any).costPrice ?? 0)); setTags((p as any).tags ?? []);
      setImageData((p as any).imageData ?? null); setSpicyOption(!!(p as any).spicyOption);
      setCookMinutes(String((p as any).cookMinutes ?? 10));
      setVariants(p.variants.map((v) => ({ name: v.name, price: String(v.priceDelta) })));
      setAddons(p.addons.map((a) => ({ name: a.name, price: String(a.price) })));
    }
    setEditing(p);
  };
  const save = () => {
    if (!name.trim()) return toast("Nama produk wajib diisi.", false);
    if (!price || Number(price) < 0) return toast("Harga produk tidak valid.", false);
    upsert.mutate(
      {
        id: editing !== "new" && editing ? editing.id : undefined,
        categoryId: catId,
        name: name.trim(),
        description: desc,
        price: Number(price),
        costPrice: Math.max(0, Number(costPrice) || 0),
        tags,
        imageKey: imageKey || null,
        imageData,
        spicyOption,
        cookMinutes: Math.max(1, Math.min(120, Number(cookMinutes) || 10)),
        isAvailable: available,
        isPopular: popular,
        variants: variants.filter((v) => v.name.trim()).map((v) => ({ name: v.name.trim(), priceDelta: Number(v.price) || 0 })),
        addons: addons.filter((a) => a.name.trim()).map((a) => ({ name: a.name.trim(), price: Number(a.price) || 0 })),
      },
      { onSuccess: () => { setEditing(null); toast("Produk tersimpan."); } },
    );
  };
  const optEditor = (rows: OptRow[], setRows: (r: OptRow[]) => void, priceLabel: string, label: string) => (
    <fieldset className="mt-3">
      <legend className="text-sm font-bold">{label}</legend>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input aria-label={`Nama ${label} ${i + 1}`} {...(label === "Variasi" ? FIELDS.upsertProduct.variants.name : FIELDS.upsertProduct.addons.name)} className={inputCls} placeholder="Nama" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <input aria-label={`${priceLabel} ${i + 1}`} {...(label === "Variasi" ? FIELDS.upsertProduct.variants.priceDelta : FIELDS.upsertProduct.addons.price)} className={`${inputCls} tnum !w-32`} placeholder={priceLabel} value={r.price} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
            <button aria-label={`Hapus ${label} ${i + 1}`} className="px-2 text-error" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <button className="self-start text-[13px] font-bold text-accent" onClick={() => setRows([...rows, { name: "", price: "0" }])}>+ Tambah {label}</button>
      </div>
    </fieldset>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-bold">Manajemen Menu</h3>
        <button className={`${btnGreen} ml-auto`} onClick={() => openEdit("new")}>+ Tambah Produk</button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-card border border-rule bg-surface p-3">
        <span className="text-sm font-bold">Kategori:</span>
        {data.categories.map((c) => (
          <span key={c.id} className="flex items-center gap-1 rounded-full bg-paper-2 py-1 pl-3 pr-1.5 text-[13px] font-medium">
            {c.name}
            <button aria-label={`Hapus kategori ${c.name}`} className="rounded-full bg-surface px-1.5 text-error" onClick={() => deleteCat.mutate({ id: c.id })}>×</button>
          </span>
        ))}
        <span className="flex gap-1.5">
          <label className="sr-only" htmlFor="new-cat">Nama kategori baru</label>
          <input id="new-cat" {...FIELDS.upsertCategory.name} className={`${inputCls} !w-44`} placeholder="Kategori baru" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <button className={btnGhost} disabled={!newCat.trim() || upsertCat.isPending} onClick={() => upsertCat.mutate({ name: newCat.trim() }, { onSuccess: () => { setNewCat(""); toast("Kategori ditambahkan."); } })}>Tambah</button>
        </span>
      </div>
      <div className="mt-3 overflow-x-auto rounded-card border border-rule bg-surface">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-rule text-xs text-muted">
              <th className="px-4 py-3">Produk</th><th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3 text-right">Harga</th><th className="px-4 py-3 text-right">HPP</th><th className="px-4 py-3 text-right">Margin</th><th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Terjual</th><th className="px-4 py-3">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {data.products.map((p) => (
              <tr key={p.id} className={`border-b border-rule last:border-0 ${!p.isActive ? "opacity-50" : ""}`}>
                <td className="px-4 py-2.5">
                  <span className="flex items-center gap-2.5"><ProductImg p={p} className="h-10 w-10 rounded-input object-cover" /><span className="font-medium">{p.name}</span></span>
                </td>
                <td className="px-4 py-2.5">{data.categories.find((c) => c.id === p.categoryId)?.name ?? "—"}</td>
                <td className="tnum px-4 py-2.5 text-right font-medium">{rp(p.price)}</td>
                <td className="tnum px-4 py-2.5 text-right text-muted">{(p as any).costPrice ? rp((p as any).costPrice) : "—"}</td>
                <td className="tnum px-4 py-2.5 text-right">{(p as any).costPrice ? <span className={(p.price - (p as any).costPrice) >= 0 ? "font-medium text-accent-deep" : "font-medium text-error"}>{rp(p.price - (p as any).costPrice)} ({p.price ? Math.round(((p.price - (p as any).costPrice) / p.price) * 100) : 0}%)</span> : <span className="text-muted">atur HPP →</span>}</td>
                <td className="px-4 py-2.5">
                  {!p.isActive ? <span className="font-medium text-muted">Nonaktif</span> : p.isAvailable ? <span className="font-medium text-accent-deep">Tersedia</span> : <span className="font-medium text-error">Habis</span>}
                  {(p as any).lowStock && <span className="ml-1.5 inline-block rounded-full bg-warn px-2 py-0.5 text-[11px] font-extrabold text-ink">Stok Menipis{(p as any).lowStockBy ? ` · ${(p as any).lowStockBy}` : ""}</span>}
                </td>
                <td className="tnum px-4 py-2.5 text-right">{p.soldCount}</td>
                <td className="px-4 py-2.5">
                  <span className="flex gap-1.5">
                    <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" onClick={() => openEdit(p)}>Edit</button>
                    {p.isActive && (
                      <button className={`rounded-input px-2.5 py-1.5 text-xs font-bold ${p.isAvailable ? "bg-error-soft text-error" : "bg-accent-soft text-accent-deep"}`} disabled={toggleAvailable.isPending} onClick={() => toggleAvailable.mutate({ id: p.id, isAvailable: !p.isAvailable }, { onSuccess: () => toast(p.isAvailable ? `"${p.name}" ditandai HABIS. Pelanggan melihat label Habis dan tidak bisa memesannya.` : `"${p.name}" tersedia lagi di halaman pelanggan.`) })}>
                        {p.isAvailable ? "Tandai Habis" : "Tersedia Lagi"}
                      </button>
                    )}
                    {(p as any).lowStock && (
                      <button className="rounded-input bg-warn-soft px-2.5 py-1.5 text-xs font-bold text-warn-deep" disabled={setLowStock.isPending} onClick={() => setLowStock.mutate({ id: p.id, lowStock: false, actorName: "Admin" }, { onSuccess: () => toast(`Tanda stok menipis "${p.name}" dibersihkan.`) })}>
                        Bersihkan Tanda
                      </button>
                    )}
                    <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" disabled={setActive.isPending} onClick={() => setActive.mutate({ id: p.id, isActive: !p.isActive }, { onSuccess: () => toast(p.isActive ? `"${p.name}" dinonaktifkan.` : `"${p.name}" diaktifkan.`) })}>
                      {p.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <Modal title={editing === "new" ? "Tambah Produk" : `Edit: ${editing.name}`} onClose={() => setEditing(null)} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="block text-sm font-bold" htmlFor="p-name">Nama Produk</label><input id="p-name" {...FIELDS.upsertProduct.name} className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className="block text-sm font-bold" htmlFor="p-price">Harga Jual (Rp)</label><input id="p-price" {...FIELDS.upsertProduct.price} className={`${inputCls} tnum mt-1`} value={price} onChange={(e) => setPrice(e.target.value)} /></div>
            <div><label className="block text-sm font-bold" htmlFor="p-cost">HPP / Biaya Modal per Porsi (Rp)</label><input id="p-cost" {...FIELDS.upsertProduct.costPrice} className={`${inputCls} tnum mt-1`} value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="0" />
              <p className="mt-1 text-xs text-muted">{Number(price) > 0 && Number(costPrice) >= 0 ? <>Margin per porsi: <strong className={(Number(price) - Number(costPrice)) >= 0 ? "text-accent-deep" : "text-error"}>{rp(Number(price) - (Number(costPrice) || 0))} ({Math.round(((Number(price) - (Number(costPrice) || 0)) / Number(price)) * 100)}%)</strong> Dipakai di Laporan Laba Kotor.</> : "Isi HPP supaya laba kotor menu ini bisa dihitung di Laporan."}</p>
            </div>
            <div><span className="block text-sm font-bold">Label Menu (untuk pelanggan)</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.entries(TAG_META).map(([k, m]) => (
                  <button key={k} type="button" aria-pressed={tags.includes(k)} onClick={() => setTags((prev) => prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k])} className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${tags.includes(k) ? "bg-accent text-accent-ink" : "bg-surface border border-rule"}`}><AppIcon n={m.icon} size={13} /> {m.id}</button>
                ))}
              </div>
            </div>
            <div><label className="block text-sm font-bold" htmlFor="p-cat">Kategori</label>
              <select id="p-cat" className={`${inputCls} mt-1`} value={catId} onChange={(e) => setCatId(e.target.value)}>
                {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div><label className="block text-sm font-bold" htmlFor="p-img">Foto Bawaan</label>
              <select id="p-img" className={`${inputCls} mt-1`} value={imageKey} onChange={(e) => setImageKey(e.target.value)}>
                <option value="">Tanpa foto (inisial)</option>
                {Object.keys(IMAGES).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <span className="block text-sm font-bold">Import Gambar Sendiri</span>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-card border border-dashed border-rule bg-paper-2 p-3">
                {imageData ? (
                  <img src={imageData} alt="Pratinjau gambar menu" className="h-20 w-20 rounded-input object-cover" />
                ) : (
                  <span className="grid h-20 w-20 place-items-center rounded-input bg-surface text-xs font-bold text-muted">Belum ada</span>
                )}
                <div className="flex flex-col gap-1.5">
                  <label className={`${btnDark} cursor-pointer text-center`} htmlFor="p-upload">Unggah Gambar dari Perangkat</label>
                  <input id="p-upload" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { onPickImage(e.target.files?.[0]); e.target.value = ""; }} />
                  {imageData && <button type="button" className={btnGhost} onClick={() => setImageData(null)}>Hapus Gambar Sendiri</button>}
                  <span className="text-[11px] text-muted">JPG/PNG/WebP, otomatis dikompres maks lebar 800px (±300KB). Menggantikan foto bawaan di halaman pelanggan.</span>
                </div>
              </div>
            </div>
            <div><label className="block text-sm font-bold" htmlFor="p-cook">Waktu Masak (menit)</label>
              <input id="p-cook" inputMode="numeric" className={`${inputCls} tnum mt-1`} value={cookMinutes} onChange={(e) => setCookMinutes(e.target.value)} />
              <p className="mt-1 text-xs text-muted">Dipakai saran urutan masak KDS + estimasi selesai pelanggan.</p>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={spicyOption} onChange={(e) => setSpicyOption(e.target.checked)} /> Bisa pilih level pedas (tidak pedas–ekstra)</label>
            </div>
            <div className="sm:col-span-2"><label className="block text-sm font-bold" htmlFor="p-desc">Deskripsi</label><input id="p-desc" {...FIELDS.upsertProduct.description} className={`${inputCls} mt-1`} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-medium">
            <label className="flex items-center gap-2"><input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} /> Tersedia hari ini</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={popular} onChange={(e) => setPopular(e.target.checked)} /> Label Favorit</label>
          </div>
          {optEditor(variants, setVariants, "Selisih harga", "Variasi")}
          {optEditor(addons, setAddons, "Harga add-on", "Add-on")}
          <button className={`${btnGreen} mt-4 w-full !py-3`} disabled={upsert.isPending} onClick={save}>Simpan Produk</button>
        </Modal>
      )}
    </div>
  );
}

/* ---------- Admin: Tables & QR ---------- */
function AdminTables({ data }: { data: State }) {
  const upsert = useAction((a: Parameters<typeof api.upsertTable>[0]) => api.upsertTable(a));
  const del = useAction((a: { id: string }) => api.deleteTable(a), "Meja dihapus.");
  const regen = useAction((a: { id: string }) => api.regenerateQr(a), "Token QR baru dibuat. QR lama tidak berlaku.");
  const [label, setLabel] = useState("");
  const [capacity, setCapacity] = useState("4");
  const [editing, setEditing] = useState<RestoTable | null>(null);
  const qrSvgText = (token: string) => {
    const wrap = document.querySelector(`[data-table-qr="${token}"]`);
    const el = wrap?.querySelector("svg") ?? document.querySelector(`svg[aria-label="Kode QR ${customerUrl(token)}"]`);
    if (!el) return "";
    const clone = el.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    return new XMLSerializer().serializeToString(clone);
  };
  return (
    <div>
      <h3 className="text-lg font-bold">Manajemen Meja &amp; QR Code</h3>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Halaman pelanggan <strong>terpisah</strong> dari aplikasi staf: setiap QR membuka halaman
        pemesanan khusus pelanggan di domain yang sama, dibedakan oleh token meja pada tautannya.
        Isi QR adalah <strong>link web lengkap</strong> (<span className="font-mono">https://&lt;domain-kamu&gt;/pesan/&lt;token&gt;</span>).
        Pelanggan cukup memindai pakai kamera HP, lalu ketuk tautan yang muncul. Pelanggan tidak masuk ke
        tampilan Pelayan / Dapur / Kasir / Admin. Karena domain ikut tertanam di dalam QR, buat &amp; cetak
        QR dari domain final kamu (jangan dari localhost).
      </p>
      <form className="mt-3 flex flex-wrap items-end gap-2 rounded-card border border-rule bg-surface p-3" onSubmit={(e) => { e.preventDefault(); if (label.trim()) upsert.mutate({ label: label.trim(), capacity: Number(capacity) || 2 }, { onSuccess: () => { setLabel(""); toast("Meja ditambahkan beserta token QR-nya."); } }); }}>
        <div><label className="block text-xs font-bold" htmlFor="t-label">Label Meja</label><input id="t-label" {...FIELDS.upsertTable.label} className={`${inputCls} mt-1`} placeholder="Meja 13" value={label} onChange={(e) => setLabel(e.target.value)} /></div>
        <div><label className="block text-xs font-bold" htmlFor="t-cap">Kapasitas</label><input id="t-cap" {...FIELDS.upsertTable.capacity} className={`${inputCls} tnum mt-1 !w-24`} value={capacity} onChange={(e) => setCapacity(e.target.value)} /></div>
        <button className={btnGreen} type="submit" disabled={upsert.isPending}>+ Tambah Meja</button>
      </form>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.tables.map((tb) => (
          <article key={tb.id} className="rounded-card border border-rule bg-surface p-4 text-center">
            <div className="flex items-center justify-between">
              <p className="font-bold">{tb.label}</p>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tb.status === "available" ? "bg-paper-2 text-muted" : tb.status === "billing" ? "bg-warn-soft text-warn-deep" : "bg-accent-soft text-accent-deep"}`}>
                {tb.status === "available" ? "Kosong" : tb.status === "billing" ? "Minta Tagihan" : "Terisi"} <span className="ml-1 border-l border-current/30 pl-2">{tb.capacity} org</span>
              </span>
            </div>
            <div className="mt-2 flex justify-center"><TableQrCode token={tb.qrToken} size={150} /></div>
            <p className="mt-1 break-all font-mono text-[11px] font-bold">{customerUrl(tb.qrToken)}</p>
            <p className="text-[11px] text-muted">Link web inilah isi QR di atas (bukan nomor/token saja). Pelanggan memindai QR ini pakai kamera HP untuk membuka halaman pemesanan {tb.label}. Halaman pelanggan terpisah; token divalidasi server sebelum sesi dibuat.</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              <button className="rounded-input bg-accent px-2.5 py-1.5 text-xs font-bold text-accent-ink" onClick={() => { window.sessionStorage.setItem("pa-staff-preview", "1"); window.location.hash = customerHash(tb.qrToken); }}>Buka Halaman Pelanggan</button>
              <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" onClick={async () => { const ok = await copyText(customerUrl(tb.qrToken)); toast(ok ? "Link pelanggan disalin. Tinggal tempel/kirim." : "Gagal menyalin link, salin manual dari teks di atas.", ok); }}><AppIcon n="link" size={13} /> Salin Link</button>
              <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" onClick={() => { const svg = qrSvgText(tb.qrToken); if (svg) downloadText(`qr-${tb.label.replace(/\s+/g, "-")}.svg`, svg, "image/svg+xml"); else toast("QR belum tampil, coba muat ulang halaman.", false); }}><AppIcon n="download" size={13} /> Unduh QR</button>
              <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" disabled={regen.isPending} onClick={() => regen.mutate({ id: tb.id })}>Buat Ulang Token</button>
              <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" onClick={() => setEditing(tb)}>Edit</button>
              <button className="rounded-input bg-error-soft px-2.5 py-1.5 text-xs font-bold text-error" disabled={del.isPending} onClick={() => del.mutate({ id: tb.id })}>Hapus</button>
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <Modal title={`Edit ${editing.label}`} onClose={() => setEditing(null)}>
          <TableEditForm table={editing} onSave={(label2, cap) => upsert.mutate({ id: editing.id, label: label2, capacity: cap }, { onSuccess: () => { setEditing(null); toast("Meja diperbarui."); } })} busy={upsert.isPending} />
        </Modal>
      )}
    </div>
  );
}
function TableEditForm({ table, onSave, busy }: { table: RestoTable; onSave: (label: string, capacity: number) => void; busy: boolean }) {
  const [label, setLabel] = useState(table.label);
  const [cap, setCap] = useState(String(table.capacity));
  return (
    <div>
      <label className="block text-sm font-bold" htmlFor="te-label">Label Meja</label>
      <input id="te-label" {...FIELDS.upsertTable.label} className={`${inputCls} mt-1`} value={label} onChange={(e) => setLabel(e.target.value)} />
      <label className="mt-3 block text-sm font-bold" htmlFor="te-cap">Kapasitas (orang)</label>
      <input id="te-cap" {...FIELDS.upsertTable.capacity} className={`${inputCls} tnum mt-1`} value={cap} onChange={(e) => setCap(e.target.value)} />
      <button className={`${btnGreen} mt-4 w-full`} disabled={busy || !label.trim()} onClick={() => onSave(label.trim(), Number(cap) || 2)}>Simpan</button>
    </div>
  );
}

/* ---------- Admin: Employees ---------- */
const ROLE_LABEL: Record<string, string> = { owner: "Owner", admin: "Admin", cashier: "Kasir", waiter: "Pelayan", kitchen: "Dapur" };
const ROLE_PERMS: Record<string, string> = {
  owner: "Semua akses: laporan, pengaturan, karyawan, menu, meja",
  admin: "Kelola menu, meja, karyawan, pesanan, laporan",
  cashier: "POS, pembayaran, struk, refund, rekap kasir",
  waiter: "Meja, pesanan siap antar, buat pesanan pelanggan",
  kitchen: "KDS: terima/tolak, masak, tandai siap",
};
function AdminEmployees({ data, adminPin }: { data: State; adminPin?: string }) {
  const queryClient = useQueryClient();
  const upsert = useAction((a: Parameters<typeof api.upsertEmployee>[0]) => api.upsertEmployee(a));
  const setActive = useAction((a: Parameters<typeof api.setEmployeeActive>[0]) => api.setEmployeeActive(a));
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [role, setRole] = useState<"cashier" | "waiter" | "kitchen" | "admin" | "owner">("waiter");
  const [editing, setEditing] = useState<State["employees"][number] | null>(null);
  const [newPinFor, setNewPinFor] = useState<{ id: string; name: string; pin: string } | null>(null);

  const pinsQuery = useQuery({
    queryKey: ["pesenaja-staff-pins", adminPin],
    queryFn: () => api.listStaffPins({ adminPin: adminPin ?? "" }),
    enabled: !!adminPin,
  });
  const pinById = new Map((pinsQuery.data?.pins ?? []).map((p) => [p.employeeId, p.pin]));

  const genPin = useMutation({
    mutationFn: async (employeeId: string) => await api.generateStaffPin({ adminPin: adminPin ?? "", employeeId }),
    onSuccess: (res, employeeId) => {
      const emp = data.employees.find((e) => e.id === employeeId);
      setNewPinFor({ id: employeeId, name: emp?.name ?? "Karyawan", pin: res.pin });
      queryClient.invalidateQueries({ queryKey: ["pesenaja-staff-pins"] });
      queryClient.invalidateQueries({ queryKey: ["pesenaja-state"] });
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Gagal membuat PIN.", false),
  });

  const addEmployee = () => {
    if (!name.trim()) {
      setNameError("Nama karyawan wajib diisi.");
      return;
    }
    setNameError("");
    upsert.mutate(
      { name: name.trim(), role },
      {
        onSuccess: (res) => {
          setName("");
          toast("Karyawan ditambahkan. PIN acak sedang dibuat…");
          if (adminPin) genPin.mutate(res.id);
        },
      },
    );
  };
  return (
    <div>
      <h3 className="text-lg font-bold">Manajemen Karyawan &amp; Role</h3>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        Setiap karyawan masuk ke aplikasi staf dengan PIN 6 digit miliknya. Buat PIN acak untuk karyawan baru atau ganti PIN yang lupa/bocor. PIN lama langsung tidak berlaku. Sampaikan PIN ke karyawan yang bersangkutan secara langsung.
      </p>
      <form className="mt-3 flex flex-wrap items-end gap-2 rounded-card border border-rule bg-surface p-3" onSubmit={(e) => { e.preventDefault(); addEmployee(); }}>
        <div className="flex-1 min-w-44"><label className="block text-xs font-bold" htmlFor="e-name">Nama Karyawan</label><input id="e-name" {...FIELDS.upsertEmployee.name} className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap" />{nameError && <p role="alert" className="mt-1 text-xs font-medium text-error">{nameError}</p>}</div>
        <div><label className="block text-xs font-bold" htmlFor="e-role">Role</label>
          <select id="e-role" className={`${inputCls} mt-1`} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <button className={btnGreen} type="submit" disabled={upsert.isPending}>+ Tambah</button>
      </form>
      <div className="mt-3 flex flex-col gap-2">
        {data.employees.map((e) => (
          <div key={e.id} className={`flex flex-wrap items-center gap-3 rounded-card border border-rule bg-surface p-3.5 ${!e.isActive ? "opacity-55" : ""}`}>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft font-bold text-accent-deep" aria-hidden>{e.name.slice(0, 1)}</span>
            <div className="flex-1">
              <p className="font-bold">{e.name} <span className="ml-1 rounded-full bg-accent-deep px-2 py-0.5 text-[11px] font-bold text-accent-ink">{ROLE_LABEL[e.role] ?? e.role}</span></p>
              <p className="text-xs text-muted">{ROLE_PERMS[e.role] ?? ""} <span className="ml-1 border-l border-rule pl-2">{e.isActive ? "Aktif" : "Nonaktif"}</span></p>
              <p className="mt-0.5 text-xs">
                <span className="font-medium text-muted">PIN Login: </span>
                {pinById.get(e.id) ? (
                  <span className="tnum font-bold text-accent-deep">{pinById.get(e.id)}</span>
                ) : e.hasPin ? (
                  <span className="font-medium text-muted">•••••• (terdaftar)</span>
                ) : (
                  <span className="font-medium text-error">Belum dibuat, karyawan belum bisa masuk</span>
                )}
              </p>
            </div>
            <button className="rounded-input bg-accent px-2.5 py-1.5 text-xs font-bold text-accent-ink disabled:bg-paper-3 disabled:text-muted disabled:cursor-not-allowed" disabled={!adminPin || genPin.isPending} onClick={() => genPin.mutate(e.id)} aria-label={`Buat PIN acak baru untuk ${e.name}`}>
              <AppIcon n="dice" size={14} /> {e.hasPin ? "Ganti PIN" : "Buat PIN Acak"}
            </button>
            <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" onClick={() => setEditing(e)}>Edit</button>
            <button className="rounded-input bg-paper-2 px-2.5 py-1.5 text-xs font-bold" disabled={setActive.isPending} onClick={() => setActive.mutate({ id: e.id, isActive: !e.isActive }, { onSuccess: () => toast(e.isActive ? `${e.name} dinonaktifkan.` : `${e.name} diaktifkan.`) })}>
              {e.isActive ? "Nonaktifkan" : "Aktifkan"}
            </button>
          </div>
        ))}
      </div>
      {editing && (
        <Modal title={`Edit Karyawan: ${editing.name}`} onClose={() => setEditing(null)}>
          <EmployeeEditForm emp={editing} onSave={(n, r) => upsert.mutate({ id: editing.id, name: n, role: r }, { onSuccess: () => { setEditing(null); toast("Karyawan diperbarui."); } })} busy={upsert.isPending} />
        </Modal>
      )}
      {newPinFor && (
        <Modal title={`PIN Baru untuk ${newPinFor.name}`} onClose={() => setNewPinFor(null)}>
          <p className="text-sm text-muted">PIN login baru sudah aktif dan PIN lama tidak berlaku lagi. Sampaikan PIN ini langsung ke {newPinFor.name}:</p>
          <p className="tnum mt-4 rounded-card bg-accent-soft py-4 text-center text-4xl font-bold tracking-[0.4em] text-accent-deep">{newPinFor.pin}</p>
          <button className={`${btnGreen} mt-4 w-full`} onClick={() => setNewPinFor(null)}>Sudah Saya Catat</button>
        </Modal>
      )}
    </div>
  );
}
function EmployeeEditForm({ emp, onSave, busy }: { emp: State["employees"][number]; onSave: (name: string, role: "owner" | "admin" | "cashier" | "waiter" | "kitchen") => void; busy: boolean }) {
  const [name, setName] = useState(emp.name);
  const [role, setRole] = useState(emp.role as "owner" | "admin" | "cashier" | "waiter" | "kitchen");
  return (
    <div>
      <label className="block text-sm font-bold" htmlFor="ee-name">Nama</label>
      <input id="ee-name" {...FIELDS.upsertEmployee.name} className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} />
      <label className="mt-3 block text-sm font-bold" htmlFor="ee-role">Role</label>
      <select id="ee-role" className={`${inputCls} mt-1`} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
        {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <p className="mt-2 text-xs text-muted">Izin role ini: {ROLE_PERMS[role]}</p>
      <button className={`${btnGreen} mt-4 w-full`} disabled={busy || !name.trim()} onClick={() => onSave(name.trim(), role)}>Simpan</button>
    </div>
  );
}

/* ---------- Admin: Reports ---------- */
function AdminReports({ data }: { data: State }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const fromTs = from ? new Date(`${from}T00:00:00`).getTime() : 0;
  const toTs = to ? new Date(`${to}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;
  const inRange = (ts: number) => ts >= fromTs && ts <= toTs;
  const orders = data.orders.filter((o) => inRange(o.createdAt));
  const paidOrders = orders.filter((o) => o.paymentStatus === "paid");
  const revenue = paidOrders.reduce((s, o) => s + o.total, 0);
  const taxTotal = paidOrders.reduce((s, o) => s + o.taxAmount, 0);
  const serviceTotal = paidOrders.reduce((s, o) => s + o.serviceAmount, 0);
  const tipTotal = paidOrders.reduce((s, o) => s + ((o as any).tipAmount ?? 0), 0);
  // Laba kotor (v1.4.0, fitur 38): dari pesanan LUNAS pada periode ini.
  // HPP per item memakai snapshot HPP saat pesanan dibuat (unitCost);
  // data lama tanpa snapshot memakai HPP produk saat ini.
  const profitRows = (() => {
    const map = new Map<string, { name: string; qty: number; revenue: number; cost: number }>();
    for (const o of paidOrders) for (const i of o.items) {
      const prod: any = data.products.find((x) => x.id === i.productId);
      const unitCost = (i as any).unitCost || prod?.costPrice || 0;
      const cur = map.get(i.productId ?? i.productName) ?? { name: i.productName, qty: 0, revenue: 0, cost: 0 };
      cur.qty += i.qty; cur.revenue += i.lineTotal; cur.cost += unitCost * i.qty;
      map.set(i.productId ?? i.productName, cur);
    }
    return [...map.values()].map((r) => ({ ...r, profit: r.revenue - r.cost, margin: r.revenue ? Math.round(((r.revenue - r.cost) / r.revenue) * 100) : 0 })).sort((a, b) => b.profit - a.profit);
  })();
  const totalCost = profitRows.reduce((s, r) => s + r.cost, 0);
  const grossProfit = profitRows.reduce((s, r) => s + r.profit, 0);
  const grossMargin = (totalCost + grossProfit) ? Math.round((grossProfit / (totalCost + grossProfit)) * 100) : 0;
  const reviews: any[] = (data as any).reviews ?? [];
  const avgRating = reviews.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) : 0;
  const byMethod = ["tunai", "qris"].map((m) => ({
    method: m,
    count: data.payments.filter((p) => p.method === m && p.status === "success" && inRange(p.createdAt)).length,
    amount: data.payments.filter((p) => p.method === m && p.status === "success" && inRange(p.createdAt)).reduce((s, p) => s + p.amount, 0),
  }));
  const exportCsv = () => {
    const rows = [
      ["Kode", "Waktu", "Meja", "Tipe", "Sumber", "Status", "Pembayaran", "Subtotal", "Diskon", "Pajak", "Service", "Tip", "Total"],
      ...orders.map((o) => [o.code, new Date(o.createdAt).toLocaleString("id-ID"), o.tableLabel, o.orderType, o.source, o.status, o.paymentStatus, o.subtotal, o.discount, o.taxAmount, o.serviceAmount, (o as any).tipAmount ?? 0, o.total].join(";")),
    ];
    downloadText("laporan-pesenaja.csv", rows.join("\n"), "text/csv");
    toast("Laporan CSV diunduh.");
  };
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <h3 className="text-lg font-bold">Laporan Penjualan</h3>
        <div className="ml-auto flex flex-wrap items-end gap-2">
          <div><label className="block text-xs font-bold" htmlFor="rep-from">Dari Tanggal</label><input id="rep-from" type="date" className={`${inputCls} mt-1`} value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="block text-xs font-bold" htmlFor="rep-to">Sampai Tanggal</label><input id="rep-to" type="date" className={`${inputCls} mt-1`} value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <button className={btnGreen} onClick={exportCsv}><AppIcon n="download" size={16} /> Export CSV</button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: "Pendapatan (lunas)", value: rp(revenue) },
          { label: "Jumlah Pesanan", value: String(orders.length) },
          { label: "Pajak Terkumpul", value: rp(taxTotal) },
          { label: "Service Charge Terkumpul", value: rp(serviceTotal) },
          { label: "Tip Pelayan Terkumpul", value: rp(tipTotal) },
          { label: "Total HPP (pesanan lunas)", value: rp(totalCost) },
          { label: `Laba Kotor (margin ${grossMargin}%)`, value: rp(grossProfit) },
          { label: "Rating Pelanggan", value: reviews.length ? `${avgRating.toFixed(1)} / 5 (${reviews.length} ulasan)` : "Belum ada ulasan" },
        ].map((k) => (
          <div key={k.label} className="rounded-card border border-rule bg-surface p-4">
            <p className="text-xs font-medium text-muted">{k.label}</p>
            <p className="tnum mt-1 text-xl font-bold">{k.value}</p>
          </div>
        ))}
      </div>
      <section className="mt-4 rounded-card border border-rule bg-surface p-4" aria-label="Laporan per metode pembayaran">
        <h4 className="font-bold">Per Metode Pembayaran</h4>
        <ul className="mt-2 divide-y divide-rule">
          {byMethod.map((m) => (
            <li key={m.method} className="flex items-center py-2 text-sm">
              <span className="font-bold">{m.method === "qris" ? "QRIS" : "Tunai"}</span>
              <span className="ml-2 text-muted">{m.count} transaksi berhasil</span>
              <span className="tnum ml-auto font-bold">{rp(m.amount)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-4 rounded-card border border-rule bg-surface p-4" aria-label="Laporan laba kotor per menu">
        <h4 className="font-bold">Laporan Laba Kotor per Menu (periode ini, pesanan lunas)</h4>
        <p className="mt-1 text-xs text-muted">Pendapatan di bawah adalah total baris item (sebelum pajak/service). HPP diatur per menu di Admin → Menu, sebaris dengan nama &amp; harga. Menu tanpa HPP (Rp 0) akan terlihat labanya 100% — isi HPP-nya dulu supaya akurat.</p>
        {profitRows.length === 0 ? <p className="py-4 text-center text-sm text-muted">Belum ada pesanan lunas pada periode ini.</p> : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead><tr className="border-b border-rule text-xs text-muted"><th className="py-2 pr-3">Menu</th><th className="py-2 pr-3 text-right">Qty</th><th className="py-2 pr-3 text-right">Pendapatan Item</th><th className="py-2 pr-3 text-right">Total HPP</th><th className="py-2 pr-3 text-right">Laba Kotor</th><th className="py-2 text-right">Margin</th></tr></thead>
              <tbody>{profitRows.map((r) => (
                <tr key={r.name} className="border-b border-rule last:border-0"><td className="py-2 pr-3 font-medium">{r.name}</td><td className="tnum py-2 pr-3 text-right">{r.qty}</td><td className="tnum py-2 pr-3 text-right">{rp(r.revenue)}</td><td className="tnum py-2 pr-3 text-right text-muted">{rp(r.cost)}</td><td className={`tnum py-2 pr-3 text-right font-bold ${r.profit >= 0 ? "text-accent-deep" : "text-error"}`}>{rp(r.profit)}</td><td className="tnum py-2 text-right">{r.margin}%</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className="mt-4 rounded-card border border-rule bg-surface p-4" aria-label="Ulasan pelanggan">
        <h4 className="font-bold">Rating &amp; Ulasan Pelanggan {reviews.length ? `(rata-rata ${avgRating.toFixed(1)}/5 dari ${reviews.length} ulasan)` : ""}</h4>
        {reviews.length === 0 ? <p className="py-4 text-center text-sm text-muted">Belum ada ulasan. Pelanggan bisa memberi rating setelah pesanannya lunas, dari tab Pesanan Saya di halaman QR.</p> : (
          <ul className="mt-2 divide-y divide-rule">{reviews.slice(0, 10).map((r) => (
            <li key={r.id} className="py-2 text-sm"><span className="text-warn-deep" aria-label={`${r.rating} dari 5 bintang`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span> <strong>#{r.orderCode}</strong> <span className="text-muted">{r.tableLabel}{r.guestName ? <span className="ml-1 border-l border-rule pl-2">{r.guestName}</span> : null} <span className="ml-1 border-l border-rule pl-2">{tgl(r.createdAt)}, {jam(r.createdAt)}</span></span>{r.comment && <p className="mt-0.5 italic text-muted">“{r.comment}”</p>}</li>
          ))}</ul>
        )}
      </section>
      <section className="mt-4 rounded-card border border-rule bg-surface p-4" aria-label="Produk terlaris pada periode">
        <h4 className="font-bold">Produk Terlaris (semua periode tercatat)</h4>
        <ul className="mt-2 divide-y divide-rule">
          {[...data.products].filter((p) => p.soldCount > 0).sort((a, b) => b.soldCount - a.soldCount).slice(0, 8).map((p) => (
            <li key={p.id} className="flex items-center py-2 text-sm">
              <span className="font-medium">{p.name}</span>
              <span className="tnum ml-auto font-bold">{p.soldCount} × {rp(p.price)}</span>
            </li>
          ))}
          {data.products.every((p) => p.soldCount === 0) && <li className="py-4 text-center text-sm text-muted">Belum ada penjualan pada periode ini.</li>}
        </ul>
      </section>
    </div>
  );
}

/* ---------- Admin: Settings ---------- */
function AdminSettings({ data }: { data: State }) {
  const s = data.settings;
  const update = useAction((a: Parameters<typeof api.updateSettings>[0]) => api.updateSettings(a), "Pengaturan tersimpan.");
  const [f, setF] = useState({
    restaurantName: s?.restaurantName ?? "",
    tagline: s?.tagline ?? "",
    address: s?.address ?? "",
    openTime: s?.openTime ?? "08:00",
    closeTime: s?.closeTime ?? "22:00",
    isOpen: s?.isOpen ?? true,
    taxPercent: s?.taxPercent ?? 11,
    servicePercent: s?.servicePercent ?? 5,
    takeawayEnabled: s?.takeawayEnabled ?? true,
    qrisEnabled: s?.qrisEnabled ?? true,
    cashEnabled: s?.cashEnabled ?? true,
  });
  if (!s) return null;
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((prev) => ({ ...prev, [k]: v }));
  return (
    <div className="max-w-2xl">
      <h3 className="text-lg font-bold">Pengaturan Restoran</h3>
      <div className="mt-3 rounded-card border border-rule bg-surface p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="block text-sm font-bold" htmlFor="s-name">Nama Restoran</label><input id="s-name" {...FIELDS.updateSettings.restaurantName} className={`${inputCls} mt-1`} value={f.restaurantName} onChange={(e) => set("restaurantName", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-tag">Tagline</label><input id="s-tag" {...FIELDS.updateSettings.tagline} className={`${inputCls} mt-1`} value={f.tagline} onChange={(e) => set("tagline", e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="block text-sm font-bold" htmlFor="s-addr">Alamat</label><input id="s-addr" {...FIELDS.updateSettings.address} className={`${inputCls} mt-1`} value={f.address} onChange={(e) => set("address", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-open">Jam Buka</label><input id="s-open" {...FIELDS.updateSettings.openTime} className={`${inputCls} mt-1`} value={f.openTime} onChange={(e) => set("openTime", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-close">Jam Tutup</label><input id="s-close" {...FIELDS.updateSettings.closeTime} className={`${inputCls} mt-1`} value={f.closeTime} onChange={(e) => set("closeTime", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-tax">Pajak (%)</label><input id="s-tax" {...FIELDS.updateSettings.taxPercent} className={`${inputCls} tnum mt-1`} value={f.taxPercent} onChange={(e) => set("taxPercent", Number(e.target.value) || 0)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-svc">Service Charge (%)</label><input id="s-svc" {...FIELDS.updateSettings.servicePercent} className={`${inputCls} tnum mt-1`} value={f.servicePercent} onChange={(e) => set("servicePercent", Number(e.target.value) || 0)} /></div>
        </div>
        <div className="mt-4 flex flex-col gap-2 text-sm font-medium">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.isOpen} onChange={(e) => set("isOpen", e.target.checked)} /> Restoran sedang buka (pelanggan dapat memesan)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.takeawayEnabled} onChange={(e) => set("takeawayEnabled", e.target.checked)} /> Aktifkan pemesanan takeaway</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.qrisEnabled} onChange={(e) => set("qrisEnabled", e.target.checked)} /> Terima pembayaran QRIS</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.cashEnabled} onChange={(e) => set("cashEnabled", e.target.checked)} /> Terima pembayaran tunai</label>
        </div>
        <button className={`${btnGreen} mt-4 w-full !py-3`} disabled={update.isPending} onClick={() => update.mutate(f)}>Simpan Pengaturan</button>
      </div>
      <div className="mt-4 rounded-card border border-warn bg-warn-soft p-4 text-sm text-warn-deep">
        <p className="font-bold">Integrasi Payment Gateway: Mode Sandbox</p>
        <p className="mt-1">Adapter pembayaran QRIS saat ini berjalan dalam mode sandbox: transaksi dibuat &amp; diverifikasi di server PesenAja dan tercatat dengan referensi sandbox. Untuk go-live, hubungkan kredensial Midtrans/Xendit (server key + webhook signature). Status pembayaran tidak pernah diubah hanya dari sisi client.</p>
        <p className="mt-2 font-bold">Arsitektur Data</p>
        <p className="mt-1">Seluruh peran berbagi satu database yang sama melalui server PesenAja: harga &amp; total selalu dihitung ulang di server, transisi status pesanan divalidasi per peran, klaim pengantaran terkunci per waiter, dan sesi meja hanya bisa ditutup bila semua pesanan selesai &amp; lunas. Sinkronisasi antar-peran berjalan otomatis setiap beberapa detik.</p>
      </div>
    </div>
  );
}
