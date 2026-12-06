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
  pending: { label: "Menunggu Konfirmasi", cls: "bg-amber-100 text-amber-800" },
  confirmed: { label: "Dikonfirmasi", cls: "bg-sky-100 text-sky-800" },
  preparing: { label: "Sedang Disiapkan", cls: "bg-orange-100 text-orange-800" },
  ready: { label: "Siap Diambil", cls: "bg-green-100 text-green-800" },
  delivering: { label: "Dalam Pengantaran", cls: "bg-blue-100 text-blue-800" },
  served: { label: "Disajikan", cls: "bg-emerald-100 text-emerald-800" },
  completed: { label: "Selesai", cls: "bg-stone-200 text-stone-700" },
  cancelled: { label: "Dibatalkan", cls: "bg-red-100 text-red-700" },
};

/* ---------- v1.4.0: Bahasa ganda ID/EN khusus halaman pelanggan ----------
   Pelanggan (termasuk tamu asing) bisa mengganti bahasa halaman QR lewat
   tombol ID | EN di bagian atas; pilihan tersimpan di perangkat pelanggan
   (localStorage). Aplikasi staf tetap Bahasa Indonesia. */
type Lang = "id" | "en";
const L: Record<string, { id: string; en: string }> = {
  welcome: { id: "Selamat Datang! 👋", en: "Welcome! 👋" },
  at: { id: "Di", en: "At" },
  open: { id: "Buka", en: "Open" },
  closed: { id: "Tutup", en: "Closed" },
  orderingFor: { id: "Anda memesan untuk", en: "You are ordering for" },
  fromQr: { id: "dari QR meja", en: "from the table QR code" },
  sessionActive: { id: "Sesi aktif", en: "Active session" },
  sessionNote: { id: "Pesanan tambahan masuk ke sesi yang sama.", en: "Additional orders join the same session." },
  connectedTo: { id: "Anda terhubung ke", en: "You are connected to" },
  viaQr: { id: "lewat QR meja. Masukkan nama (opsional), lalu mulai pesan — pesanan langsung masuk ke dapur & kasir.", en: "via the table QR code. Enter your name (optional), then start ordering — orders go straight to the kitchen & cashier." },
  yourName: { id: "Nama Anda (opsional)", en: "Your name (optional)" },
  startOrder: { id: "Mulai Pesan di", en: "Start Ordering at" },
  startShort: { id: "Mulai", en: "Start" },
  nameShort: { id: "Nama (opsional)", en: "Name (optional)" },
  cartShort: { id: "Keranjang", en: "Cart" },
  ordersShort: { id: "Pesanan", en: "Orders" },
  needHelp: { id: "Butuh bantuan pelayan? 🛎️", en: "Need a waiter? 🛎️" },
  sent: { id: "Terkirim", en: "Sent" },
  callSent: { id: "Panggilanmu sudah masuk ke pelayan — mohon tunggu, pelayan sedang menuju mejamu.", en: "Your request reached our waiter — please wait, they are on their way." },
  menu: { id: "Menu", en: "Menu" },
  myOrders: { id: "Pesanan Saya", en: "My Orders" },
  searchMenu: { id: "Cari menu favoritmu…", en: "Search your favorite food…" },
  headingLine1: { id: "Mau Makan Apa", en: "Choose Your" },
  headingLine2Pre: { id: "Hari", en: "Favorite" },
  headingRed: { id: "Ini?", en: "Food" },
  filterLabel: { id: "Filter label menu", en: "Filter menu labels" },
  favorites: { id: "Favorit", en: "Favorites" },
  favTitle: { id: "Menu Favorit", en: "Favorite Menu" },
  favEmpty: { id: "Belum ada menu favorit. Ketuk ikon hati pada kartu menu untuk menyimpannya di sini.", en: "No favorite menu yet. Tap the heart icon on a menu card to save it here." },
  seeAll: { id: "Lihat Semua", en: "See All" },
  detailTab: { id: "Detail", en: "Details" },
  reviewsTab: { id: "Ulasan", en: "Reviews" },
  noReviews: { id: "Belum ada ulasan untuk menu ini. Ulasan dari pelanggan yang memesan menu ini akan muncul di sini.", en: "No reviews for this menu yet. Reviews from customers who ordered it will appear here." },
  seeMore: { id: "Lihat selengkapnya", en: "See more" },
  seeLess: { id: "Tutup", en: "See less" },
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
  giveReview: { id: "⭐ Beri Rating & Ulasan", en: "⭐ Rate & Review" },
  heroKicker: { id: "🍛 Rasa Nusantara • Resep Keluarga", en: "🍛 Nusantara Flavours • Family Recipes" },
  ourStory: { id: "Dari dapur keluarga kami", en: "From our family kitchen" },
  storyText: { id: "Setiap masakan dimasak perlahan dengan rempah segar pilihan — seperti masakan rumah untuk keluarga sendiri.", en: "Every dish is slow-cooked with fresh, hand-picked spices — like a home-cooked meal for our own family." },
  recipeFrom: { id: "Resep keluarga", en: "Family recipe" },
  popularTitle: { id: "Menu Populer", en: "Popular Food" },
  allMenu: { id: "Semua Menu", en: "All Menu" },
  callNote: { id: "Pelayan kami siap membantu — seperti keluarga sendiri.", en: "Our waiters are happy to help — like family." },
  reviewed: { id: "⭐ Sudah diulas — terima kasih!", en: "⭐ Reviewed — thank you!" },
  status_pending: { id: "Pesananmu diterima — menunggu konfirmasi dapur.", en: "Your order was received — waiting for kitchen confirmation." },
  status_confirmed: { id: "Dikonfirmasi — dapur akan segera menyiapkan pesananmu.", en: "Confirmed — the kitchen will prepare your order shortly." },
  status_preparing: { id: "Sedang dimasak 👨‍🍳 — pesananmu lagi disiapkan dapur.", en: "Being cooked 👨‍🍳 — the kitchen is preparing your order." },
  status_ready: { id: "Siap! 🍽️ Pesananmu sudah matang dan siap diantar pelayan.", en: "Ready! 🍽️ Your order is cooked and ready to be served." },
  status_delivering: { id: "Sedang diantar — pelayan lagi menuju mejamu.", en: "On its way — the waiter is bringing it to your table." },
  status_served: { id: "Sudah disajikan — selamat menikmati! 😋", en: "Served — enjoy your meal! 😋" },
  status_completed: { id: "Selesai — terima kasih sudah makan di sini!", en: "Completed — thank you for dining with us!" },
  status_cancelled: { id: "Pesanan ini dibatalkan.", en: "This order was cancelled." },
};
const tr = (lang: Lang, key: string) => L[key]?.[lang] ?? L[key]?.id ?? key;

/* Label menu (v1.4.0, fitur 9): tags produk dari Admin, tampil sebagai
   badge di kartu menu pelanggan + bisa diketuk untuk memfilter. */
/* v1.6.0: semua lencana label memakai bahasa merah/putih yang sama —
   Best Seller terisi merah penuh, label lain merah muda dengan teks
   merah pekat. Tidak ada warna aksen lain di halaman pelanggan. */
const TAG_META: Record<string, { id: string; en: string; icon: string; cls: string }> = {
  pedas: { id: "Pedas", en: "Spicy", icon: "🌶️", cls: "bg-[#fdecef] text-[#b3001b] ring-1 ring-[#f3b7c1]" },
  "best-seller": { id: "Best Seller", en: "Best Seller", icon: "⭐", cls: "bg-[#b3001b] text-white" },
  vegetarian: { id: "Vegetarian", en: "Vegetarian", icon: "🌱", cls: "bg-[#fdecef] text-[#b3001b] ring-1 ring-[#f3b7c1]" },
  sehat: { id: "Sehat", en: "Healthy", icon: "🥗", cls: "bg-[#fdecef] text-[#b3001b] ring-1 ring-[#f3b7c1]" },
  manis: { id: "Manis", en: "Sweet", icon: "🍰", cls: "bg-[#fdecef] text-[#b3001b] ring-1 ring-[#f3b7c1]" },
  segar: { id: "Segar", en: "Fresh", icon: "🍋", cls: "bg-[#fdecef] text-[#b3001b] ring-1 ring-[#f3b7c1]" },
};
function TagBadges({ p, lang }: { p: Product; lang: Lang }) {
  const tags = [...(p.isPopular ? ["best-seller"] : []), ...(p.tags ?? [])].filter((x, i, a) => a.indexOf(x) === i);
  if (tags.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((tg) => TAG_META[tg] ? (
        <span key={tg} className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold ${TAG_META[tg].cls}`}>{TAG_META[tg].icon} {lang === "en" ? TAG_META[tg].en : TAG_META[tg].id}</span>
      ) : (
        <span key={tg} className="inline-block rounded-full bg-[#fdecef] px-2 py-0.5 text-[10px] font-extrabold text-[#8a0015] ring-1 ring-[#f3b7c1]">{tg}</span>
      ))}
    </span>
  );
}

/* Catatan per item (v1.4.0, fitur 6): chip cepat di modal detail produk —
   level pedas & permintaan umum; chip menempel ke catatan bebas item. */
const NOTE_CHIPS: { id: string; en: string }[] = [
  { id: "Tidak pedas", en: "Not spicy" },
  { id: "Pedas sedang", en: "Medium spicy" },
  { id: "Pedas", en: "Spicy" },
  { id: "Ekstra pedas 🌶️🌶️", en: "Extra spicy 🌶️🌶️" },
  { id: "Tanpa bawang", en: "No onion" },
  { id: "Tanpa kacang", en: "No peanuts" },
  { id: "Tanpa MSG", en: "No MSG" },
  { id: "Sedikit gula", en: "Less sugar" },
  { id: "Tanpa es", en: "No ice" },
  { id: "Kuah dipisah", en: "Sauce on the side" },
];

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
      ...(i.note ? [`  * ${i.note}`] : []),
      row(`  ${i.qty} x ${rp(i.unitPrice)}`, rp(i.lineTotal)),
    ]),
    line,
    row("Subtotal", rp(order.subtotal)),
    ...(order.discount ? [row("Diskon", `-${rp(order.discount)}`)] : []),
    row(`Pajak (${s.taxPercent}%)`, rp(order.taxAmount)),
    row(`Service (${s.servicePercent}%)`, rp(order.serviceAmount)),
    row("TOTAL", rp(order.total)),
    `Status: ${order.paymentStatus === "paid" ? `LUNAS (${(order.paymentMethod ?? "").toUpperCase()})` : "BELUM BAYAR"}`,
    line, ctr("Terima kasih sudah berkunjung!"), "",
  ].join("\n");
  const w = window.open("", "_blank", "width=420,height=640");
  if (!w) { toast("Popup cetak diblokir browser — izinkan popup untuk mencetak struk.", false); return; }
  w.document.write(`<html><head><title>Struk ${order.code}</title><style>@page{size:${paper}mm auto;margin:2mm}body{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:${paper === "58" ? 11 : 12}px;margin:0}pre{white-space:pre-wrap;margin:0}</style></head><body><pre>${body.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre><script>window.onload=()=>{window.print();}<\/script></body></html>`);
  w.document.close();
}

/* Zoom foto menu (v1.4.0, fitur 9): lightbox layar penuh. */
function ImageZoomModal({ p, onClose }: { p: Product; onClose: () => void }) {
  const src = p.imageKey ? IMAGES[p.imageKey] : undefined;
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/90 p-4" role="dialog" aria-label={`Foto ${p.name}`} onClick={onClose}>
      {src ? <img src={src} alt={p.name} className="max-h-[78vh] w-auto max-w-full rounded-2xl object-contain" /> : <div className="flex h-64 w-64 items-center justify-center rounded-2xl bg-[#fdecef] text-7xl font-black text-[#b3001b]">{p.name.slice(0, 1)}</div>}
      <p className="mt-3 text-center text-lg font-extrabold text-white">{p.name} • <span className="tnum">{rp(p.price)}</span></p>
      <p className="mt-1 max-w-md text-center text-sm text-white/70">{p.description}</p>
      <button className="mt-4 rounded-full bg-[var(--cust-red)] px-5 py-2 text-sm font-bold text-white" onClick={onClose}>✕ Tutup</button>
    </div>
  );
}

/* Jenis panggilan tombol "Panggil Pelayan" di halaman pelanggan (v1.3.0) */
const CALL_LABELS: Record<string, string> = {
  panggil: "🛎️ Panggil Pelayan",
  bill: "🧾 Minta Tagihan",
  tambah: "➕ Minta Tambah Pesanan",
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
  const m = STATUS[status] ?? { label: status, cls: "bg-stone-100 text-stone-700" };
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${m.cls}`}>
      {m.label}
    </span>
  );
}

function PayChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    paid: "bg-green-600 text-white",
    unpaid: "bg-red-50 text-red-600 border border-red-200",
    refunded: "bg-stone-200 text-stone-600",
  };
  const label = status === "paid" ? "Lunas" : status === "refunded" ? "Refund" : "Belum Bayar";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${map[status] ?? ""}`}>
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-label={title}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-xl sm:rounded-3xl ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <div className={`sticky top-0 flex items-center justify-between border-b bg-white px-5 py-3 ${cust ? "border-[var(--cust-line)]" : "border-[var(--border)]"}`}>
          <h3 className={cust ? "text-lg font-extrabold text-[var(--cust-ink)]" : "text-base font-bold"}>{title}</h3>
          <button aria-label="Tutup" onClick={onClose} className={`rounded-full px-3 text-lg leading-none ${cust ? "bg-[var(--cust-red-soft)] font-bold text-[var(--cust-red-dark)]" : "bg-stone-100"}`}>×</button>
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
    <div data-table-qr={token} className="inline-block rounded-xl bg-white p-2" title={url}>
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
    <svg width={size} height={size} viewBox="0 0 21 21" aria-label={`Kode QR ${token}`} className="rounded bg-white">
      <rect width="21" height="21" fill="white" />
      {cells.map((on, i) => {
        const x = i % 21;
        const y = Math.floor(i / 21);
        const fill = finder(x, y) ? finderFill(x, y) : on;
        return fill ? <rect key={i} x={x} y={y} width="1" height="1" fill="#14201a" /> : null;
      })}
    </svg>
  );
}

function ProductImg({ p, className, cust }: { p: Product; className: string; cust?: boolean }) {
  const src = p.imageKey ? IMAGES[p.imageKey] : undefined;
  if (src) return <img src={src} alt={p.name} className={className} loading="lazy" />;
  /* Placeholder tanpa foto: varian pelanggan (cust) merah muda v1.6.0;
     tampilan staf memakai placeholder lama yang tidak berubah. */
  if (cust) {
    return (
      <div className={`${className} flex items-center justify-center bg-[var(--cust-red-soft)] text-3xl font-black text-[var(--cust-red)]`} aria-label={p.name}>
        {p.name.slice(0, 1)}
      </div>
    );
  }
  return (
    <div className={`${className} flex items-center justify-center bg-[linear-gradient(135deg,#ffedd5,#fde68a)] font-display text-3xl font-black text-[#9a3412]`} aria-label={p.name}>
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
  "rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white disabled:opacity-40 hover:bg-green-800";
const btnGhost =
  "rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-40";
const btnDark =
  "rounded-xl bg-[var(--accent-dark)] px-4 py-2 text-sm font-bold text-white disabled:opacity-40";
const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]";
/* v1.6.0 MERAH PUTIH — gaya KHUSUS halaman pelanggan: tombol pil merah
   pekat + input putih membulat penuh. Komponen staf tidak memakai ini. */
const btnCust =
  "rounded-full bg-[var(--cust-red)] px-4 py-2 text-sm font-bold text-white shadow-[0_10px_20px_-10px_rgba(179,0,27,0.6)] disabled:opacity-40 hover:bg-[var(--cust-red-dark)]";
const btnCustGhost =
  "rounded-full border border-[var(--cust-line)] bg-white px-4 py-2 text-sm font-semibold text-[var(--cust-ink)] disabled:opacity-40";
const inputCust =
  "w-full rounded-full border border-[var(--cust-line)] bg-white px-4 py-2.5 text-sm text-[var(--cust-ink)] outline-none placeholder:text-[var(--cust-dim)] focus:border-[var(--cust-red)]";

/* ---------- Cart model (shared customer + POS) ---------- */
type CartLine = {
  key: string;
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
  variantName: string;
  addonNames: string[];
  note: string;
};

function totals(lines: CartLine[], taxPct: number, servicePct: number, discountPct = 0) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const discount = Math.round((subtotal * discountPct) / 100);
  const taxable = subtotal - discount;
  const tax = Math.round((taxable * taxPct) / 100);
  const service = Math.round((taxable * servicePct) / 100);
  return { subtotal, discount, tax, service, total: taxable + tax + service };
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
      <div className="rounded-3xl border border-[var(--border)] bg-white p-6 shadow-sm">
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-dark)] text-3xl" aria-hidden>🔐</span>
          <h2 className="mt-3 text-xl font-extrabold">Masuk Staf</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {restaurantName ? `${restaurantName} • ` : ""}Masukkan PIN 6 digit milikmu untuk membuka tampilan sesuai role-mu.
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
            className={`${inputCls} tnum mt-1 text-center text-2xl font-extrabold tracking-[0.5em]`}
            placeholder="••••••"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          {error && (
            <p id="staff-pin-error" role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-center text-[13px] font-semibold text-red-700">
              {error}
            </p>
          )}
          <button className={`${btnGreen} mt-4 w-full !py-3 text-base`} type="submit" disabled={login.isPending || pin.length !== 6}>
            {login.isPending ? "Memeriksa PIN…" : "Masuk"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs leading-relaxed text-[var(--dim)]">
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
    { id: "waiter", label: "Pelayan", icon: "🧑‍🍳" },
    { id: "kitchen", label: "Dapur (KDS)", icon: "👨‍🍳" },
    { id: "cashier", label: "Kasir (POS)", icon: "🧾" },
    { id: "admin", label: "Admin", icon: "📊" },
  ];

  return (
    <div className="min-h-screen">
      {!custToken && (
      <header className="sticky top-0 z-40 bg-[var(--accent-dark)] text-white shadow">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-2.5">
          <div className="flex items-center gap-2 pr-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-xl" aria-hidden>🍽️</span>
            <div className="leading-tight">
              <p className="text-[17px] font-extrabold tracking-tight">PesenAja</p>
              <p className="hidden text-[11px] text-green-200 sm:block">
                {data?.settings ? `${data.settings.restaurantName} • ${data.settings.isOpen ? "Buka" : "Tutup"} ${data.settings.openTime}–${data.settings.closeTime}` : "Solusi Restoran Terintegrasi"}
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
                  className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${role === r.id ? "bg-white text-[var(--accent-dark)]" : "bg-white/10 text-white hover:bg-white/20"}`}
                >
                  <span aria-hidden>{r.icon}</span> {r.label}
                </button>
              ))}
            </nav>
          )}
          {session && (
            <div className={`flex items-center gap-2 ${canSwitch ? "" : "ml-auto"}`}>
              <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-bold sm:flex">
                <span aria-hidden>👤</span> {session.name}
                <span className="font-semibold text-green-200">• {ROLE_LABEL[session.role] ?? session.role}</span>
              </span>
              <button
                onClick={logoutStaff}
                className="rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-white/20"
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
          <div className="py-20 text-center text-[var(--dim)]">
            <p className="text-lg font-semibold text-[var(--text)]">Menyiapkan PesenAja…</p>
            <p className="mt-1 text-sm">Memuat menu, meja, dan pesanan dari server.</p>
          </div>
        ) : state.error || !data ? (
          <div className="py-20 text-center">
            <p className="font-semibold text-red-600">Gagal memuat data dari server.</p>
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
          <div key={t.id} className={`pointer-events-auto w-full rounded-xl px-4 py-2.5 text-center text-sm font-semibold text-white shadow-lg ${t.ok ? "bg-[var(--accent-dark)]" : "bg-red-600"}`}>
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
  // v1.6.0: latar abu hangat Merah Putih menutupi seluruh halaman
  // pelanggan (body diwarnai selama gerbang pelanggan terbuka, lalu
  // dikembalikan).
  useEffect(() => {
    const prev = document.body.style.background;
    document.body.style.background = "#faf7f5";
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
    <div className="cust-page -mx-3 -mt-4 min-h-screen pb-6 pt-4 sm:-mx-4">
      {/* v1.6.1: wadah pelanggan selebar HP — maks 480px di tengah,
          padding samping konsisten 16px (ala referensi). */}
      <div className="mx-auto w-full max-w-[480px] px-4">
      {preview && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[1.25rem] bg-[var(--cust-red)] px-4 py-2.5 text-sm text-white">
          <span>
            👀 <strong>Pratinjau staf:</strong> ini halaman pelanggan yang terbuka saat QR
            meja dipindai — terpisah dari aplikasi staf.
          </span>
          <button
            className="ml-auto rounded-full bg-white px-3 py-1 text-[13px] font-bold text-[var(--cust-red-dark)]"
            onClick={backToStaff}
          >
            ← Kembali ke Aplikasi Staf
          </button>
        </div>
      )}
      {q.isPending ? (
        <div className="py-20 text-center text-[var(--cust-dim)]">
          <p className="text-xl font-extrabold text-[var(--cust-ink)]">Memuat menu…</p>
          <p className="mt-1 text-sm">Memvalidasi kode QR meja Anda.</p>
        </div>
      ) : q.error || !q.data ? (
        <div className="py-20 text-center">
          <p className="font-semibold text-[var(--cust-red)]">Gagal memuat halaman pemesanan.</p>
          <button className={`${btnCust} mt-3`} onClick={() => q.refetch()}>
            Coba Lagi
          </button>
        </div>
      ) : !q.data.valid || !q.data.table ? (
        <div className="mx-auto max-w-md py-16 text-center">
          <p className="text-5xl" aria-hidden>🚫</p>
          <h2 className="mt-3 text-xl font-extrabold text-[var(--cust-ink)]">Kode QR Tidak Valid</h2>
          <p className="mt-2 text-sm text-[var(--cust-dim)]">
            Token pada QR ini tidak dikenali — mungkin QR meja sudah dibuat ulang oleh
            restoran. Silakan minta bantuan pelayan untuk mendapatkan QR yang terbaru.
          </p>
        </div>
      ) : !q.data.settings ? (
        <div className="py-20 text-center text-[var(--cust-dim)]">
          <p className="text-lg font-extrabold text-[var(--cust-ink)]">Restoran belum siap menerima pesanan.</p>
          <p className="mt-1 text-sm">Silakan hubungi staf restoran.</p>
        </div>
      ) : (
        <CustomerView data={q.data} token={token} />
      )}
      </div>
    </div>
  );
}

/* Kartu menu pelanggan v1.6.0 (referensi @interface_vault): putih,
   radius besar ±20px, bayangan lembut; foto di atas; ikon hati garis di
   kanan atas foto = favorit LOKAL pelanggan (tersimpan di perangkat,
   tanpa akun/API); nama tebal gelap; kategori abu kecil; harga merah;
   tombol "+" merah kecil membulat. Menu habis tampil redup berlabel
   "Habis" dan tidak bisa dipesan. */
function CustMenuCard({
  p,
  lang,
  categoryName,
  isFav,
  canOrder,
  onToggleFav,
  onOpen,
}: {
  p: Product;
  lang: Lang;
  categoryName: string;
  isFav: boolean;
  canOrder: boolean;
  onToggleFav: () => void;
  onOpen: () => void;
}) {
  const soldOut = !p.isAvailable;
  return (
    <article className="cust-card cust-rise relative flex h-full flex-col overflow-hidden rounded-[20px]">
      <div className="relative aspect-[4/3] overflow-hidden">
        <button className="block h-full w-full" onClick={onOpen} aria-label={`Lihat detail ${p.name}`}>
          <ProductImg p={p} cust className={`h-full w-full object-cover ${soldOut ? "opacity-60 grayscale" : ""}`} />
        </button>
        <button
          onClick={onToggleFav}
          aria-pressed={isFav}
          aria-label={isFav ? `Hapus ${p.name} dari favorit` : `Simpan ${p.name} ke favorit`}
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-md"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill={isFav ? "#b3001b" : "none"} stroke="#b3001b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>
        {soldOut && (
          <span className="absolute left-2 top-2 rounded-full bg-[var(--cust-red)] px-2.5 py-1 text-[11px] font-extrabold text-white">
            {tr(lang, "soldOut")}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <button className="text-left" onClick={onOpen}>
          <h3 className="cust-clamp2 min-h-[2.55em] text-[15px] font-bold leading-[1.28] text-[var(--cust-ink)]">{p.name}</h3>
        </button>
        <p className="mt-0.5 truncate text-xs text-[var(--cust-dim)]">{categoryName}</p>
        <div className="mt-1.5 flex min-h-[22px] flex-wrap items-center gap-1.5">
          <TagBadges p={p} lang={lang} />
          {p.soldCount > 0 && (
            <span className="text-[11px] font-bold text-[var(--cust-red)]">🔥 {p.soldCount}× {tr(lang, "orderedTimes")}</span>
          )}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <p className="tnum text-[15px] font-extrabold text-[var(--cust-red)]">{rp(p.price)}</p>
          <button
            className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--cust-red)] text-lg font-bold leading-none text-white disabled:opacity-40"
            disabled={soldOut || !canOrder}
            onClick={onOpen}
            aria-label={`Tambah ${p.name} ke keranjang`}
          >
            +
          </button>
        </div>
      </div>
    </article>
  );
}

/* ================= CUSTOMER ================= */
function CustomerView({ data, token }: { data: CustomerState; token: string }) {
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
  const [cartOpen, setCartOpen] = useState(false);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [tab, setTab] = useState<"menu" | "pesanan">("menu");
  // v1.4.0 — bahasa pelanggan (ID/EN), zoom foto, ulasan, filter label.
  // v1.6.1: bahasa BAWAAN selalu Bahasa Indonesia ("id") — pengunjung baru
  // tidak pernah langsung berbahasa Inggris. Pilihan tersimpan hanya
  // dibaca bila pelanggan sendiri pernah mengetuk tombol ID/EN, dan
  // localStorage "pa-cust-lang" HANYA ditulis di changeLang (saat tombol
  // diketuk), tidak pernah otomatis.
  const [lang, setLang] = useState<Lang>(() => { try { return window.localStorage.getItem("pa-cust-lang") === "en" ? "en" : "id"; } catch { return "id"; } });
  const changeLang = (l: Lang) => { setLang(l); try { window.localStorage.setItem("pa-cust-lang", l); } catch { /* abaikan */ } };
  const [zoomProduct, setZoomProduct] = useState<Product | null>(null);
  const [reviewOrder, setReviewOrder] = useState<Order | null>(null);
  const [tagFilter, setTagFilter] = useState<string>("semua");
  // v1.6.0 — favorit lokal pelanggan (ikon hati di kartu menu): murni
  // perangkat ini (localStorage), tanpa akun & tanpa API baru. Tombol
  // filter bulat merah membuka panel filter label (Pedas/Best Seller/…).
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
  const [favOnly, setFavOnly] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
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
            toast("Panggilanmu sudah terkirim — pelayan sedang menuju mejamu.");
          } else if (type === "bill") {
            toast("Tagihan diminta — pelayan/kasir akan datang ke mejamu.");
          } else {
            toast("Pelayan dipanggil — mohon tunggu sebentar, ya.");
          }
        },
      },
    );
  };

  // Menu habis (isAvailable=false): sejak v1.6.0 DITAMPILKAN ke pelanggan
  // dengan lencana "Habis" yang jelas dan TIDAK bisa dipesan (kartu &
  // detail menonaktifkan tombol tambah) — server tetap menolak pesanan
  // menu habis sebagai pengaman, sama seperti sebelumnya. Menu nonaktif
  // (isActive=false) tetap tidak ditampilkan sama sekali.
  const activeProducts = data.products.filter((p) => p.isActive);
  const filtered = activeProducts.filter(
    (p) =>
      (cat === "semua" || p.categoryId === cat) &&
      (tagFilter === "semua" || p.tags?.includes(tagFilter) || (tagFilter === "best-seller" && p.isPopular)) &&
      (!favOnly || favs.has(p.id)) &&
      p.name.toLowerCase().includes(query.toLowerCase()),
  );
  // Baris "Menu Populer" — logika data sama seperti v1.5.0 ("Paling
  // Disukai Keluarga"): menu populer / paling laris dari katalog, kini
  // hanya yang masih tersedia (yang habis tampil di grid berlabel Habis).
  const popular = [...activeProducts]
    .filter((p) => p.isAvailable && (p.isPopular || (p.soldCount ?? 0) > 0))
    .sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0))
    .slice(0, 6);
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? "";
  // Ulasan untuk tab "Ulasan" di detail produk: ulasan yang terhubung ke
  // produk ini (productId langsung, atau lewat pesanan yang memuat
  // produk ini) dari data yang sudah dikirim server — tanpa API baru.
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
  const t = s ? totals(cart, s.taxPercent, s.servicePercent) : null;
  const cartCount = cart.reduce((n, l) => n + l.qty, 0);
  const myTable = table;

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

  const checkout = (note: string) => {
    if (!s || !t) return;
    if (!sessionId) {
      toast("Mulai sesi meja dulu sebelum checkout.", false);
      return;
    }
    createOrder.mutate(
      {
        source: "customer",
        orderType: "dine_in",
        tableId,
        sessionId: sessionId ?? undefined,
        customerName: guestName || undefined,
        note: note || undefined,
        items: cart.map((l) => ({
          productId: l.productId,
          qty: l.qty,
          variantName: l.variantName || undefined,
          addonNames: l.addonNames,
          note: l.note || undefined,
        })),
      },
      {
        onSuccess: (r) => {
          setCart([]);
          setCartOpen(false);
          setLastOrderId(r.orderId);
          setTab("pesanan");
          toast(`Pesanan ${r.code} berhasil dibuat!`);
        },
      },
    );
  };

  if (!s || !table) return null;
  return (
    /* v1.6.1: akar tampilan pelanggan SENGAJA tanpa animasi transform
       (cust-rise) — animasi transform pada leluhur merusak position:
       fixed keturunannya (pil navigasi & modal jadi menempel di dasar
       konten, bukan melayang di layar). Kartu tetap memakai cust-rise. */
    <div className="w-full pb-32">
      {/* Kepala halaman — v1.6.0 MERAH PUTIH (referensi @interface_vault),
          diketatkan di v1.6.1: SATU baris kepala (avatar resto bulat +
          nama/tagline di kiri, tombol bahasa ID/EN kecil di kanan), lalu
          judul besar dua baris dengan SATU kata merah, dan satu baris
          kecil status buka + alamat. Chip meja pindah ke bar sesi ramping
          di bawahnya. Hanya halaman pelanggan. */}
      <header>
        {/* v1.6.1: kepala halaman SATU baris ala referensi — avatar bulat
            + nama & tagline resto di kiri, SATU elemen ringkas di kanan
            (tombol bahasa ID/EN kecil, sepadan ikon lonceng referensi).
            Status buka & alamat dilipat ke satu baris kecil di bawah
            judul, bukan baris-baris terpisah. */}
        <div className="flex items-center gap-3">
          <img src={imgNasiGoreng} alt={s.restaurantName} className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-[var(--cust-red-soft)]" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-extrabold text-[var(--cust-ink)]">{s.restaurantName}</p>
            <p className="truncate text-xs text-[var(--cust-dim)]">{s.tagline}</p>
          </div>
          <span className="flex shrink-0 overflow-hidden rounded-full border border-[var(--cust-line)] bg-white text-[10px] font-extrabold" role="group" aria-label="Language / Bahasa">
            <button onClick={() => changeLang("id")} aria-pressed={lang === "id"} className={`px-2 py-1 ${lang === "id" ? "bg-[var(--cust-red)] text-white" : "text-[var(--cust-dim)]"}`}>ID</button>
            <button onClick={() => changeLang("en")} aria-pressed={lang === "en"} className={`px-2 py-1 ${lang === "en" ? "bg-[var(--cust-red)] text-white" : "text-[var(--cust-dim)]"}`}>EN</button>
          </span>
        </div>
        <h1 className="mt-3.5 text-[27px] font-black leading-[1.14] tracking-tight text-[var(--cust-ink)]">
          {tr(lang, "headingLine1")}<br />{tr(lang, "headingLine2Pre")} <span className="text-[var(--cust-red)]">{tr(lang, "headingRed")}</span>
        </h1>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--cust-dim)]">
          <span className={`shrink-0 font-bold ${s.isOpen ? "text-[var(--cust-red-dark)]" : "text-[var(--cust-red)]"}`}>{s.isOpen ? `● ${tr(lang, "open")} • ${s.openTime}–${s.closeTime}` : `● ${tr(lang, "closed")}`}</span>
          <span aria-hidden>·</span>
          <span className="truncate">📍 {s.address}</span>
        </p>
      </header>

      {/* Sesi meja dari QR — meja terkunci oleh token, tidak dipilih
          manual. v1.6.1: TIDAK lagi blok kartu besar (referensi tidak
          punya blok seperti itu) — kini SATU baris ramping: chip meja +
          input nama kecil + tombol "Mulai" merah ringkas (target tinggi
          ≤ ±52px). Fungsi & validasi mulai sesi TIDAK berubah. */}
      <section className="mt-3.5">
        {sessionId && myTable ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-full bg-[var(--cust-red-soft)] px-4 py-2.5 text-[13px] ring-1 ring-[#f3b7c1]">
            <span className="font-bold text-[var(--cust-red-dark)]">✓ {tr(lang, "sessionActive")}: {myTable.label}</span>
            <span className="text-[var(--cust-dim)]">{tr(lang, "sessionNote")}</span>
          </div>
        ) : (
          <form
            className="cust-card flex items-center gap-2 rounded-full py-1.5 pl-2 pr-1.5"
            onSubmit={(e) => { e.preventDefault(); startSession(); }}
          >
            <span className="shrink-0 rounded-full bg-[var(--cust-red)] px-3 py-1.5 text-xs font-extrabold text-white">🍽️ {table.label}</span>
            <label className="sr-only" htmlFor="cust-name">Nama Anda</label>
            <input id="cust-name" {...FIELDS.openSession.guestName} className="min-w-0 flex-1 bg-transparent px-1 text-sm text-[var(--cust-ink)] outline-none placeholder:text-[var(--cust-dim)]" placeholder={tr(lang, "nameShort")} value={guestName} onChange={(e) => setGuestName(e.target.value)} />
            <button type="submit" className={`${btnCust} shrink-0 whitespace-nowrap`} disabled={openSession.isPending} aria-label={`${tr(lang, "startOrder")} ${table.label}`}>
              {tr(lang, "startShort")}
            </button>
          </form>
        )}

        {/* Panggil Pelayan (v1.3.0) — tampil saat sesi meja aktif */}
        {sessionId && (
          <div className="cust-card mt-3 rounded-[20px] p-3.5">
            <p className="text-[15px] font-extrabold text-[var(--cust-ink)]">{tr(lang, "needHelp")}</p>
            <p className="mt-0.5 text-xs text-[var(--cust-dim)]">{tr(lang, "callNote")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {["panggil", "tambah", "bill"].map((type) => {
                const sent = pendingCalls.some((c: any) => c.type === type);
                return (
                  <button
                    key={type}
                    className={`${sent ? btnCustGhost : btnCust} !py-1.5 text-[13px]`}
                    disabled={sent || callWaiter.isPending}
                    onClick={() => callService(type)}
                  >
                    {sent ? `✓ Terkirim: ${CALL_LABELS[type]}` : CALL_LABELS[type]}
                  </button>
                );
              })}
            </div>
            {pendingCalls.length > 0 && (
              <p className="mt-2 text-xs font-semibold text-[var(--cust-red-dark)]">
                Panggilanmu sudah masuk ke pelayan ({pendingCalls.map((c: any) => `${CALL_LABELS[c.type] ?? c.type} • ${jam(c.createdAt)}`).join(", ")}) — mohon tunggu, pelayan sedang menuju mejamu.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Pencarian + filter + kategori ala referensi: kolom cari putih
          membulat penuh berbayang lembut, tombol filter BULAT MERAH di
          sampingnya (membuka filter label), lalu pil kategori geser. */}
      {tab === "menu" && (
        <>
          <div className="mt-4 flex flex-nowrap items-center gap-2.5">
            <label className="sr-only" htmlFor="search-menu">Cari menu</label>
            <div className="min-w-0 flex-1">
              <input id="search-menu" className={`${inputCust} shadow-[0_8px_20px_-12px_rgba(28,25,23,0.35)]`} placeholder={tr(lang, "searchMenu")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <button
              onClick={() => setFilterOpen((v) => !v)}
              aria-pressed={filterOpen}
              aria-label={tr(lang, "filterLabel")}
              className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--cust-red)] text-white shadow-[0_10px_20px_-10px_rgba(179,0,27,0.7)]"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <line x1="4" y1="7" x2="20" y2="7" /><circle cx="9" cy="7" r="2.4" fill="var(--cust-red)" />
                <line x1="4" y1="17" x2="20" y2="17" /><circle cx="15" cy="17" r="2.4" fill="var(--cust-red)" />
              </svg>
              {tagFilter !== "semua" && <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-white ring-2 ring-[var(--cust-red)]" aria-hidden />}
            </button>
          </div>
          {filterOpen && (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={tr(lang, "filterLabel")}>
              {Object.entries(TAG_META).map(([k, m]) => (
                <button key={k} onClick={() => setTagFilter(tagFilter === k ? "semua" : k)} aria-pressed={tagFilter === k} className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold ${tagFilter === k ? "bg-[var(--cust-red)] text-white shadow" : "bg-white text-[var(--cust-ink)] ring-1 ring-[var(--cust-line)]"}`}>{m.icon} {lang === "en" ? m.en : m.id}</button>
              ))}
            </div>
          )}
          <div className="cust-scroll-x mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Kategori menu">
            <button onClick={() => setCat("semua")} aria-pressed={cat === "semua"} className={`whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-bold ${cat === "semua" ? "bg-[var(--cust-red)] text-white shadow" : "bg-white text-[var(--cust-ink)] ring-1 ring-[var(--cust-line)]"}`}>{tr(lang, "all")}</button>
            {data.categories.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={`whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-bold ${cat === c.id ? "bg-[var(--cust-red)] text-white shadow" : "bg-white text-[var(--cust-ink)] ring-1 ring-[var(--cust-line)]"}`}>{c.name}</button>
            ))}
          </div>
          {popular.length > 0 && cat === "semua" && tagFilter === "semua" && !query && !favOnly && (
            <section aria-label={tr(lang, "popularTitle")} className="mt-5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xl font-extrabold text-[var(--cust-ink)]">{tr(lang, "popularTitle")}</h3>
                <button onClick={() => document.getElementById("cust-all-menu")?.scrollIntoView({ behavior: "smooth" })} className="text-[13px] font-bold text-[var(--cust-red)]">{tr(lang, "seeAll")} →</button>
              </div>
              <div className="cust-scroll-x cust-pop-row mt-2.5 flex gap-3 overflow-x-auto pb-2">
                {popular.map((p) => (
                  <div key={p.id} className="w-[154px] flex-none">
                    <CustMenuCard p={p} lang={lang} categoryName={catName(p.categoryId)} isFav={favs.has(p.id)} canOrder={!!s.isOpen} onToggleFav={() => toggleFav(p.id)} onOpen={() => setDetail(p)} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {filtered.length === 0 ? (
            <p className="py-14 text-center text-sm text-[var(--cust-dim)]">{favOnly ? tr(lang, "favEmpty") : tr(lang, "noMenu")}</p>
          ) : (
            <>
              <h3 id="cust-all-menu" className="mt-5 text-xl font-extrabold text-[var(--cust-ink)]">{favOnly ? tr(lang, "favTitle") : tr(lang, "allMenu")}</h3>
              <div className="mt-3 grid grid-cols-2 items-stretch gap-3">
                {filtered.map((p) => (
                  <CustMenuCard key={p.id} p={p} lang={lang} categoryName={catName(p.categoryId)} isFav={favs.has(p.id)} canOrder={!!s.isOpen} onToggleFav={() => toggleFav(p.id)} onOpen={() => setDetail(p)} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === "pesanan" && (
        <div className="mt-4 flex flex-col gap-3">
          {myOrders.length === 0 ? (
            <div className="rounded-[24px] border-2 border-dashed border-[var(--cust-line)] bg-white py-14 text-center">
              <p className="text-4xl" aria-hidden>🧾</p>
              <p className="mt-2 text-lg font-extrabold text-[var(--cust-ink)]">{tr(lang, "noOrders")}</p>
              <p className="text-sm text-[var(--cust-dim)]">{tr(lang, "noOrdersNote")}</p>
            </div>
          ) : (
            myOrders.map((o) => (
              <OrderCard key={o.id} order={o} onPay={() => setPayOrder(o)} showPay lang={lang} reviewed={reviewedOrderIds.has(o.id)} onReview={() => setReviewOrder(o)} />
            ))
          )}
        </div>
      )}

      {/* Navigasi bawah melayang — v1.6.0: pil merah pekat melayang ala
          referensi, ikon putih: Menu, Favorit (menyaring menu favorit),
          Keranjang (membuka modal keranjang & checkout yang sama seperti
          sebelumnya, dengan lencana jumlah), dan Pesanan (tab lacak
          status). Selalu tampil agar jalur checkout tetap jelas. */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-4"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 14px)" }}
        aria-label="Navigasi pelanggan"
      >
        <div
          className="flex items-stretch gap-1 rounded-full bg-[linear-gradient(180deg,var(--cust-red),var(--cust-red-dark))] p-1.5 shadow-[0_18px_36px_-12px_rgba(138,0,21,0.65)]"
          style={{ width: "min(92vw, 430px)" }}
        >
          <button
            onClick={() => { setTab("menu"); setFavOnly(false); }}
            aria-pressed={tab === "menu" && !favOnly}
            aria-label={tr(lang, "menu")}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-white ${tab === "menu" && !favOnly ? "bg-white/25" : ""}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 9.5 12 3l9 6.5V20a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 20z" /><path d="M9 21v-8h6v8" />
            </svg>
            <span className="text-[10px] font-bold leading-none">{tr(lang, "menu")}</span>
          </button>
          <button
            onClick={() => { setTab("menu"); setFavOnly(true); }}
            aria-pressed={tab === "menu" && favOnly}
            aria-label={tr(lang, "favorites")}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-white ${tab === "menu" && favOnly ? "bg-white/25" : ""}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill={tab === "menu" && favOnly ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
            <span className="text-[10px] font-bold leading-none">{tr(lang, "favorites")}</span>
          </button>
          <button
            onClick={() => setCartOpen(true)}
            aria-label={t ? `${tr(lang, "viewCart")} ${cartCount} ${tr(lang, "items")}, ${rp(t.total)}` : tr(lang, "viewCart")}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-white"
          >
            <span className="relative">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="9" cy="21" r="1.6" /><circle cx="19" cy="21" r="1.6" /><path d="M2.5 3h2l2.6 12.4a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L21.5 7H6" />
              </svg>
              {cartCount > 0 && (
                <span key={cartCount} className="cust-pop absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-extrabold text-[var(--cust-red)]">
                  {cartCount}
                </span>
              )}
            </span>
            <span className="text-[10px] font-bold leading-none">{tr(lang, "cartShort")}</span>
          </button>
          <button
            onClick={() => setTab("pesanan")}
            aria-pressed={tab === "pesanan"}
            aria-label={tr(lang, "myOrders")}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-white ${tab === "pesanan" ? "bg-white/25" : ""}`}
          >
            <span className="relative">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M6 2.5h12V21l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21z" /><path d="M9 7.5h6M9 11.5h6" />
              </svg>
              {myOrders.length > 0 && (
                <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-extrabold text-[var(--cust-red)]">
                  {myOrders.length}
                </span>
              )}
            </span>
            <span className="text-[10px] font-bold leading-none">{tr(lang, "ordersShort")}</span>
          </button>
        </div>
      </nav>

      {zoomProduct && <ImageZoomModal p={zoomProduct} onClose={() => setZoomProduct(null)} />}
      {reviewOrder && (
        <ReviewModal order={reviewOrder} lang={lang} busy={submitReview.isPending} onClose={() => setReviewOrder(null)}
          onSubmit={(rating, comment) => submitReview.mutate({ qrToken: token, orderId: reviewOrder.id, rating, comment, guestName: guestName || undefined }, { onSuccess: () => { setReviewOrder(null); toast(lang === "en" ? "Thank you for your review! ⭐" : "Terima kasih atas ulasannya! ⭐"); } })} />
      )}
      {detail && (
        <ProductDetailModal
          lang={lang}
          onZoom={() => setZoomProduct(detail)}
          product={detail}
          categoryName={catName(detail.categoryId)}
          reviews={reviewsFor(detail)}
          onClose={() => setDetail(null)}
          onAdd={(line) => {
            setCart((c) => {
              const found = c.find((l) => l.key === line.key);
              if (found) return c.map((l) => (l.key === line.key ? { ...l, qty: l.qty + line.qty } : l));
              return [...c, line];
            });
            setDetail(null);
            toast(`${line.name} ditambahkan ke keranjang.`);
          }}
        />
      )}

      {cartOpen && t && s && (
        <CartModal
          lines={cart}
          setLines={setCart}
          totals={t}
          taxPct={s.taxPercent}
          servicePct={s.servicePercent}
          onClose={() => setCartOpen(false)}
          onCheckout={checkout}
          busy={createOrder.isPending}
          checkoutLabel="Checkout"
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
                  toast(`Pembayaran berhasil! Ref: ${r.reference}${r.change ? ` • Kembalian ${rp(r.change)}` : ""}`);
                  setPayOrder(null);
                },
              },
            )
          }
          busy={pay.isPending}
        />
      )}
    </div>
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
      <p className="text-center text-sm text-[var(--dim)]">{en ? "How was your meal? Tap the stars:" : "Gimana makanannya? Ketuk bintangnya:"}</p>
      <div className="mt-2 flex justify-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} bintang`} onClick={() => setRating(n)} className={`text-4xl leading-none ${n <= rating ? "text-[var(--cust-red)]" : "text-stone-300"}`}>★</button>
        ))}
      </div>
      <p className="mt-1 text-center text-sm font-bold">{["", en ? "Poor" : "Kurang", en ? "Fair" : "Biasa", en ? "Good" : "Lumayan", en ? "Great" : "Enak", en ? "Excellent!" : "Mantap!"][rating]}</p>
      <label className="mt-3 block text-sm font-bold" htmlFor="review-comment">{en ? "Comment (optional)" : "Komentar (opsional)"}</label>
      <textarea id="review-comment" className={`${inputCust} !rounded-3xl mt-1`} rows={3} maxLength={500} placeholder={en ? "Tasty food, friendly waiter…" : "Makanannya enak, pelayannya ramah…"} value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className={`${btnCust} mt-3 w-full !py-3`} disabled={busy} onClick={() => onSubmit(rating, comment)}>{busy ? (en ? "Sending…" : "Mengirim…") : (en ? "Send Review ⭐" : "Kirim Ulasan ⭐")}</button>
    </Modal>
  );
}

function ProductDetailModal({
  product,
  onClose,
  onAdd,
  lang = "id",
  onZoom,
  categoryName = "",
  reviews = [],
}: {
  product: Product;
  onClose: () => void;
  onAdd: (line: CartLine) => void;
  lang?: Lang;
  onZoom?: () => void;
  categoryName?: string;
  reviews?: { id: string; rating: number; comment: string; guestName: string; createdAt: number }[];
}) {
  const [variant, setVariant] = useState(product.variants[0]?.name ?? "");
  const [addons, setAddons] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [dtab, setDtab] = useState<"detail" | "ulasan">("detail");
  const [descOpen, setDescOpen] = useState(false);
  const v = product.variants.find((x) => x.name === variant);
  const unit =
    product.price +
    (v?.priceDelta ?? 0) +
    product.addons.filter((a) => addons.includes(a.name)).reduce((s, a) => s + a.price, 0);
  const soldOut = !product.isAvailable;
  const en = lang === "en";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-label={product.name}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] bg-white shadow-xl sm:rounded-[2rem]">
        {/* Panel merah raksasa ala referensi (v1.6.0): merah pekat dengan
            sudut bawah sangat membulat, foto besar di tengah (ketuk untuk
            zoom, sama seperti sebelumnya), tombol kembali bulat putih. */}
        <div className="relative rounded-b-[2.5rem] bg-[var(--cust-red)] px-5 pb-6 pt-5">
          <div className="flex items-start justify-between">
            <button onClick={onClose} aria-label={en ? "Back" : "Kembali"} className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg font-bold text-[var(--cust-ink)] shadow">←</button>
            <button onClick={onZoom} aria-label={en ? `Enlarge photo of ${product.name}` : `Perbesar foto ${product.name}`} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-lg font-bold leading-none text-white">⋮</button>
          </div>
          <button className="mt-3 block w-full" onClick={onZoom} aria-label={en ? `Enlarge photo of ${product.name}` : `Perbesar foto ${product.name}`}>
            <ProductImg p={product} cust className="h-56 w-full rounded-[1.75rem] object-cover shadow-2xl" />
          </button>
          {soldOut && <span className="absolute bottom-9 left-8 rounded-full bg-white px-3 py-1 text-xs font-extrabold text-[var(--cust-red)]">{tr(lang, "soldOut")}</span>}
        </div>
        <div className="px-5 pt-4">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-xl font-extrabold leading-snug text-[var(--cust-ink)]">{product.name}</h3>
            <p className="tnum whitespace-nowrap text-lg font-extrabold text-[var(--cust-red)]">{rp(product.price)}</p>
          </div>
          <p className="mt-0.5 text-sm text-[var(--cust-dim)]">{categoryName}</p>
          <span className="mt-2 block"><TagBadges p={product} lang={lang} /></span>
          {/* Tab pil Detail | Ulasan ala referensi */}
          <div className="mt-4 flex gap-2" role="tablist" aria-label="Detail produk">
            <button role="tab" aria-selected={dtab === "detail"} onClick={() => setDtab("detail")} className={`rounded-full px-5 py-2 text-sm font-bold ${dtab === "detail" ? "bg-[var(--cust-red)] text-white" : "bg-[var(--cust-red-soft)] text-[var(--cust-red-dark)]"}`}>{tr(lang, "detailTab")}</button>
            <button role="tab" aria-selected={dtab === "ulasan"} onClick={() => setDtab("ulasan")} className={`rounded-full px-5 py-2 text-sm font-bold ${dtab === "ulasan" ? "bg-[var(--cust-red)] text-white" : "bg-[var(--cust-red-soft)] text-[var(--cust-red-dark)]"}`}>{tr(lang, "reviewsTab")}{reviews.length > 0 ? ` (${reviews.length})` : ""}</button>
          </div>
        </div>
        <div className="px-5 pb-4">
          {dtab === "detail" ? (
            <>
              <p className={`mt-3 text-sm leading-relaxed text-[var(--cust-dim)] ${descOpen ? "" : "line-clamp-3"}`}>{product.description}</p>
              <button className="mt-1 text-sm font-bold text-[var(--cust-red)]" onClick={() => setDescOpen((x) => !x)}>{descOpen ? tr(lang, "seeLess") : tr(lang, "seeMore")}</button>
      {product.variants.length > 0 && (
        <fieldset className="mt-4">
          <legend className="text-sm font-bold">Pilihan Variasi</legend>
          <div className="mt-2 flex flex-col gap-1.5">
            {product.variants.map((x) => (
              <label key={x.name} className="flex cursor-pointer items-center gap-2 rounded-2xl border border-[var(--cust-line)] bg-white px-3 py-2 text-sm">
                <input type="radio" name="variant" checked={variant === x.name} onChange={() => setVariant(x.name)} />
                <span className="flex-1">{x.name}</span>
                <span className="tnum text-[var(--dim)]">{x.priceDelta ? `+${rp(x.priceDelta)}` : "Termasuk"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {product.addons.length > 0 && (
        <fieldset className="mt-4">
          <legend className="text-sm font-bold">Pilihan Tambahan</legend>
          <div className="mt-2 flex flex-col gap-1.5">
            {product.addons.map((a) => (
              <label key={a.name} className="flex cursor-pointer items-center gap-2 rounded-2xl border border-[var(--cust-line)] bg-white px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={addons.includes(a.name)}
                  onChange={(e) => setAddons((prev) => (e.target.checked ? [...prev, a.name] : prev.filter((n) => n !== a.name)))}
                />
                <span className="flex-1">{a.name}</span>
                <span className="tnum text-[var(--dim)]">+{rp(a.price)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="mt-4">
        <legend className="text-sm font-bold">{lang === "en" ? "Quick Notes (spice level, etc.)" : "Catatan Cepat (level pedas, dll.)"}</legend>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {NOTE_CHIPS.map((c) => {
            const label = lang === "en" ? c.en : c.id;
            const active = note.split(", ").includes(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={active} onClick={() => setNote((prev) => { const parts = prev.split(", ").filter(Boolean); return parts.includes(c.id) ? parts.filter((x) => x !== c.id).join(", ") : [...parts, c.id].join(", "); })} className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${active ? "bg-[var(--cust-red)] text-white" : "bg-white border border-[var(--cust-line)] text-[var(--cust-ink)]"}`}>{label}</button>
            );
          })}
        </div>
      </fieldset>
      <label className="mt-4 block text-sm font-bold" htmlFor="item-note">{lang === "en" ? "Special Note" : "Catatan Khusus"}</label>
      <input id="item-note" {...FIELDS.createOrder.items.note} className={`${inputCust} mt-1`} placeholder={lang === "en" ? "Example: no onion, sauce on the side" : "Contoh: tanpa bawang, kuah dipisah"} value={note} onChange={(e) => setNote(e.target.value)} />
            </>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              {reviews.length === 0 ? (
                <p className="rounded-3xl bg-[var(--cust-red-soft)] px-4 py-6 text-center text-sm font-semibold text-[var(--cust-red-dark)]">{tr(lang, "noReviews")}</p>
              ) : (
                reviews.map((r) => (
                  <article key={r.id} className="rounded-3xl border border-[var(--cust-line)] p-3.5">
                    <p className="text-[var(--cust-red)]" role="img" aria-label={`${r.rating} dari 5 bintang`}>
                      {"★".repeat(r.rating)}<span className="text-[#eadbd8]">{"★".repeat(5 - r.rating)}</span>
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--cust-ink)]">{r.comment || "—"}</p>
                    <p className="mt-1 text-xs text-[var(--cust-dim)]">{r.guestName || (en ? "Customer" : "Pelanggan")} • {tgl(r.createdAt)}</p>
                  </article>
                ))
              )}
            </div>
          )}
        </div>
        {/* Stepper jumlah + tombol tambah ala referensi: lingkaran merah
            − / + dan pil merah besar berisi total baris. Menu habis tidak
            bisa ditambah (server juga menolak). */}
        <div className="sticky bottom-0 flex items-center gap-3 border-t border-[var(--cust-line)] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <button aria-label="Kurangi jumlah" className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cust-red)] text-lg font-bold text-white disabled:opacity-40" disabled={soldOut} onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
            <span className="tnum w-6 text-center font-extrabold" aria-label="Jumlah">{qty}</span>
            <button aria-label="Tambah jumlah" className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cust-red)] text-lg font-bold text-white disabled:opacity-40" disabled={soldOut} onClick={() => setQty((q) => Math.min(99, q + 1))}>+</button>
          </div>
          <button
            className="flex-1 rounded-full bg-[var(--cust-red)] px-4 py-3 text-sm font-bold text-white shadow-[0_10px_20px_-10px_rgba(179,0,27,0.6)] disabled:opacity-40 hover:bg-[var(--cust-red-dark)]"
            disabled={soldOut}
            onClick={() =>
              onAdd({
                key: `${product.id}|${variant}|${addons.slice().sort().join(",")}|${note}`,
                productId: product.id,
                name: product.name,
                unitPrice: unit,
                qty,
                variantName: variant,
                addonNames: addons,
                note,
              })
            }
          >
            {soldOut ? tr(lang, "soldOut") : `Tambah ke Keranjang • ${rp(unit * qty)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function CartModal({
  lines,
  setLines,
  totals: t,
  taxPct,
  servicePct,
  onClose,
  onCheckout,
  busy,
  checkoutLabel,
  extra,
}: {
  lines: CartLine[];
  setLines: (l: CartLine[]) => void;
  totals: ReturnType<typeof totals>;
  taxPct: number;
  servicePct: number;
  onClose: () => void;
  onCheckout: (note: string) => void;
  busy: boolean;
  checkoutLabel: string;
  extra?: ReactNode;
}) {
  const [note, setNote] = useState("");
  return (
    <Modal title="Keranjang" onClose={onClose} cust>
      {lines.length === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--cust-dim)]">Keranjang kosong.</p>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {lines.map((l) => (
              <div key={l.key} className="flex items-start gap-3 rounded-3xl border border-[var(--cust-line)] bg-white p-3">
                <div className="flex-1">
                  <p className="text-sm font-bold">{l.name}</p>
                  <p className="text-xs text-[var(--dim)]">
                    {l.variantName && `${l.variantName} • `}
                    {l.addonNames.length > 0 && `+ ${l.addonNames.join(", ")} • `}
                    {rp(l.unitPrice)}
                  </p>
                  {l.note && <p className="text-xs italic text-[var(--dim)]">“{l.note}”</p>}
                </div>
                <div className="flex items-center gap-1.5">
                  <button aria-label={`Kurangi ${l.name}`} className="h-8 w-8 rounded-full bg-[var(--cust-red-soft)] font-bold text-[var(--cust-red-dark)]" onClick={() => setLines(lines.map((x) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0))}>−</button>
                  <span className="tnum w-5 text-center text-sm font-bold">{l.qty}</span>
                  <button aria-label={`Tambah ${l.name}`} className="h-8 w-8 rounded-full bg-[var(--cust-red-soft)] font-bold text-[var(--cust-red-dark)]" onClick={() => setLines(lines.map((x) => (x.key === l.key ? { ...x, qty: Math.min(99, x.qty + 1) } : x)))}>+</button>
                </div>
                <p className="tnum w-20 text-right text-sm font-bold">{rp(l.unitPrice * l.qty)}</p>
                <button aria-label={`Hapus ${l.name}`} className="text-red-500" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>🗑️</button>
              </div>
            ))}
          </div>
          <label className="mt-4 block text-sm font-bold" htmlFor="order-note">Catatan Pesanan</label>
          <input id="order-note" {...FIELDS.createOrder.note} className={`${inputCust} mt-1`} placeholder="Contoh: semua tidak pedas" value={note} onChange={(e) => setNote(e.target.value)} />
          {extra}
          <dl className="mt-4 space-y-1 border-t border-dashed border-[var(--cust-line)] pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-[var(--cust-dim)]">Subtotal</dt><dd className="tnum">{rp(t.subtotal)}</dd></div>
            {t.discount > 0 && <div className="flex justify-between text-[var(--cust-red-dark)]"><dt>Diskon</dt><dd className="tnum">−{rp(t.discount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-[var(--cust-dim)]">Pajak ({taxPct}%)</dt><dd className="tnum">{rp(t.tax)}</dd></div>
            <div className="flex justify-between"><dt className="text-[var(--cust-dim)]">Service Charge ({servicePct}%)</dt><dd className="tnum">{rp(t.service)}</dd></div>
            <div className="flex justify-between border-t border-[var(--cust-line)] pt-2 text-lg font-black text-[var(--cust-ink)]"><dt>Total</dt><dd className="tnum">{rp(t.total)}</dd></div>
          </dl>
          <p className="mt-2 text-[11px] text-[var(--cust-dim)]">Total final dihitung ulang &amp; divalidasi server dari katalog saat pesanan dibuat.</p>
          <button className={`${btnCust} mt-3 w-full !py-3`} disabled={busy} onClick={() => onCheckout(note)}>
            {busy ? "Memproses…" : checkoutLabel}
          </button>
        </>
      )}
    </Modal>
  );
}

const TRACK_STEPS = ["pending", "confirmed", "preparing", "ready", "delivering", "served"];
function OrderCard({ order, onPay, showPay, lang = "id", reviewed, onReview }: { order: Order; onPay?: () => void; showPay?: boolean; lang?: Lang; reviewed?: boolean; onReview?: () => void }) {
  const stepIdx = TRACK_STEPS.indexOf(order.status);
  return (
    <article className="cust-card rounded-[24px] p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-lg font-extrabold text-[var(--cust-ink)]">#{order.code}</p>
        {/* Pil status merah/putih khusus pelanggan (v1.6.0) — komponen
            Chip/PayChip bersama staf tidak diubah. */}
        <span className="inline-block rounded-full bg-[var(--cust-red-soft)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--cust-red-dark)]">{STATUS[order.status]?.label ?? order.status}</span>
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${order.paymentStatus === "paid" ? "bg-[var(--cust-red)] text-white" : order.paymentStatus === "refunded" ? "bg-stone-200 text-stone-600" : "border border-[var(--cust-red)] bg-white text-[var(--cust-red)]"}`}>
          {order.paymentStatus === "paid" ? "Lunas" : order.paymentStatus === "refunded" ? "Refund" : "Belum Bayar"}
        </span>
        <span className="ml-auto text-xs text-[var(--cust-dim)]">{order.tableLabel} • {jam(order.createdAt)} • {tgl(order.createdAt)}</span>
      </div>
      <ul className="mt-2 space-y-0.5 text-sm">
        {order.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2">
            <span>{i.productName} ×{i.qty}{i.variantName ? ` (${i.variantName})` : ""}{i.addons.length > 0 ? ` + ${i.addons.map((a) => a.name).join(", ")}` : ""}</span>
            <span className="tnum text-[var(--cust-dim)]">{rp(i.lineTotal)}</span>
          </li>
        ))}
      </ul>
      {order.note && <p className="mt-1 text-xs italic text-[var(--cust-dim)]">{tr(lang, "noteLabel")}: {order.note}</p>}
      {/* Lacak status (v1.4.0, fitur 4): banner status berbahasa sederhana
          + jam dibuat; langkah rinci ada di garis kemajuan di bawah. Data
          menyegarkan otomatis tiap 4 detik dari server. Sejak v1.6.0
          banner & garis kemajuan memakai bahasa merah/putih yang sama. */}
      {order.status !== "cancelled" && (
        <p className="mt-2 rounded-2xl bg-[var(--cust-red-soft)] px-3 py-2 text-sm font-bold text-[var(--cust-red-dark)] ring-1 ring-[#f3b7c1]" role="status">
          📍 {tr(lang, `status_${order.status}`)} <span className="font-semibold text-[var(--cust-dim)]">• {jam(order.createdAt)}</span>
        </p>
      )}
      {order.status === "cancelled" && <p className="mt-1 text-xs font-semibold text-[var(--cust-red)]">Dibatalkan: {order.cancelReason}</p>}
      {order.status !== "cancelled" && (
        <ol className="mt-3 flex items-center gap-1" aria-label="Kemajuan pesanan">
          {TRACK_STEPS.map((st, i) => (
            <li key={st} className="flex flex-1 items-center gap-1">
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${i <= stepIdx ? "bg-[var(--cust-red)] text-white" : "bg-[#f3e9e7] text-[var(--cust-dim)]"}`}>
                {i < stepIdx || order.status === "completed" ? "✓" : i + 1}
              </span>
              {i < TRACK_STEPS.length - 1 && <span className={`h-0.5 flex-1 ${i < stepIdx ? "bg-[var(--cust-red)]" : "bg-[var(--cust-line)]"}`} />}
            </li>
          ))}
        </ol>
      )}
      <div className="mt-2 flex items-center justify-between border-t border-dashed border-[var(--cust-line)] pt-2">
        <span className="text-sm text-[var(--cust-dim)]">Total</span>
        <span className="tnum text-lg font-black text-[var(--cust-red)]">{rp(order.total)}</span>
      </div>
      {showPay && order.paymentStatus === "unpaid" && order.status !== "cancelled" && (
        <button className={`${btnCust} mt-2 w-full !py-2.5`} onClick={onPay}>{tr(lang, "payNow")}</button>
      )}
      {order.paymentStatus === "paid" && (
        <p className="mt-2 rounded-2xl bg-[var(--cust-red-soft)] px-3 py-2 text-center text-sm font-bold text-[var(--cust-red-dark)] ring-1 ring-[#f3b7c1]">
          {tr(lang, "paidOk")}{order.paymentMethod ? ` ${tr(lang, "via")} ${order.paymentMethod.toUpperCase()}` : ""}
        </p>
      )}
      {showPay && order.paymentStatus === "paid" && order.status !== "cancelled" && (reviewed ? (
        <p className="mt-2 text-center text-sm font-bold text-[var(--cust-red)]">{tr(lang, "reviewed")}</p>
      ) : onReview ? (
        <button className="mt-2 w-full rounded-full bg-[var(--cust-red)] px-4 py-2 text-sm font-extrabold text-white shadow" onClick={onReview}>{tr(lang, "giveReview")}</button>
      ) : null)}
    </article>
  );
}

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
      <p className={`text-center text-sm ${cust ? "text-[var(--cust-dim)]" : "text-[var(--dim)]"}`}>Total Tagihan • #{order.code}</p>
      <p className={`tnum text-center text-3xl font-extrabold ${cust ? "text-[var(--cust-red)]" : ""}`}>{rp(order.total)}</p>
      <div className="mt-4 flex gap-2">
        <button onClick={() => setMethod("qris")} disabled={!settings.qrisEnabled} aria-pressed={method === "qris"} className={`flex-1 rounded-full px-3 py-2 text-sm font-bold ${method === "qris" ? (cust ? "bg-[var(--cust-red)] text-white" : "bg-[var(--accent-dark)] text-white") : (cust ? "bg-[var(--cust-red-soft)] text-[var(--cust-ink)]" : "bg-[var(--surface-alt)]")} disabled:opacity-40`}>QRIS</button>
        <button onClick={() => setMethod("tunai")} disabled={!settings.cashEnabled} aria-pressed={method === "tunai"} className={`flex-1 rounded-full px-3 py-2 text-sm font-bold ${method === "tunai" ? (cust ? "bg-[var(--cust-red)] text-white" : "bg-[var(--accent-dark)] text-white") : (cust ? "bg-[var(--cust-red-soft)] text-[var(--cust-ink)]" : "bg-[var(--surface-alt)]")} disabled:opacity-40`}>Tunai</button>
      </div>
      {method === "qris" ? (
        <div className="mt-4 text-center">
          <p className="text-lg font-extrabold tracking-widest">QRIS</p>
          <div className="mt-2 flex justify-center"><QrPattern token={`PESENAJA-${order.code}-${order.total}`} size={180} /></div>
          <p className="mt-2 text-xs text-[var(--dim)]">Scan QR untuk membayar melalui aplikasi e-wallet / m-banking Anda.</p>
          <div className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${cust ? "bg-[var(--cust-red-soft)] text-[var(--cust-red-dark)]" : "bg-amber-50 text-amber-800"}`}>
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
          {cashNum >= order.total && <p className="tnum mt-2 text-sm font-bold text-[var(--accent)]">Kembalian: {rp(cashNum - order.total)}</p>}
          {cashNum > 0 && cashNum < order.total && <p className="mt-2 text-sm font-semibold text-red-600">Kurang {rp(order.total - cashNum)}</p>}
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
          <input id={`ob-search-${source}`} className={`${inputCls} max-w-xs`} placeholder="🔍 Cari menu…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="flex gap-1.5" role="tablist" aria-label="Kategori">
            <button onClick={() => setCat("semua")} aria-pressed={cat === "semua"} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${cat === "semua" ? "bg-[var(--accent)] text-white" : "bg-white border border-[var(--border)]"}`}>Semua</button>
            {data.categories.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${cat === c.id ? "bg-[var(--accent)] text-white" : "bg-white border border-[var(--border)]"}`}>{c.name}</button>
            ))}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => (
            <button key={p.id} onClick={() => addQuick(p)} disabled={!p.isAvailable} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white text-left disabled:opacity-50" aria-label={`Tambah ${p.name} ke pesanan`}>
              <ProductImg p={p} className="h-24 w-full object-cover" />
              <div className="p-2.5">
                <p className="text-[13px] font-bold leading-snug">{p.name}</p>
                <p className="tnum text-[13px] font-extrabold text-[var(--accent)]">{rp(p.price)}</p>
                {!p.isAvailable && <p className="text-[11px] font-bold text-red-500">Habis</p>}
              </div>
            </button>
          ))}
          {products.length === 0 && <p className="col-span-full py-8 text-center text-sm text-[var(--dim)]">Tidak ada produk pada kategori ini.</p>}
        </div>
      </div>
      <aside className="h-fit rounded-3xl border border-[var(--border)] bg-white p-4 lg:sticky lg:top-20">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold">Pesanan ({cart.reduce((n, l) => n + l.qty, 0)})</h3>
          {cart.length > 0 && <button className="text-xs font-bold text-red-500" onClick={() => setCart([])}>Hapus Semua</button>}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => setOrderType("dine_in")} aria-pressed={orderType === "dine_in"} className={`rounded-xl px-2 py-2 text-[13px] font-bold ${orderType === "dine_in" ? "bg-[var(--accent)] text-white" : "bg-[var(--surface-alt)]"}`}>Dine-in</button>
          <button onClick={() => setOrderType("takeaway")} disabled={!s.takeawayEnabled} aria-pressed={orderType === "takeaway"} className={`rounded-xl px-2 py-2 text-[13px] font-bold ${orderType === "takeaway" ? "bg-[var(--accent)] text-white" : "bg-[var(--surface-alt)]"} disabled:opacity-40`}>Takeaway</button>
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
              <span className="flex-1 font-semibold">{l.name} <span className="tnum text-[var(--dim)]">×{l.qty}</span></span>
              <button aria-label={`Kurangi ${l.name}`} className="h-7 w-7 rounded-full bg-[var(--surface-alt)] font-bold" onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty - 1 } : x)).filter((x) => x.qty > 0))}>−</button>
              <button aria-label={`Tambah ${l.name}`} className="h-7 w-7 rounded-full bg-[var(--surface-alt)] font-bold" onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, qty: x.qty + 1 } : x)))}>+</button>
              <span className="tnum w-[74px] text-right font-bold">{rp(l.unitPrice * l.qty)}</span>
            </li>
          ))}
          {cart.length === 0 && <li className="py-4 text-center text-sm text-[var(--dim)]">Ketuk produk untuk menambahkan.</li>}
        </ul>
        {withDiscount && (
          <div className="mt-3">
            <label className="block text-xs font-bold" htmlFor={`ob-disc-${source}`}>Diskon (%) — sesuai izin kasir</label>
            <input id={`ob-disc-${source}`} {...FIELDS.createOrder.discountPercent} className={`${inputCls} tnum mt-1`} value={discountPct || ""} onChange={(e) => setDiscountPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} placeholder="0" />
          </div>
        )}
        <dl className="mt-3 space-y-1 border-t border-dashed border-[var(--border)] pt-3 text-sm">
          <div className="flex justify-between"><dt className="text-[var(--dim)]">Subtotal</dt><dd className="tnum">{rp(t.subtotal)}</dd></div>
          {t.discount > 0 && <div className="flex justify-between text-green-700"><dt>Diskon</dt><dd className="tnum">−{rp(t.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-[var(--dim)]">Pajak ({s.taxPercent}%)</dt><dd className="tnum">{rp(t.tax)}</dd></div>
          <div className="flex justify-between font-extrabold"><dt>Total</dt><dd className="tnum">{rp(t.total)}</dd></div>
        </dl>
        <button className={`${btnGreen} mt-3 w-full !py-3`} disabled={createOrder.isPending || cart.length === 0} onClick={submit}>
          {source === "cashier" ? "Buat Pesanan" : "Buat Pesanan untuk Pelanggan"}
        </button>
      </aside>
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
  const closeSession = useAction((a: { sessionId: string }) => api.closeSession(a), "Sesi ditutup — meja kembali tersedia.");
  const resolveCall = useAction((a: { callId: string; actorName?: string }) => api.resolveServiceCall(a), "Panggilan ditandai selesai ditangani.");
  const pendingServiceCalls = (data.serviceCalls ?? []).filter((c: any) => c.status === "pending");

  const active = data.orders.filter((o) => !["completed", "cancelled"].includes(o.status));
  const ready = data.orders.filter((o) => o.status === "ready");
  const delivering = data.orders.filter((o) => o.status === "delivering" && o.claimedBy === me);
  const occupied = data.tables.filter((t) => t.status !== "available").length;
  const notifications = data.history.filter((h) => h.actorRole === "kitchen-notify").slice(0, 5);
  const stats = [
    { label: "Meja Terisi", value: occupied, color: "text-[var(--accent)]" },
    { label: "Meja Kosong", value: data.tables.length - occupied, color: "text-green-600" },
    { label: "Pesanan Aktif", value: active.length, color: "text-orange-600" },
    { label: "Siap Ambil", value: ready.length, color: "text-[var(--accent)]" },
    { label: "Sedang Saya Antar", value: delivering.length, color: "text-blue-600" },
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-extrabold">Halo, {me.split(" ")[0]}! 👋</h2>
        {!actorName && (
          <label className="ml-auto flex items-center gap-2 text-sm">
            <span className="font-semibold text-[var(--dim)]">Bertugas sebagai</span>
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
          <div key={x.label} className="rounded-2xl border border-[var(--border)] bg-white p-4">
            <p className="text-xs font-semibold text-[var(--dim)]">{x.label}</p>
            <p className={`tnum mt-1 text-3xl font-extrabold ${x.color}`}>{x.value}</p>
          </div>
        ))}
      </div>

      {pendingServiceCalls.length > 0 && (
        <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-sm font-bold text-amber-900">🛎️ Panggilan Pelanggan ({pendingServiceCalls.length} menunggu)</p>
          <ul className="mt-2 flex flex-col gap-2">
            {pendingServiceCalls.map((c: any) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm">
                <span className="font-bold">{c.tableLabel}</span>
                <span>{CALL_LABELS[c.type] ?? c.type}{c.guestName ? ` — ${c.guestName}` : ""}</span>
                <span className="text-xs text-[var(--dim)]">pukul {jam(c.createdAt)}</span>
                <button className={`${btnGreen} ml-auto !py-1 text-xs`} disabled={resolveCall.isPending} onClick={() => resolveCall.mutate({ callId: c.id, actorName: me })}>
                  Sudah Ditangani ✓
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {notifications.length > 0 && (
        <div className="mt-4 rounded-2xl border border-green-200 bg-green-50 px-4 py-3">
          <p className="text-sm font-bold text-green-900">🔔 Panggilan dari Dapur</p>
          <ul className="mt-1 space-y-0.5 text-sm text-green-900">
            {notifications.map((n) => (
              <li key={n.id}>#{n.orderCode} — {n.reason} <span className="text-green-700">({jam(n.createdAt)})</span></li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_380px]">
        <section aria-label="Status meja">
          <h3 className="font-extrabold">Status Meja</h3>
          <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {data.tables.map((tb) => {
              const sesOrders = data.orders.filter((o) => o.tableId === tb.id && o.sessionId === tb.openSessionId);
              const sesTotal = sesOrders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + o.total, 0);
              return (
                <button key={tb.id} onClick={() => setTableDetail(tb)} className={`rounded-2xl border p-3 text-left ${tb.status === "available" ? "border-[var(--border)] bg-white" : tb.status === "billing" ? "border-orange-300 bg-orange-50" : "border-green-300 bg-green-50"}`} aria-label={`Detail ${tb.label}`}>
                  <p className="font-extrabold">{tb.label.replace("Meja ", "T")}</p>
                  <p className="text-xs text-[var(--dim)]">{tb.capacity} orang{sesTotal > 0 && <> • <span className="tnum">{rp(sesTotal)}</span></>}</p>
                  <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${tb.status === "available" ? "bg-stone-100 text-stone-600" : tb.status === "billing" ? "bg-orange-500 text-white" : "bg-[var(--accent)] text-white"}`}>
                    {tb.status === "available" ? "Kosong" : tb.status === "billing" ? "Minta Tagihan" : "Terisi"}
                  </span>
                </button>
              );
            })}
          </div>

          <h3 className="mt-6 font-extrabold">Siap Diantar &amp; Sedang Diantar</h3>
          <div className="mt-2 flex flex-col gap-2">
            {ready.length === 0 && delivering.length === 0 && (
              <p className="rounded-2xl border border-dashed border-[var(--border)] bg-white py-8 text-center text-sm text-[var(--dim)]">Belum ada pesanan yang siap diantar.</p>
            )}
            {ready.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-green-200 bg-white p-3.5">
                <div className="flex-1">
                  <p className="font-bold">#{o.code} • {o.tableLabel}</p>
                  <p className="text-xs text-[var(--dim)]">{o.items.map((i) => `${i.productName} (${i.qty})`).join(", ")}</p>
                  {o.note && <p className="text-xs italic text-[var(--dim)]">Catatan: {o.note}</p>}
                  {o.claimedBy && <p className="text-xs font-semibold text-orange-600">Sudah diklaim {o.claimedBy}</p>}
                </div>
                <button className={btnGreen} disabled={!!o.claimedBy || transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "delivering", actorRole: "waiter", actorName: me }, { onSuccess: () => toast(`Pesanan ${o.code} Anda ambil — silakan antar ke ${o.tableLabel}.`) })}>
                  Ambil Pesanan
                </button>
              </div>
            ))}
            {delivering.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-3.5">
                <div className="flex-1">
                  <p className="font-bold">#{o.code} • {o.tableLabel}</p>
                  <p className="text-xs text-[var(--dim)]">{o.items.map((i) => `${i.productName} (${i.qty})`).join(", ")}</p>
                </div>
                <button className={btnDark} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "served", actorRole: "waiter", actorName: me }, { onSuccess: () => toast(`Pesanan ${o.code} terkonfirmasi disajikan.`) })}>
                  Konfirmasi Sudah Diantar
                </button>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Pesanan terbaru">
          <h3 className="font-extrabold">Pesanan Terbaru</h3>
          <div className="mt-2 flex flex-col gap-2">
            {data.orders.slice(0, 8).map((o) => (
              <div key={o.id} className="rounded-2xl border border-[var(--border)] bg-white p-3.5">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold">#{o.code}</p>
                  <Chip status={o.status} />
                  <span className="ml-auto text-xs text-[var(--dim)]">{o.tableLabel} • {jam(o.createdAt)}</span>
                </div>
                <p className="mt-1 text-xs text-[var(--dim)]">{o.items.map((i) => `${i.productName} ×${i.qty}`).join(", ")}</p>
                <div className="mt-1 flex items-center gap-2">
                  <PayChip status={o.paymentStatus} />
                  <span className="tnum ml-auto text-sm font-bold">{rp(o.total)}</span>
                </div>
              </div>
            ))}
            {data.orders.length === 0 && <p className="rounded-2xl border border-dashed border-[var(--border)] bg-white py-8 text-center text-sm text-[var(--dim)]">Belum ada pesanan hari ini.</p>}
          </div>
          <h3 className="mt-5 font-extrabold">Riwayat Pengantaran Saya</h3>
          <ul className="mt-2 flex flex-col gap-1.5">
            {data.history.filter((h) => h.toStatus === "served" && h.actorName === me).slice(0, 6).map((h) => (
              <li key={h.id} className="rounded-xl bg-white px-3 py-2 text-sm">✓ #{h.orderCode} diantar pukul {jam(h.createdAt)}</li>
            ))}
            {data.history.filter((h) => h.toStatus === "served" && h.actorName === me).length === 0 && (
              <li className="text-sm text-[var(--dim)]">Belum ada pengantaran tercatat atas nama Anda.</li>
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
          <p className="text-sm text-[var(--dim)]">Kapasitas {tableDetail.capacity} orang • Token QR: <span className="font-mono">{tableDetail.qrToken}</span></p>
          <div className="mt-3 flex justify-center"><TableQrCode token={tableDetail.qrToken} size={160} /></div>
          <p className="mt-1 text-center text-[11px] text-[var(--dim)]">QR ini berisi link web lengkap — pindai pakai kamera HP untuk membuka:</p>
          <p className="break-all text-center font-mono text-[11px] font-bold">{customerUrl(tableDetail.qrToken)}</p>
          {tableDetail.openSessionId ? (
            <>
              <h4 className="mt-4 text-sm font-bold">Pesanan pada sesi aktif</h4>
              <div className="mt-2 flex flex-col gap-2">
                {data.orders.filter((o) => o.sessionId === tableDetail.openSessionId).map((o) => (
                  <div key={o.id} className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-sm">
                    <span className="font-bold">#{o.code}</span><Chip status={o.status} /><PayChip status={o.paymentStatus} />
                    <span className="tnum ml-auto font-bold">{rp(o.total)}</span>
                  </div>
                ))}
                {data.orders.filter((o) => o.sessionId === tableDetail.openSessionId).length === 0 && <p className="text-sm text-[var(--dim)]">Belum ada pesanan di sesi ini.</p>}
              </div>
              <button className={`${btnDark} mt-4 w-full`} disabled={closeSession.isPending} onClick={() => closeSession.mutate({ sessionId: tableDetail.openSessionId! }, { onSuccess: () => setTableDetail(null) })}>
                Tutup Sesi &amp; Bebaskan Meja
              </button>
              <p className="mt-1.5 text-center text-[11px] text-[var(--dim)]">Server menolak penutupan bila masih ada pesanan aktif atau tagihan belum lunas.</p>
            </>
          ) : (
            <p className="mt-3 text-center text-sm text-[var(--dim)]">Meja kosong — tidak ada sesi aktif.</p>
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
  const notify = useAction((a: { orderId: string }) => api.notifyWaiter(a), "Waiter diberi tahu — pesanan siap diambil.");
  const kitchen = data.employees.find((e) => e.role === "kitchen" && e.isActive);
  const actor = actorName ?? kitchen?.name ?? "Dapur";

  const cols: { id: string; title: string; cls: string; orders: Order[] }[] = [
    { id: "new", title: "PESANAN BARU", cls: "bg-[var(--accent)]", orders: data.orders.filter((o) => o.status === "pending") },
    { id: "prep", title: "SEDANG DISIAPKAN", cls: "bg-[var(--amber)]", orders: data.orders.filter((o) => o.status === "confirmed" || o.status === "preparing") },
    { id: "ready", title: "SIAP DIAMBIL", cls: "bg-[var(--blue)]", orders: data.orders.filter((o) => o.status === "ready") },
  ];
  return (
    <div className="rounded-3xl bg-[#101410] p-3 text-white sm:p-4">
      <div className="flex flex-wrap items-center gap-3 px-1 pb-3">
        <p className="font-extrabold">PesenAja <span className="font-medium text-green-300">| Dapur</span></p>
        <p className="tnum ml-auto text-2xl font-extrabold">{new Date(now).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</p>
        <span className="flex items-center gap-1.5 rounded-full bg-green-500/15 px-3 py-1 text-xs font-bold text-green-400"><span className="h-2 w-2 rounded-full bg-green-400" /> Aktif • tersinkron otomatis</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {cols.map((col) => (
          <section key={col.id} aria-label={col.title} className="rounded-2xl bg-white/[0.04] p-2">
            <h3 className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm font-extrabold tracking-wide ${col.cls}`}>
              {col.title}
              <span className="tnum rounded-full bg-black/25 px-2 py-0.5">{col.orders.length}</span>
            </h3>
            <div className="mt-2 flex flex-col gap-2">
              {col.orders.length === 0 && <p className="py-8 text-center text-sm text-white/40">Tidak ada pesanan.</p>}
              {col.orders.map((o) => (
                <article key={o.id} className="rounded-xl bg-white p-3 text-[var(--text)]">
                  <div className="flex items-center gap-2">
                    <p className="font-extrabold">#{o.code.split("-").slice(2).join("-") || o.code}</p>
                    <span className="text-xs font-semibold text-[var(--dim)]">{o.tableLabel}{o.orderType === "takeaway" ? " • Takeaway" : ""}</span>
                    <span className={`tnum ml-auto rounded-full px-2 py-0.5 text-xs font-extrabold ${now - o.createdAt > 10 * 60000 ? "bg-red-100 text-red-600" : "bg-orange-100 text-orange-700"}`}>⏱ {elapsed(o.createdAt, now)}</span>
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-[13px]">
                    {o.items.map((i) => (
                      <li key={i.id}>
                        <span className="font-semibold">{i.productName} ({i.qty})</span>
                        {i.variantName && <span className="text-[var(--dim)]"> — {i.variantName}</span>}
                        {i.addons.length > 0 && <span className="text-[var(--dim)]"> + {i.addons.map((a) => a.name).join(", ")}</span>}
                        {i.note && <span className="block text-xs italic text-red-600">“{i.note}”</span>}
                      </li>
                    ))}
                  </ul>
                  {o.note && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">Catatan: {o.note}</p>}
                  <div className="mt-2.5 flex gap-2">
                    {o.status === "pending" && (
                      <>
                        <button className={`${btnGreen} flex-1 !py-1.5 text-[13px]`} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "confirmed", actorRole: "kitchen", actorName: actor }, { onSuccess: () => toast(`Pesanan ${o.code} diterima dapur.`) })}>Terima</button>
                        <button className="flex-1 rounded-xl bg-red-50 px-3 py-1.5 text-[13px] font-bold text-red-600" onClick={() => { setRejecting(o.id); setReason(""); }}>Tolak</button>
                      </>
                    )}
                    {o.status === "confirmed" && (
                      <button className="flex-1 rounded-xl bg-[var(--amber)] px-3 py-1.5 text-[13px] font-bold text-white" disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "preparing", actorRole: "kitchen", actorName: actor })}>Mulai Masak</button>
                    )}
                    {o.status === "preparing" && (
                      <button className={`${btnGreen} flex-1 !py-1.5 text-[13px]`} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "ready", actorRole: "kitchen", actorName: actor }, { onSuccess: () => toast(`Pesanan ${o.code} siap — waiter dapat mengambilnya.`) })}>Tandai Siap ✓</button>
                    )}
                    {o.status === "ready" && (
                      <button className="flex-1 rounded-xl bg-[var(--blue)] px-3 py-1.5 text-[13px] font-bold text-white" disabled={notify.isPending} onClick={() => notify.mutate({ orderId: o.id })}>Notify Waiter</button>
                    )}
                  </div>
                  {rejecting === o.id && (
                    <div className="mt-2 flex gap-2">
                      <label className="sr-only" htmlFor={`reject-${o.id}`}>Alasan penolakan</label>
                      <input id={`reject-${o.id}`} {...FIELDS.transitionOrder.reason} className={inputCls} placeholder="Alasan menolak (wajib)" value={reason} onChange={(e) => setReason(e.target.value)} />
                      <button className="whitespace-nowrap rounded-xl bg-red-600 px-3 text-[13px] font-bold text-white disabled:opacity-40" disabled={!reason.trim() || transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "cancelled", actorRole: "kitchen", actorName: actor, reason }, { onSuccess: () => { setRejecting(null); toast(`Pesanan ${o.code} ditolak dengan alasan tercatat.`, false); } })}>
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
      ...o.items.map((i) => `${i.productName} x${i.qty}  ${rp(i.lineTotal)}`),
      "-".repeat(34),
      `Subtotal    : ${rp(o.subtotal)}`,
      o.discount ? `Diskon      : -${rp(o.discount)}` : "",
      `Pajak (${s.taxPercent}%) : ${rp(o.taxAmount)}`,
      `Service (${s.servicePercent}%) : ${rp(o.serviceAmount)}`,
      `TOTAL       : ${rp(o.total)}`,
      `Status      : ${o.paymentStatus === "paid" ? `LUNAS (${(o.paymentMethod ?? "").toUpperCase()})` : "BELUM BAYAR"}`,
      "-".repeat(34), "Terima kasih sudah berkunjung!",
    ].filter(Boolean).join("\n");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-extrabold">Kasir / POS</h2>
        <span className="text-sm text-[var(--dim)]">Kasir bertugas: <strong className="text-[var(--text)]">{actor}</strong></span>
        <div className="ml-auto flex gap-2 text-sm">
          <span className="rounded-xl bg-white border border-[var(--border)] px-3 py-1.5">Tunai hari ini: <strong className="tnum">{rp(rekapTunai)}</strong></span>
          <span className="rounded-xl bg-white border border-[var(--border)] px-3 py-1.5">QRIS hari ini: <strong className="tnum">{rp(rekapQris)}</strong></span>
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
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-green-300 bg-green-50 px-4 py-3">
          <p className="text-sm font-bold text-green-900">Pesanan #{justCreated.code} dibuat — total <span className="tnum">{rp(justCreated.total)}</span>. Lanjutkan ke pembayaran?</p>
          <button className={`${btnGreen} ml-auto`} onClick={() => setPayOrder(justCreated)}>Proses Pembayaran</button>
        </div>
      )}

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section aria-label="Tagihan belum dibayar">
          <h3 className="font-extrabold">Tagihan Belum Dibayar ({unpaid.length})</h3>
          <div className="mt-2 flex flex-col gap-2">
            {unpaid.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-white p-3.5">
                <div className="flex-1">
                  <p className="text-sm font-bold">#{o.code} • {o.tableLabel} <Chip status={o.status} /></p>
                  <p className="text-xs text-[var(--dim)]">{o.items.map((i) => `${i.productName} ×${i.qty}`).join(", ")}</p>
                </div>
                <span className="tnum font-extrabold">{rp(o.total)}</span>
                <button className={btnGreen} onClick={() => setPayOrder(o)}>Bayar</button>
                <button className={btnGhost} onClick={() => setReceipt(o)}>Struk</button>
              </div>
            ))}
            {unpaid.length === 0 && <p className="rounded-2xl border border-dashed border-[var(--border)] bg-white py-8 text-center text-sm text-[var(--dim)]">Semua tagihan sudah lunas. 🎉</p>}
          </div>
        </section>

        <section aria-label="Riwayat transaksi">
          <h3 className="font-extrabold">Riwayat Transaksi</h3>
          <div className="mt-2 flex flex-col gap-2">
            {data.orders.slice(0, 10).map((o) => (
              <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-white p-3.5">
                <div className="flex-1">
                  <p className="text-sm font-bold">#{o.code} • {o.tableLabel}</p>
                  <p className="text-xs text-[var(--dim)]">{jam(o.createdAt)} • {tgl(o.createdAt)} • via {o.source === "customer" ? "Pelanggan (QR)" : o.source === "waiter" ? "Pelayan" : "Kasir"}</p>
                </div>
                <Chip status={o.status} />
                <PayChip status={o.paymentStatus} />
                <span className="tnum font-extrabold">{rp(o.total)}</span>
                <button className={btnGhost} onClick={() => setReceipt(o)}>Struk</button>
                {o.status === "served" && o.paymentStatus === "paid" && (
                  <button className={btnDark} disabled={transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "completed", actorRole: "cashier", actorName: actor }, { onSuccess: () => toast(`Pesanan ${o.code} ditutup.`) })}>Tutup</button>
                )}
              </div>
            ))}
            {data.orders.length === 0 && <p className="rounded-2xl border border-dashed border-[var(--border)] bg-white py-8 text-center text-sm text-[var(--dim)]">Belum ada transaksi.</p>}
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
                  toast(`Pembayaran ${payOrder.code} lunas. Ref: ${r.reference}${r.change ? ` • Kembalian ${rp(r.change)}` : ""}`);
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
          <pre className="overflow-x-auto rounded-2xl bg-[var(--surface-alt)] p-4 font-mono text-[13px] leading-relaxed">{receiptText(receipt)}</pre>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={`${btnGreen} flex-1`} onClick={() => printThermalReceipt(receipt, s, "80")}>🖨️ Cetak Thermal 80mm</button>
            <button className={`${btnDark} flex-1`} onClick={() => printThermalReceipt(receipt, s, "58")}>🖨️ Cetak Thermal 58mm</button>
          </div>
          <div className="mt-2 flex gap-2">
            <button className={`${btnGhost} flex-1`} onClick={() => downloadText(`struk-${receipt.code}.txt`, receiptText(receipt))}>⬇️ Unduh Struk (.txt)</button>
            <button className={btnGhost} onClick={() => setReceipt(null)}>Tutup</button>
          </div>
          <p className="mt-2 text-center text-[11px] text-[var(--dim)]">Cetak thermal (v1.4.0): tombol di atas membuka dialog print dengan lebar kertas 58mm/80mm — pilih printer thermal Bluetooth/USB yang sudah terhubung/di-pair di perangkat ini sebagai printer sistem, lalu Cetak. Tidak perlu driver tambahan di aplikasi.</p>
        </Modal>
      )}
    </div>
  );
}

/* ================= ADMIN ================= */
type AdminTab = "ringkasan" | "pesanan" | "menu" | "meja" | "karyawan" | "laporan" | "pengaturan";
function AdminView({ data, adminPin }: { data: State; adminPin?: string }) {
  const [tab, setTab] = useState<AdminTab>("ringkasan");
  const tabs: { id: AdminTab; label: string }[] = [
    { id: "ringkasan", label: "📊 Ringkasan" },
    { id: "pesanan", label: "🧾 Pesanan" },
    { id: "menu", label: "🍽️ Menu" },
    { id: "meja", label: "🔳 Meja & QR" },
    { id: "karyawan", label: "👥 Karyawan" },
    { id: "laporan", label: "📈 Laporan" },
    { id: "pengaturan", label: "⚙️ Pengaturan" },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[210px_1fr]">
      <nav aria-label="Menu admin" className="flex gap-1.5 overflow-x-auto lg:sticky lg:top-20 lg:flex-col lg:overflow-visible">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} aria-pressed={tab === t.id} className={`whitespace-nowrap rounded-xl px-3.5 py-2.5 text-left text-sm font-bold ${tab === t.id ? "bg-[var(--accent-dark)] text-white" : "bg-white border border-[var(--border)]"}`}>
            {t.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0">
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
    { label: "Total Pendapatan (lunas)", value: rp(revenue), icon: "💰" },
    { label: "Total Pesanan", value: String(data.orders.length), icon: "🛒" },
    { label: "Pesanan Aktif", value: String(active), icon: "🔥" },
    { label: "Rata-rata Order", value: rp(avg), icon: "⭐" },
  ];
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-xl" aria-hidden>{k.icon}</span>
            <div>
              <p className="text-xs font-semibold text-[var(--dim)]">{k.label}</p>
              <p className="tnum text-lg font-extrabold leading-tight">{k.value}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_320px]">
        <section className="rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Grafik penjualan 7 hari">
          <h3 className="font-extrabold">Grafik Penjualan — 7 Hari Terakhir</h3>
          {revenue === 0 ? (
            <p className="py-12 text-center text-sm text-[var(--dim)]">Belum ada penjualan terbayar. Grafik akan terisi dari transaksi nyata yang lunas.</p>
          ) : (
            <div className="mt-3 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={days}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e3ece3" />
                  <XAxis dataKey="hari" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`} />
                  <Tooltip formatter={(v) => [rp(Number(v)), "Pendapatan"]} />
                  <Area type="monotone" dataKey="pendapatan" stroke="#15803d" fill="#15803d" fillOpacity={0.18} strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
        <section className="rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Menu terlaris">
          <h3 className="font-extrabold">Menu Terlaris</h3>
          {top.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--dim)]">Belum ada penjualan tercatat.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2.5">
              {top.map((p) => (
                <li key={p.id} className="flex items-center gap-2.5">
                  <ProductImg p={p} className="h-10 w-10 rounded-xl object-cover" />
                  <span className="flex-1 text-sm font-semibold">{p.name}</span>
                  <span className="tnum rounded-full bg-[var(--surface-alt)] px-2 py-0.5 text-xs font-bold">{p.soldCount} terjual</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <section className="rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Transaksi terbaru">
          <h3 className="font-extrabold">Transaksi Terbaru</h3>
          <ul className="mt-2 divide-y divide-[var(--border)]">
            {data.payments.slice(0, 6).map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="font-bold">#{p.orderCode || "—"}</span>
                <span className="text-[var(--dim)]">{p.method.toUpperCase()} • {p.reference}</span>
                <span className={`tnum ml-auto font-bold ${p.amount < 0 ? "text-red-600" : ""}`}>{rp(p.amount)}</span>
              </li>
            ))}
            {data.payments.length === 0 && <li className="py-6 text-center text-sm text-[var(--dim)]">Belum ada pembayaran tercatat.</li>}
          </ul>
        </section>
        <section className="rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Aktivitas terbaru">
          <h3 className="font-extrabold">Aktivitas Terbaru</h3>
          <ul className="mt-2 divide-y divide-[var(--border)]">
            {data.history.slice(0, 6).map((h) => (
              <li key={h.id} className="py-2 text-sm">
                <span className="font-bold">#{h.orderCode}</span>{" "}
                <span className="text-[var(--dim)]">
                  {h.actorRole === "payment" ? h.reason : `${h.fromStatus || "dibuat"} → ${h.toStatus}${h.actorName ? ` oleh ${h.actorName}` : ""}${h.reason ? ` — ${h.reason}` : ""}`}
                </span>
                <span className="block text-xs text-[var(--dim)]">{jam(h.createdAt)} • {tgl(h.createdAt)}</span>
              </li>
            ))}
            {data.history.length === 0 && <li className="py-6 text-center text-sm text-[var(--dim)]">Belum ada aktivitas tercatat.</li>}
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
        <h3 className="text-lg font-extrabold">Semua Pesanan</h3>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <span className="text-[var(--dim)]">Status</span>
          <select aria-label="Filter status pesanan" className={inputCls} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="semua">Semua</option>
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {list.map((o) => (
          <div key={o.id} className="rounded-2xl border border-[var(--border)] bg-white p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold">#{o.code}</p>
              <Chip status={o.status} /><PayChip status={o.paymentStatus} />
              <span className="text-xs text-[var(--dim)]">{o.tableLabel} • {o.orderType === "takeaway" ? "Takeaway" : "Dine-in"} • dari {o.source} • {jam(o.createdAt)} {tgl(o.createdAt)}</span>
              <span className="tnum ml-auto font-extrabold">{rp(o.total)}</span>
            </div>
            <p className="mt-1 text-xs text-[var(--dim)]">{o.items.map((i) => `${i.productName} ×${i.qty}`).join(", ")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {!["completed", "cancelled"].includes(o.status) && (
                <button className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600" onClick={() => { setCancelId(o.id); setReason(""); }}>Batalkan</button>
              )}
              {o.paymentStatus === "paid" && (
                <button className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-bold" disabled={refund.isPending} onClick={() => refund.mutate({ orderId: o.id, reason: "Refund oleh admin", actorName: "Admin" }, { onSuccess: () => toast(`Refund ${o.code} tercatat.`) })}>Refund</button>
              )}
            </div>
            {cancelId === o.id && (
              <div className="mt-2 flex gap-2">
                <label className="sr-only" htmlFor={`cancel-${o.id}`}>Alasan pembatalan</label>
                <input id={`cancel-${o.id}`} {...FIELDS.transitionOrder.reason} className={inputCls} placeholder="Alasan pembatalan (wajib)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="whitespace-nowrap rounded-xl bg-red-600 px-3 text-[13px] font-bold text-white disabled:opacity-40" disabled={!reason.trim() || transition.isPending} onClick={() => transition.mutate({ orderId: o.id, toStatus: "cancelled", actorRole: "admin", actorName: "Admin", reason }, { onSuccess: () => { setCancelId(null); toast(`Pesanan ${o.code} dibatalkan.`, false); } })}>
                  Konfirmasi Batal
                </button>
              </div>
            )}
          </div>
        ))}
        {list.length === 0 && <p className="rounded-2xl border border-dashed border-[var(--border)] bg-white py-10 text-center text-sm text-[var(--dim)]">Tidak ada pesanan dengan status ini.</p>}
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

  const openEdit = (p: Product | "new") => {
    if (p === "new") {
      setName(""); setDesc(""); setPrice(""); setCatId(data.categories[0]?.id ?? "");
      setImageKey(""); setAvailable(true); setPopular(false); setCostPrice(""); setTags([]);
      setVariants([{ name: "Reguler", price: "0" }]); setAddons([]);
    } else {
      setName(p.name); setDesc(p.description); setPrice(String(p.price)); setCatId(p.categoryId);
      setImageKey(p.imageKey ?? ""); setAvailable(p.isAvailable); setPopular(p.isPopular);
      setCostPrice(String((p as any).costPrice ?? 0)); setTags((p as any).tags ?? []);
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
            <button aria-label={`Hapus ${label} ${i + 1}`} className="px-2 text-red-500" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <button className="self-start text-[13px] font-bold text-[var(--accent)]" onClick={() => setRows([...rows, { name: "", price: "0" }])}>+ Tambah {label}</button>
      </div>
    </fieldset>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-extrabold">Manajemen Menu</h3>
        <button className={`${btnGreen} ml-auto`} onClick={() => openEdit("new")}>+ Tambah Produk</button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-white p-3">
        <span className="text-sm font-bold">Kategori:</span>
        {data.categories.map((c) => (
          <span key={c.id} className="flex items-center gap-1 rounded-full bg-[var(--surface-alt)] py-1 pl-3 pr-1.5 text-[13px] font-semibold">
            {c.name}
            <button aria-label={`Hapus kategori ${c.name}`} className="rounded-full bg-white px-1.5 text-red-500" onClick={() => deleteCat.mutate({ id: c.id })}>×</button>
          </span>
        ))}
        <span className="flex gap-1.5">
          <label className="sr-only" htmlFor="new-cat">Nama kategori baru</label>
          <input id="new-cat" {...FIELDS.upsertCategory.name} className={`${inputCls} !w-44`} placeholder="Kategori baru" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <button className={btnGhost} disabled={!newCat.trim() || upsertCat.isPending} onClick={() => upsertCat.mutate({ name: newCat.trim() }, { onSuccess: () => { setNewCat(""); toast("Kategori ditambahkan."); } })}>Tambah</button>
        </span>
      </div>
      <div className="mt-3 overflow-x-auto rounded-3xl border border-[var(--border)] bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
              <th className="px-4 py-3">Produk</th><th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3 text-right">Harga</th><th className="px-4 py-3 text-right">HPP</th><th className="px-4 py-3 text-right">Margin</th><th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Terjual</th><th className="px-4 py-3">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {data.products.map((p) => (
              <tr key={p.id} className={`border-b border-[var(--border)] last:border-0 ${!p.isActive ? "opacity-50" : ""}`}>
                <td className="px-4 py-2.5">
                  <span className="flex items-center gap-2.5"><ProductImg p={p} className="h-10 w-10 rounded-lg object-cover" /><span className="font-semibold">{p.name}{p.isPopular && " ⭐"}</span></span>
                </td>
                <td className="px-4 py-2.5">{data.categories.find((c) => c.id === p.categoryId)?.name ?? "—"}</td>
                <td className="tnum px-4 py-2.5 text-right font-semibold">{rp(p.price)}</td>
                <td className="tnum px-4 py-2.5 text-right text-[var(--dim)]">{(p as any).costPrice ? rp((p as any).costPrice) : "—"}</td>
                <td className="tnum px-4 py-2.5 text-right">{(p as any).costPrice ? <span className={(p.price - (p as any).costPrice) >= 0 ? "font-semibold text-green-700" : "font-semibold text-red-600"}>{rp(p.price - (p as any).costPrice)} ({p.price ? Math.round(((p.price - (p as any).costPrice) / p.price) * 100) : 0}%)</span> : <span className="text-[var(--dim)]">atur HPP →</span>}</td>
                <td className="px-4 py-2.5">
                  {!p.isActive ? <span className="font-semibold text-stone-500">Nonaktif</span> : p.isAvailable ? <span className="font-semibold text-green-700">Tersedia</span> : <span className="font-semibold text-red-600">Habis</span>}
                </td>
                <td className="tnum px-4 py-2.5 text-right">{p.soldCount}</td>
                <td className="px-4 py-2.5">
                  <span className="flex gap-1.5">
                    <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" onClick={() => openEdit(p)}>Edit</button>
                    {p.isActive && (
                      <button className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${p.isAvailable ? "bg-red-50 text-red-600" : "bg-green-100 text-green-800"}`} disabled={toggleAvailable.isPending} onClick={() => toggleAvailable.mutate({ id: p.id, isAvailable: !p.isAvailable }, { onSuccess: () => toast(p.isAvailable ? `"${p.name}" ditandai HABIS — langsung hilang dari halaman pelanggan.` : `"${p.name}" tersedia lagi di halaman pelanggan.`) })}>
                        {p.isAvailable ? "Tandai Habis" : "Tersedia Lagi"}
                      </button>
                    )}
                    <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" disabled={setActive.isPending} onClick={() => setActive.mutate({ id: p.id, isActive: !p.isActive }, { onSuccess: () => toast(p.isActive ? `"${p.name}" dinonaktifkan.` : `"${p.name}" diaktifkan.`) })}>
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
              <p className="mt-1 text-xs text-[var(--dim)]">{Number(price) > 0 && Number(costPrice) >= 0 ? <>Margin per porsi: <strong className={(Number(price) - Number(costPrice)) >= 0 ? "text-green-700" : "text-red-600"}>{rp(Number(price) - (Number(costPrice) || 0))} ({Math.round(((Number(price) - (Number(costPrice) || 0)) / Number(price)) * 100)}%)</strong> — dipakai Laporan Laba Kotor.</> : "Isi HPP supaya laba kotor menu ini bisa dihitung di Laporan."}</p>
            </div>
            <div><span className="block text-sm font-bold">Label Menu (untuk pelanggan)</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.entries(TAG_META).map(([k, m]) => (
                  <button key={k} type="button" aria-pressed={tags.includes(k)} onClick={() => setTags((prev) => prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k])} className={`rounded-full px-3 py-1.5 text-[12px] font-bold ${tags.includes(k) ? "bg-[var(--accent)] text-white" : "bg-white border border-[var(--border)]"}`}>{m.icon} {m.id}</button>
                ))}
              </div>
            </div>
            <div><label className="block text-sm font-bold" htmlFor="p-cat">Kategori</label>
              <select id="p-cat" className={`${inputCls} mt-1`} value={catId} onChange={(e) => setCatId(e.target.value)}>
                {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div><label className="block text-sm font-bold" htmlFor="p-img">Foto Produk</label>
              <select id="p-img" className={`${inputCls} mt-1`} value={imageKey} onChange={(e) => setImageKey(e.target.value)}>
                <option value="">Tanpa foto (inisial)</option>
                {Object.keys(IMAGES).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2"><label className="block text-sm font-bold" htmlFor="p-desc">Deskripsi</label><input id="p-desc" {...FIELDS.upsertProduct.description} className={`${inputCls} mt-1`} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
            <label className="flex items-center gap-2"><input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} /> Tersedia hari ini</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={popular} onChange={(e) => setPopular(e.target.checked)} /> Label Favorit ⭐</label>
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
  const regen = useAction((a: { id: string }) => api.regenerateQr(a), "Token QR baru dibuat — QR lama tidak berlaku.");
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
      <h3 className="text-lg font-extrabold">Manajemen Meja &amp; QR Code</h3>
      <p className="mt-1 max-w-2xl text-sm text-[var(--dim)]">
        Halaman pelanggan <strong>terpisah</strong> dari aplikasi staf: setiap QR membuka halaman
        pemesanan khusus pelanggan di domain yang sama, dibedakan oleh token meja pada tautannya.
        Isi QR adalah <strong>link web lengkap</strong> (<span className="font-mono">https://&lt;domain-kamu&gt;/pesan/&lt;token&gt;</span>) —
        pelanggan cukup memindai pakai kamera HP, lalu ketuk tautan yang muncul. Pelanggan tidak masuk ke
        tampilan Pelayan / Dapur / Kasir / Admin. Karena domain ikut tertanam di dalam QR, buat &amp; cetak
        QR dari domain final kamu (jangan dari localhost).
      </p>
      <form className="mt-3 flex flex-wrap items-end gap-2 rounded-2xl border border-[var(--border)] bg-white p-3" onSubmit={(e) => { e.preventDefault(); if (label.trim()) upsert.mutate({ label: label.trim(), capacity: Number(capacity) || 2 }, { onSuccess: () => { setLabel(""); toast("Meja ditambahkan beserta token QR-nya."); } }); }}>
        <div><label className="block text-xs font-bold" htmlFor="t-label">Label Meja</label><input id="t-label" {...FIELDS.upsertTable.label} className={`${inputCls} mt-1`} placeholder="Meja 13" value={label} onChange={(e) => setLabel(e.target.value)} /></div>
        <div><label className="block text-xs font-bold" htmlFor="t-cap">Kapasitas</label><input id="t-cap" {...FIELDS.upsertTable.capacity} className={`${inputCls} tnum mt-1 !w-24`} value={capacity} onChange={(e) => setCapacity(e.target.value)} /></div>
        <button className={btnGreen} type="submit" disabled={upsert.isPending}>+ Tambah Meja</button>
      </form>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.tables.map((tb) => (
          <article key={tb.id} className="rounded-3xl border border-[var(--border)] bg-white p-4 text-center">
            <div className="flex items-center justify-between">
              <p className="font-extrabold">{tb.label}</p>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tb.status === "available" ? "bg-stone-100 text-stone-600" : tb.status === "billing" ? "bg-orange-100 text-orange-700" : "bg-green-100 text-green-800"}`}>
                {tb.status === "available" ? "Kosong" : tb.status === "billing" ? "Minta Tagihan" : "Terisi"} • {tb.capacity} org
              </span>
            </div>
            <div className="mt-2 flex justify-center"><TableQrCode token={tb.qrToken} size={150} /></div>
            <p className="mt-1 break-all font-mono text-[11px] font-bold">{customerUrl(tb.qrToken)}</p>
            <p className="text-[11px] text-[var(--dim)]">↑ Link web inilah isi QR di atas (bukan nomor/token saja). Pelanggan memindai QR ini pakai kamera HP untuk membuka halaman pemesanan {tb.label} — halaman pelanggan terpisah; token divalidasi server sebelum sesi dibuat.</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              <button className="rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-bold text-white" onClick={() => { window.sessionStorage.setItem("pa-staff-preview", "1"); window.location.hash = customerHash(tb.qrToken); }}>Buka Halaman Pelanggan</button>
              <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" onClick={async () => { const ok = await copyText(customerUrl(tb.qrToken)); toast(ok ? "Link pelanggan disalin — tinggal tempel/kirim." : "Gagal menyalin link, salin manual dari teks di atas.", ok); }}>🔗 Salin Link</button>
              <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" onClick={() => { const svg = qrSvgText(tb.qrToken); if (svg) downloadText(`qr-${tb.label.replace(/\s+/g, "-")}.svg`, svg, "image/svg+xml"); else toast("QR belum tampil, coba muat ulang halaman.", false); }}>⬇️ Unduh QR</button>
              <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" disabled={regen.isPending} onClick={() => regen.mutate({ id: tb.id })}>Buat Ulang Token</button>
              <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" onClick={() => setEditing(tb)}>Edit</button>
              <button className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-600" disabled={del.isPending} onClick={() => del.mutate({ id: tb.id })}>Hapus</button>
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
          toast("Karyawan ditambahkan — PIN acak sedang dibuat…");
          if (adminPin) genPin.mutate(res.id);
        },
      },
    );
  };
  return (
    <div>
      <h3 className="text-lg font-extrabold">Manajemen Karyawan &amp; Role</h3>
      <p className="mt-1 max-w-2xl text-sm text-[var(--dim)]">
        Setiap karyawan masuk ke aplikasi staf dengan PIN 6 digit miliknya. Buat PIN acak untuk karyawan baru atau ganti PIN yang lupa/bocor — PIN lama langsung tidak berlaku. Sampaikan PIN ke karyawan yang bersangkutan secara langsung.
      </p>
      <form className="mt-3 flex flex-wrap items-end gap-2 rounded-2xl border border-[var(--border)] bg-white p-3" onSubmit={(e) => { e.preventDefault(); addEmployee(); }}>
        <div className="flex-1 min-w-44"><label className="block text-xs font-bold" htmlFor="e-name">Nama Karyawan</label><input id="e-name" {...FIELDS.upsertEmployee.name} className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap" />{nameError && <p role="alert" className="mt-1 text-xs font-semibold text-red-600">{nameError}</p>}</div>
        <div><label className="block text-xs font-bold" htmlFor="e-role">Role</label>
          <select id="e-role" className={`${inputCls} mt-1`} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <button className={btnGreen} type="submit" disabled={upsert.isPending}>+ Tambah</button>
      </form>
      <div className="mt-3 flex flex-col gap-2">
        {data.employees.map((e) => (
          <div key={e.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-3.5 ${!e.isActive ? "opacity-55" : ""}`}>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] font-extrabold text-[var(--accent-dark)]" aria-hidden>{e.name.slice(0, 1)}</span>
            <div className="flex-1">
              <p className="font-bold">{e.name} <span className="ml-1 rounded-full bg-[var(--accent-dark)] px-2 py-0.5 text-[11px] font-bold text-white">{ROLE_LABEL[e.role] ?? e.role}</span></p>
              <p className="text-xs text-[var(--dim)]">{ROLE_PERMS[e.role] ?? ""} • {e.isActive ? "Aktif" : "Nonaktif"}</p>
              <p className="mt-0.5 text-xs">
                <span className="font-semibold text-[var(--dim)]">PIN Login: </span>
                {pinById.get(e.id) ? (
                  <span className="tnum font-extrabold tracking-widest text-[var(--accent-dark)]">{pinById.get(e.id)}</span>
                ) : e.hasPin ? (
                  <span className="font-semibold text-[var(--dim)]">•••••• (terdaftar)</span>
                ) : (
                  <span className="font-semibold text-red-600">Belum dibuat — karyawan belum bisa masuk</span>
                )}
              </p>
            </div>
            <button className="rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50" disabled={!adminPin || genPin.isPending} onClick={() => genPin.mutate(e.id)} aria-label={`Buat PIN acak baru untuk ${e.name}`}>
              🎲 {e.hasPin ? "Ganti PIN" : "Buat PIN Acak"}
            </button>
            <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" onClick={() => setEditing(e)}>Edit</button>
            <button className="rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs font-bold" disabled={setActive.isPending} onClick={() => setActive.mutate({ id: e.id, isActive: !e.isActive }, { onSuccess: () => toast(e.isActive ? `${e.name} dinonaktifkan.` : `${e.name} diaktifkan.`) })}>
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
          <p className="text-sm text-[var(--dim)]">PIN login baru sudah aktif dan PIN lama tidak berlaku lagi. Sampaikan PIN ini langsung ke {newPinFor.name}:</p>
          <p className="tnum mt-4 rounded-2xl bg-[var(--accent-soft)] py-4 text-center text-4xl font-extrabold tracking-[0.4em] text-[var(--accent-dark)]">{newPinFor.pin}</p>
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
      <p className="mt-2 text-xs text-[var(--dim)]">Izin role ini: {ROLE_PERMS[role]}</p>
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
      ["Kode", "Waktu", "Meja", "Tipe", "Sumber", "Status", "Pembayaran", "Subtotal", "Diskon", "Pajak", "Service", "Total"],
      ...orders.map((o) => [o.code, new Date(o.createdAt).toLocaleString("id-ID"), o.tableLabel, o.orderType, o.source, o.status, o.paymentStatus, o.subtotal, o.discount, o.taxAmount, o.serviceAmount, o.total].join(";")),
    ];
    downloadText("laporan-pesenaja.csv", rows.join("\n"), "text/csv");
    toast("Laporan CSV diunduh.");
  };
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <h3 className="text-lg font-extrabold">Laporan Penjualan</h3>
        <div className="ml-auto flex flex-wrap items-end gap-2">
          <div><label className="block text-xs font-bold" htmlFor="rep-from">Dari Tanggal</label><input id="rep-from" type="date" className={`${inputCls} mt-1`} value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="block text-xs font-bold" htmlFor="rep-to">Sampai Tanggal</label><input id="rep-to" type="date" className={`${inputCls} mt-1`} value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <button className={btnGreen} onClick={exportCsv}>⬇️ Export CSV</button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: "Pendapatan (lunas)", value: rp(revenue) },
          { label: "Jumlah Pesanan", value: String(orders.length) },
          { label: "Pajak Terkumpul", value: rp(taxTotal) },
          { label: "Service Charge Terkumpul", value: rp(serviceTotal) },
          { label: "Total HPP (pesanan lunas)", value: rp(totalCost) },
          { label: `Laba Kotor (margin ${grossMargin}%)`, value: rp(grossProfit) },
          { label: "Rating Pelanggan", value: reviews.length ? `⭐ ${avgRating.toFixed(1)} / 5 (${reviews.length} ulasan)` : "Belum ada ulasan" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-[var(--border)] bg-white p-4">
            <p className="text-xs font-semibold text-[var(--dim)]">{k.label}</p>
            <p className="tnum mt-1 text-xl font-extrabold">{k.value}</p>
          </div>
        ))}
      </div>
      <section className="mt-4 rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Laporan per metode pembayaran">
        <h4 className="font-extrabold">Per Metode Pembayaran</h4>
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {byMethod.map((m) => (
            <li key={m.method} className="flex items-center py-2 text-sm">
              <span className="font-bold uppercase">{m.method}</span>
              <span className="ml-2 text-[var(--dim)]">{m.count} transaksi berhasil</span>
              <span className="tnum ml-auto font-extrabold">{rp(m.amount)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-4 rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Laporan laba kotor per menu">
        <h4 className="font-extrabold">💰 Laporan Laba Kotor per Menu (periode ini, pesanan lunas)</h4>
        <p className="mt-1 text-xs text-[var(--dim)]">Pendapatan di bawah adalah total baris item (sebelum pajak/service). HPP diatur per menu di Admin → Menu, sebaris dengan nama &amp; harga. Menu tanpa HPP (Rp 0) akan terlihat labanya 100% — isi HPP-nya dulu supaya akurat.</p>
        {profitRows.length === 0 ? <p className="py-4 text-center text-sm text-[var(--dim)]">Belum ada pesanan lunas pada periode ini.</p> : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead><tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]"><th className="py-2 pr-3">Menu</th><th className="py-2 pr-3 text-right">Qty</th><th className="py-2 pr-3 text-right">Pendapatan Item</th><th className="py-2 pr-3 text-right">Total HPP</th><th className="py-2 pr-3 text-right">Laba Kotor</th><th className="py-2 text-right">Margin</th></tr></thead>
              <tbody>{profitRows.map((r) => (
                <tr key={r.name} className="border-b border-[var(--border)] last:border-0"><td className="py-2 pr-3 font-semibold">{r.name}</td><td className="tnum py-2 pr-3 text-right">{r.qty}</td><td className="tnum py-2 pr-3 text-right">{rp(r.revenue)}</td><td className="tnum py-2 pr-3 text-right text-[var(--dim)]">{rp(r.cost)}</td><td className={`tnum py-2 pr-3 text-right font-bold ${r.profit >= 0 ? "text-green-700" : "text-red-600"}`}>{rp(r.profit)}</td><td className="tnum py-2 text-right">{r.margin}%</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className="mt-4 rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Ulasan pelanggan">
        <h4 className="font-extrabold">⭐ Rating &amp; Ulasan Pelanggan {reviews.length ? `— rata-rata ${avgRating.toFixed(1)}/5 dari ${reviews.length} ulasan` : ""}</h4>
        {reviews.length === 0 ? <p className="py-4 text-center text-sm text-[var(--dim)]">Belum ada ulasan. Pelanggan bisa memberi rating setelah pesanannya lunas, dari tab Pesanan Saya di halaman QR.</p> : (
          <ul className="mt-2 divide-y divide-[var(--border)]">{reviews.slice(0, 10).map((r) => (
            <li key={r.id} className="py-2 text-sm"><span className="text-amber-500" aria-label={`${r.rating} dari 5 bintang`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span> <strong>#{r.orderCode}</strong> <span className="text-[var(--dim)]">• {r.tableLabel}{r.guestName ? ` • ${r.guestName}` : ""} • {tgl(r.createdAt)} {jam(r.createdAt)}</span>{r.comment && <p className="mt-0.5 italic text-[var(--dim)]">“{r.comment}”</p>}</li>
          ))}</ul>
        )}
      </section>
      <section className="mt-4 rounded-3xl border border-[var(--border)] bg-white p-4" aria-label="Produk terlaris pada periode">
        <h4 className="font-extrabold">Produk Terlaris (semua periode tercatat)</h4>
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {[...data.products].filter((p) => p.soldCount > 0).sort((a, b) => b.soldCount - a.soldCount).slice(0, 8).map((p) => (
            <li key={p.id} className="flex items-center py-2 text-sm">
              <span className="font-semibold">{p.name}</span>
              <span className="tnum ml-auto font-bold">{p.soldCount} × {rp(p.price)}</span>
            </li>
          ))}
          {data.products.every((p) => p.soldCount === 0) && <li className="py-4 text-center text-sm text-[var(--dim)]">Belum ada penjualan pada periode ini.</li>}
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
      <h3 className="text-lg font-extrabold">Pengaturan Restoran</h3>
      <div className="mt-3 rounded-3xl border border-[var(--border)] bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="block text-sm font-bold" htmlFor="s-name">Nama Restoran</label><input id="s-name" {...FIELDS.updateSettings.restaurantName} className={`${inputCls} mt-1`} value={f.restaurantName} onChange={(e) => set("restaurantName", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-tag">Tagline</label><input id="s-tag" {...FIELDS.updateSettings.tagline} className={`${inputCls} mt-1`} value={f.tagline} onChange={(e) => set("tagline", e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="block text-sm font-bold" htmlFor="s-addr">Alamat</label><input id="s-addr" {...FIELDS.updateSettings.address} className={`${inputCls} mt-1`} value={f.address} onChange={(e) => set("address", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-open">Jam Buka</label><input id="s-open" {...FIELDS.updateSettings.openTime} className={`${inputCls} mt-1`} value={f.openTime} onChange={(e) => set("openTime", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-close">Jam Tutup</label><input id="s-close" {...FIELDS.updateSettings.closeTime} className={`${inputCls} mt-1`} value={f.closeTime} onChange={(e) => set("closeTime", e.target.value)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-tax">Pajak (%)</label><input id="s-tax" {...FIELDS.updateSettings.taxPercent} className={`${inputCls} tnum mt-1`} value={f.taxPercent} onChange={(e) => set("taxPercent", Number(e.target.value) || 0)} /></div>
          <div><label className="block text-sm font-bold" htmlFor="s-svc">Service Charge (%)</label><input id="s-svc" {...FIELDS.updateSettings.servicePercent} className={`${inputCls} tnum mt-1`} value={f.servicePercent} onChange={(e) => set("servicePercent", Number(e.target.value) || 0)} /></div>
        </div>
        <div className="mt-4 flex flex-col gap-2 text-sm font-semibold">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.isOpen} onChange={(e) => set("isOpen", e.target.checked)} /> Restoran sedang buka (pelanggan dapat memesan)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.takeawayEnabled} onChange={(e) => set("takeawayEnabled", e.target.checked)} /> Aktifkan pemesanan takeaway</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.qrisEnabled} onChange={(e) => set("qrisEnabled", e.target.checked)} /> Terima pembayaran QRIS</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.cashEnabled} onChange={(e) => set("cashEnabled", e.target.checked)} /> Terima pembayaran tunai</label>
        </div>
        <button className={`${btnGreen} mt-4 w-full !py-3`} disabled={update.isPending} onClick={() => update.mutate(f)}>Simpan Pengaturan</button>
      </div>
      <div className="mt-4 rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-extrabold">Integrasi Payment Gateway — Mode Sandbox</p>
        <p className="mt-1">Adapter pembayaran QRIS saat ini berjalan dalam mode sandbox: transaksi dibuat &amp; diverifikasi di server PesenAja dan tercatat dengan referensi sandbox. Untuk go-live, hubungkan kredensial Midtrans/Xendit (server key + webhook signature) — status pembayaran tidak pernah diubah hanya dari sisi client.</p>
        <p className="mt-2 font-extrabold">Arsitektur Data</p>
        <p className="mt-1">Seluruh peran berbagi satu database yang sama melalui server PesenAja: harga &amp; total selalu dihitung ulang di server, transisi status pesanan divalidasi per peran, klaim pengantaran terkunci per waiter, dan sesi meja hanya bisa ditutup bila semua pesanan selesai &amp; lunas. Sinkronisasi antar-peran berjalan otomatis setiap beberapa detik.</p>
      </div>
    </div>
  );
}
