import {
  collection, getDocs, doc, getDoc, addDoc, serverTimestamp, query, where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, money, img, el, toast, splitPhones, catsOf } from "./common.js?v=9";
import { TELEGRAM } from "./config.js?v=9";

const $ = (id) => document.getElementById(id);
const put = (node, ...kids) => node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
let products = [];
let settings = {};
let activeCat = "Бүгд";
let searchText = "";

// ---------- Сагс (утсан дээрээ хадгалагдана) ----------
const CART_KEY = "luana_cart";
let cart = loadCart();
function loadCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || {}; } catch { return {}; }
}
function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
  const n = Object.values(cart).reduce((a, b) => a + b, 0);
  $("cartCount").textContent = n;
  $("cartCount").style.display = n ? "" : "none";
}
function addToCart(id, qty = 1) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  const cur = cart[id] || 0;
  const max = typeof p.stock === "number" ? p.stock : 999;
  if (cur + qty > max) { toast("Үлдэгдэл хүрэлцэхгүй байна"); return; }
  cart[id] = cur + qty;
  saveCart();
  toast("Сагсанд нэмэгдлээ ✓");
}
function cartLines() {
  return Object.entries(cart)
    .map(([id, qty]) => ({ p: products.find((x) => x.id === id), qty }))
    .filter((l) => l.p && l.qty > 0);
}
const cartTotal = () => cartLines().reduce((s, l) => s + l.p.price * l.qty, 0);

// ---------- Ачаалах ----------
async function load() {
  try {
    const [sSnap, pSnap] = await Promise.all([
      getDoc(doc(db, "settings", "shop")),
      getDocs(query(collection(db, "products"), where("active", "==", true))),
    ]);
    settings = sSnap.exists() ? sSnap.data() : {};
    products = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    // сагсанд байгаа ч устсан барааг цэвэрлэх
    for (const id of Object.keys(cart)) if (!products.find((p) => p.id === id)) delete cart[id];
    saveCart();
    renderCats();
    renderGrid();
    renderFooter();
    renderBanner();
    hideLoader();
  } catch (e) {
    console.error(e);
    $("status").textContent = "Бараа ачаалж чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.";
    hideLoader();
  }
}

// ---------- Ачаалах анимэйшн ----------
let loaderHidden = false;
function hideLoader() {
  const L = $("loader");
  if (!L || loaderHidden) return;
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!window.__loaderGo && !reduce) { setTimeout(hideLoader, 150); return; } // анимэйшн эхлэхийг хүлээнэ
  const minMs = reduce ? 300 : 2600; // бүх хэсэг унаж дуусаад жаахан зогсоно
  const wait = Math.max(0, (window.__loaderGo || Date.now()) + minMs - Date.now());
  setTimeout(() => {
    if (loaderHidden) return;
    loaderHidden = true;
    L.classList.add("done");
    setTimeout(() => L.remove(), 600);
  }, wait);
}
setTimeout(() => { if (!loaderHidden) { loaderHidden = true; const L = $("loader"); if (L) { L.classList.add("done"); setTimeout(() => L.remove(), 600); } } }, 9000);

function renderCats() {
  const cats = ["Бүгд", ...new Set(products.flatMap(catsOf))];
  const nav = $("cats");
  nav.replaceChildren(
    ...cats.map((c) =>
      el("button", {
        class: "chip" + (c === activeCat ? " on" : ""),
        onclick: () => { activeCat = c; renderCats(); renderGrid(); },
      }, c)
    )
  );
}

function renderGrid() {
  const q = searchText.trim().toLowerCase();
  const list = products.filter((p) =>
    (activeCat === "Бүгд" || catsOf(p).includes(activeCat)) &&
    (!q || (p.name || "").toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q))
  );
  $("status").textContent = products.length === 0 ? "Одоогоор бараа нэмэгдээгүй байна." :
    list.length === 0 ? "Хайлтад тохирох бараа олдсонгүй." : "";
  $("grid").replaceChildren(...list.map(card));
}

function card(p) {
  const soldOut = typeof p.stock === "number" && p.stock <= 0;
  const pic = img(p.images?.[0], 500);
  return el("article", { class: "card" + (soldOut ? " sold" : "") },
    el("button", { class: "card-img", onclick: () => openProduct(p.id), "aria-label": p.name },
      pic ? el("img", { src: pic, alt: p.name || "", loading: "lazy" }) : el("div", { class: "noimg" }, "🛍️"),
      soldOut ? el("span", { class: "tag" }, "Дууссан") : null,
      p.freeDelivery && !soldOut ? el("span", { class: "tag fdtag" }, "🚚 Хүргэлт үнэгүй") : null,
    ),
    el("div", { class: "card-info" },
      el("h3", { onclick: () => openProduct(p.id) }, p.name || ""),
      soldOut && p.restockNote ? el("div", { class: "restock" }, "⏳ " + p.restockNote) : null,
      el("div", { class: "row" },
        el("b", { class: "price" }, money(p.price)),
        soldOut
          ? el("button", { class: "req-btn", onclick: () => openProduct(p.id, true) }, "Хүсэлт")
          : el("button", { class: "add", "aria-label": "Сагсанд нэмэх", onclick: () => addToCart(p.id) }, "+"),
      ),
    ),
  );
}

// ---------- Барааны дэлгэрэнгүй ----------
function openProduct(id, showRequest = false) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  const imgs = (p.images || []).map((u) => img(u, 900)).filter(Boolean);
  const main = el("img", { class: "big", src: imgs[0] || "", alt: p.name || "" });
  const soldOut = typeof p.stock === "number" && p.stock <= 0;
  let qty = 1;
  const qtyEl = el("span", { class: "qty-n" }, "1");
  const cats = catsOf(p);
  const reqBox = el("div");
  put($("productBody"),
    imgs.length ? main : el("div", { class: "noimg big" }, "🛍️"),
    imgs.length > 1 ? el("div", { class: "thumbs" },
      imgs.map((u) => el("img", { src: u, alt: "", onclick: () => { main.src = u; } }))) : null,
    el("h2", {}, p.name || ""),
    el("div", { class: "price big-price" }, money(p.price)),
    p.freeDelivery ? el("div", { class: "fd-line" }, "🚚 Энэ бараа хүргэлт үнэгүй") : null,
    cats.length ? el("div", { class: "pcats" }, cats.map((c) =>
      el("button", { class: "chip small-chip", onclick: () => { activeCat = c; renderCats(); renderGrid(); closeModal("productModal"); } }, c))) : null,
    p.description ? el("p", { class: "desc" }, p.description) : null,
    soldOut
      ? el("div", { class: "soldbox" },
          el("b", {}, "Энэ бараа одоогоор дууссан байна."),
          p.restockNote ? el("div", {}, "⏳ " + p.restockNote) : null,
          el("div", { class: "muted small-t" }, "Танд хэрэгтэй бол хүсэлт үлдээгээрэй. Бид тантай холбогдож хариу өгнө."),
        )
      : (typeof p.stock === "number" ? el("div", { class: "muted" }, `Үлдэгдэл: ${p.stock}`) : null),
    soldOut
      ? reqBox
      : el("div", { class: "row buy" },
          el("div", { class: "qty" },
            el("button", { onclick: () => { qty = Math.max(1, qty - 1); qtyEl.textContent = qty; } }, "−"),
            qtyEl,
            el("button", { onclick: () => { qty++; qtyEl.textContent = qty; } }, "+"),
          ),
          el("button", {
            class: "btn primary",
            onclick: () => { addToCart(p.id, qty); closeModal("productModal"); },
          }, "Сагслах"),
        ),
  );
  if (soldOut) put(reqBox, requestForm(p));
  openModal("productModal");
  if (showRequest) setTimeout(() => reqBox.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
}

// ---------- Дууссан бараанд хүсэлт ----------
function requestForm(p) {
  const f = el("form", { class: "form" },
    el("h3", {}, "🔔 Нэмж захиалах хүсэлт"),
    el("input", { name: "name", placeholder: "Нэр", required: true, maxlength: 80 }),
    el("input", { name: "phone", placeholder: "Утасны дугаар", required: true, inputmode: "tel", maxlength: 20, pattern: "[0-9 +\\-]{8,20}" }),
    el("div", { class: "row gap" },
      el("label", { class: "fld" }, "Хэдэн ширхэг",
        el("input", { name: "qty", type: "number", min: 1, max: 999, value: 1, required: true })),
      el("label", { class: "fld" }, "Хэзээ хэрэгтэй вэ",
        el("input", { name: "neededBy", placeholder: "ж: 1-р сарын 10", maxlength: 60 })),
    ),
    el("textarea", { name: "note", placeholder: "Нэмэлт (өнгө, хэмжээ г.м.)", maxlength: 300, rows: 2 }),
    el("button", { class: "btn primary wide", type: "submit" }, "Хүсэлт илгээх"),
  );
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Илгээж байна...";
    const fd = new FormData(f);
    const r = {
      productId: p.id,
      productName: String(p.name || "").slice(0, 120),
      name: String(fd.get("name") || "").trim(),
      phone: String(fd.get("phone") || "").trim(),
      qty: Math.max(1, Math.min(999, Math.round(Number(fd.get("qty")) || 1))),
      neededBy: String(fd.get("neededBy") || "").trim(),
      note: String(fd.get("note") || "").trim(),
      status: "new",
      createdAt: serverTimestamp(),
    };
    try {
      await addDoc(collection(db, "requests"), r);
      notifyTelegramText([
        `🔔 Дууссан бараанд хүсэлт`,
        `📦 ${r.productName} × ${r.qty}`,
        `👤 ${r.name}  📞 ${r.phone}`,
        r.neededBy ? `📅 Хэзээ: ${r.neededBy}` : "",
        r.note ? `📝 ${r.note}` : "",
      ].filter(Boolean).join("\n"));
      put(f.parentNode || f, el("div", { class: "soldbox ok" },
        el("b", {}, "✓ Хүсэлт хүлээн авлаа!"),
        el("div", {}, "Бараа ирэх боломжтой эсэхийг шалгаад тантай удахгүй холбогдоно.")));
    } catch (e) {
      console.error(e);
      toast("Хүсэлт илгээж чадсангүй. Дахин оролдоно уу.");
      btn.disabled = false; btn.textContent = "Хүсэлт илгээх";
    }
  });
  return f;
}

// ---------- Сагс ----------
function openCart() {
  renderCart();
  openModal("cartModal");
}

let deliveryMethod = "delivery";

function calcDelivery(method = deliveryMethod) {
  const sub = cartTotal();
  const fee = Math.max(0, Number(settings.deliveryFee) || 0);
  const over = Math.max(0, Number(settings.freeOver) || 0);
  if (method === "pickup") return { fee: 0, note: "Очиж авах тул хүргэлтийн төлбөргүй" };
  if (!fee) return { fee: 0, note: "" };
  if (cartLines().some((l) => l.p.freeDelivery)) return { fee: 0, note: "🎉 Хүргэлт үнэгүй бараатай тул хүргэлт үнэгүй" };
  if (over > 0 && sub >= over) return { fee: 0, note: `🎉 ${money(over)}-аас дээш захиалгад хүргэлт үнэгүй` };
  return { fee, note: over > 0 ? `Дахиад ${money(over - sub)}-ийн бараа авбал хүргэлт үнэгүй` : "" };
}

function totalsBox() {
  const box = el("div", { class: "totals" });
  box.update = () => {
    const sub = cartTotal();
    const d = calcDelivery();
    put(box,
      el("div", { class: "trow" }, el("span", {}, "Барааны дүн"), el("span", {}, money(sub))),
      el("div", { class: "trow" }, el("span", {}, deliveryMethod === "pickup" ? "Очиж авна" : "Хүргэлт"),
        el("span", {}, d.fee ? money(d.fee) : "Үнэгүй")),
      d.note ? el("div", { class: "tnote" }, d.note) : null,
      el("div", { class: "trow big-t" }, el("span", {}, "Нийт"), el("b", {}, money(sub + d.fee))),
    );
  };
  box.update();
  return box;
}

function renderCart() {
  const lines = cartLines();
  const body = $("cartBody");
  if (!lines.length) {
    put(body, el("h2", {}, "Сагс"), el("p", { class: "muted" }, "Сагс хоосон байна."));
    return;
  }
  if (!settings.pickupEnabled) deliveryMethod = "delivery";
  const totals = totalsBox();
  put(body,
    el("h2", {}, "Сагс"),
    el("div", { class: "lines" }, lines.map(({ p, qty }) =>
      el("div", { class: "line" },
        p.images?.[0] ? el("img", { src: img(p.images[0], 160), alt: "" }) : el("div", { class: "noimg thumb" }, "🛍️"),
        el("div", { class: "grow" },
          el("div", { class: "lname" }, p.name || ""),
          el("div", { class: "muted" }, money(p.price), p.freeDelivery ? el("span", { class: "fd" }, "🚚 Үнэгүй") : null),
        ),
        el("div", { class: "qty small" },
          el("button", { onclick: () => { cart[p.id]--; if (cart[p.id] <= 0) delete cart[p.id]; saveCart(); renderCart(); } }, "−"),
          el("span", { class: "qty-n" }, qty),
          el("button", { onclick: () => { addToCart(p.id); renderCart(); } }, "+"),
        ),
      )
    )),
    totals,
    checkoutForm(totals),
  );
}

function checkoutForm(totals) {
  const addr = el("textarea", { name: "address", placeholder: "Хаяг (дүүрэг, хороо, байр, тоот)", maxlength: 300, rows: 2 });
  const pickupInfo = el("div", { class: "bank small-t" }, "📍 ", settings.pickupAddress || "Очиж авах хаягийг бид утсаар хэлнэ.");
  function applyMethod() {
    const pick = deliveryMethod === "pickup";
    addr.hidden = pick; addr.required = !pick;
    pickupInfo.hidden = !pick;
    methodBtns.forEach((b) => b.classList.toggle("on", b.dataset.m === deliveryMethod));
    totals.update();
  }
  const methodBtns = [
    el("button", { type: "button", class: "chip", "data-m": "delivery", onclick: () => { deliveryMethod = "delivery"; applyMethod(); } }, "🚚 Хүргүүлэх"),
    el("button", { type: "button", class: "chip", "data-m": "pickup", onclick: () => { deliveryMethod = "pickup"; applyMethod(); } }, "🏪 Очиж авах"),
  ];
  const f = el("form", { class: "form" },
    el("h3", {}, "Хүргэлтийн мэдээлэл"),
    settings.pickupEnabled ? el("div", { class: "bank-tabs" }, methodBtns) : null,
    el("input", { name: "name", placeholder: "Нэр", required: true, maxlength: 80 }),
    el("input", { name: "phone", placeholder: "Утасны дугаар", required: true, inputmode: "tel", maxlength: 20, pattern: "[0-9 +\\-]{8,20}" }),
    addr,
    pickupInfo,
    el("textarea", { name: "note", placeholder: "Нэмэлт тэмдэглэл (заавал биш)", maxlength: 300, rows: 2 }),
    settings.deliveryNote ? el("p", { class: "muted small-t" }, settings.deliveryNote) : null,
    el("button", { class: "btn primary wide", type: "submit" }, "Захиалах"),
  );
  applyMethod();
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Илгээж байна...";
    const fd = new FormData(f);
    const lines = cartLines();
    const code = "L" + Date.now().toString().slice(-6);
    const subtotal = cartTotal();
    const d = calcDelivery();
    const pick = deliveryMethod === "pickup";
    const order = {
      code,
      items: lines.map(({ p, qty }) => ({ id: p.id, name: p.name, price: p.price, qty })),
      subtotal,
      deliveryFee: d.fee,
      delivery: pick ? "pickup" : "delivery",
      total: subtotal + d.fee,
      customer: {
        name: String(fd.get("name") || "").trim(),
        phone: String(fd.get("phone") || "").trim(),
        address: pick ? "Очиж авна" : String(fd.get("address") || "").trim(),
        note: String(fd.get("note") || "").trim(),
      },
      status: "new",
      createdAt: serverTimestamp(),
    };
    try {
      await addDoc(collection(db, "orders"), order);
      notifyTelegram(order);
      cart = {}; saveCart();
      showPayment(order);
    } catch (e) {
      console.error(e);
      toast("Захиалга илгээж чадсангүй. Дахин оролдоно уу.");
      btn.disabled = false; btn.textContent = "Захиалах";
    }
  });
  return f;
}

function getAccounts() {
  const s = settings;
  if (Array.isArray(s.accounts) && s.accounts.length) return s.accounts.filter((x) => x && (x.accountNumber || x.qrUrl));
  if (s.accountNumber || s.qpayQrUrl) return [{ bankName: s.bankName, accountNumber: s.accountNumber, accountName: s.accountName, qrUrl: s.qpayQrUrl }];
  return [];
}
function getPhones() {
  const s = settings;
  return splitPhones(Array.isArray(s.phones) && s.phones.length ? s.phones : String(s.phone || ""));
}
const qrDownload = (u) => (u && u.includes("res.cloudinary.com") && u.includes("/upload/"))
  ? u.replace("/upload/", "/upload/fl_attachment:luana-qpay-qr/") : u;

function showPayment(order) {
  const accs = getAccounts();
  const phones = getPhones();
  const ref = `${order.code} ${order.customer.phone}`;
  let sel = 0;
  const accBox = el("div");

  function renderAcc() {
    const a = accs[sel];
    if (!a) { put(accBox); return; }
    put(accBox,
      accs.length > 1 ? el("div", { class: "bank-tabs" }, accs.map((x, i) =>
        el("button", { class: "chip" + (i === sel ? " on" : ""), onclick: () => { sel = i; renderAcc(); } }, x.bankName || `Данс ${i + 1}`))) : null,
      a.qrUrl ? el("div", { class: "qr" },
        el("img", { src: img(a.qrUrl, 600), alt: "QPay QR" }),
        el("p", { class: "muted small-t" }, "Өөр утаснаас: банкны апп-аараа QR-ийг уншуулна."),
        el("p", { class: "muted small-t" }, "Энэ утаснаас: QR зургийг хадгалаад, банкны апп → QPay → зургаас уншуулна."),
        el("a", { class: "btn small", href: qrDownload(a.qrUrl), target: "_blank", rel: "noopener" }, "⬇ QR зураг хадгалах"),
      ) : null,
      a.accountNumber ? el("div", { class: "bank" },
        a.bankName ? el("div", {}, "Банк: ", el("b", {}, a.bankName)) : null,
        el("div", {}, "Данс: ", el("b", {}, a.accountNumber),
          el("button", { class: "copy", onclick: () => copy(a.accountNumber) }, "хуулах")),
        a.accountName ? el("div", {}, "Хүлээн авагч: ", el("b", {}, a.accountName)) : null,
      ) : null,
    );
  }
  renderAcc();

  put($("cartBody"),
    el("div", { class: "done" }, "✓"),
    el("h2", { class: "center" }, "Захиалга хүлээн авлаа!"),
    el("p", { class: "center muted" }, "Захиалгын дугаар: ", el("b", {}, order.code)),
    el("p", { class: "center muted small-t" },
      `Бараа ${money(order.subtotal)} + ${order.delivery === "pickup" ? "очиж авна" : "хүргэлт " + (order.deliveryFee ? money(order.deliveryFee) : "үнэгүй")}`),
    el("div", { class: "total" }, el("span", {}, "Төлөх дүн"), el("b", {}, money(order.total)),
      el("button", { class: "copy", onclick: () => copy(String(order.total)) }, "хуулах")),
    el("h3", {}, accs.length > 1 ? "Төлбөр төлөх данс сонгоно уу" : "Төлбөр төлөх"),
    accs.length ? accBox : el("p", { class: "muted" }, "Төлбөрийн мэдээллийг бид утсаар хэлж өгнө."),
    el("div", { class: "bank" },
      el("div", {}, "Гүйлгээний утга: ", el("b", {}, ref),
        el("button", { class: "copy", onclick: () => copy(ref) }, "хуулах")),
    ),
    el("p", { class: "muted small-t" }, "Төлбөр орсны дараа бид тантай холбогдож хүргэлтээ тохирно."),
    phones.length ? el("div", { class: "phones" }, el("span", { class: "muted small-t" }, "Асуух зүйл байвал:"),
      phones.map((p) => el("a", { class: "btn small", href: "tel:" + p.replace(/[^0-9+]/g, "") }, "📞 " + p))) : null,
    el("button", { class: "btn wide", onclick: () => closeModal("cartModal") }, "Дэлгүүр рүү буцах"),
  );
}

function notifyTelegramText(text) {
  try {
    if (!TELEGRAM?.botToken || !TELEGRAM?.chatId) return;
    const body = new URLSearchParams({ chat_id: String(TELEGRAM.chatId), text: String(text).slice(0, 3500) });
    fetch(`https://api.telegram.org/bot${TELEGRAM.botToken}/sendMessage`, { method: "POST", mode: "no-cors", body, keepalive: true }).catch(() => {});
  } catch {}
}

function notifyTelegram(o) {
  try {
    if (!TELEGRAM?.botToken || !TELEGRAM?.chatId) return;
    const c = o.customer;
    const text = [
      `🛍️ Шинэ захиалга ${o.code}`,
      `💰 ${money(o.total)} (бараа ${money(o.subtotal)} + ${o.delivery === "pickup" ? "очиж авна" : "хүргэлт " + money(o.deliveryFee)})`,
      `👤 ${c.name}  📞 ${c.phone}`,
      `📍 ${c.address}`,
      c.note ? `📝 ${c.note}` : "",
      "",
      ...o.items.map((i) => `• ${i.name} × ${i.qty} = ${money(i.price * i.qty)}`),
    ].filter((x) => x !== null).join("\n").slice(0, 3500);
    const body = new URLSearchParams({ chat_id: String(TELEGRAM.chatId), text });
    fetch(`https://api.telegram.org/bot${TELEGRAM.botToken}/sendMessage`, {
      method: "POST", mode: "no-cors", body, keepalive: true,
    }).catch(() => {});
  } catch {}
}

async function copy(t) {
  try { await navigator.clipboard.writeText(t); toast("Хуулагдлаа"); } catch { toast(t); }
}

function renderBanner() {
  const over = Number(settings.freeOver) || 0;
  const fee = Number(settings.deliveryFee) || 0;
  const b = $("banner");
  if (!b) return;
  const parts = [];
  if (fee && over) parts.push(`🚚 ${money(over)}-аас дээш захиалгад хүргэлт үнэгүй`);
  else if (fee) parts.push(`🚚 Хүргэлт ${money(fee)}`);
  if (settings.pickupEnabled) parts.push("🏪 Очиж авах боломжтой");
  b.textContent = parts.join("  ·  ");
  b.hidden = !parts.length;
}

function renderFooter() {
  const s = settings;
  const links = [];
  for (const p of getPhones()) links.push(el("a", { href: "tel:" + p.replace(/[^0-9+]/g, "") }, "📞 " + p));
  if (s.facebook && String(s.facebook).startsWith("https://")) links.push(el("a", { href: s.facebook, target: "_blank", rel: "noopener" }, "Facebook"));
  if (s.instagram && String(s.instagram).startsWith("https://")) links.push(el("a", { href: s.instagram, target: "_blank", rel: "noopener" }, "Instagram"));
  $("footer").replaceChildren(el("div", { class: "flinks" }, links), el("div", { class: "muted" }, "© Luana shop"));
}

// ---------- Модал ----------
function openModal(id) { $(id).hidden = false; document.body.classList.add("noscroll"); }
function closeModal(id) { $(id).hidden = true; document.body.classList.remove("noscroll"); }
document.querySelectorAll(".modal").forEach((m) => {
  m.addEventListener("click", (e) => {
    if (e.target === m || e.target.closest("[data-close]")) closeModal(m.id);
  });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") document.querySelectorAll(".modal").forEach((m) => { if (!m.hidden) closeModal(m.id); });
});

$("cartBtn").addEventListener("click", openCart);
$("search").addEventListener("input", (e) => { searchText = e.target.value; renderGrid(); });
saveCart();
load();
