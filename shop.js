import {
  collection, getDocs, doc, getDoc, addDoc, serverTimestamp, query, where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, money, img, el, toast } from "./common.js";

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
  } catch (e) {
    console.error(e);
    $("status").textContent = "Бараа ачаалж чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.";
  }
}

function renderCats() {
  const cats = ["Бүгд", ...new Set(products.map((p) => p.category).filter(Boolean))];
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
    (activeCat === "Бүгд" || p.category === activeCat) &&
    (!q || (p.name || "").toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q))
  );
  $("status").textContent = products.length === 0 ? "Одоогоор бараа нэмэгдээгүй байна." :
    list.length === 0 ? "Хайлтад тохирох бараа олдсонгүй." : "";
  $("grid").replaceChildren(...list.map(card));
}

function card(p) {
  const soldOut = typeof p.stock === "number" && p.stock <= 0;
  const pic = img(p.images?.[0], 500);
  return el("article", { class: "card" },
    el("button", { class: "card-img", onclick: () => openProduct(p.id), "aria-label": p.name },
      pic ? el("img", { src: pic, alt: p.name || "", loading: "lazy" }) : el("div", { class: "noimg" }, "🛍️"),
      soldOut ? el("span", { class: "tag" }, "Дууссан") : null,
    ),
    el("div", { class: "card-info" },
      el("h3", { onclick: () => openProduct(p.id) }, p.name || ""),
      el("div", { class: "row" },
        el("b", { class: "price" }, money(p.price)),
        el("button", {
          class: "add", disabled: soldOut, "aria-label": "Сагсанд нэмэх",
          onclick: () => addToCart(p.id),
        }, "+"),
      ),
    ),
  );
}

// ---------- Барааны дэлгэрэнгүй ----------
function openProduct(id) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  const imgs = (p.images || []).map((u) => img(u, 900)).filter(Boolean);
  const main = el("img", { class: "big", src: imgs[0] || "", alt: p.name || "" });
  const soldOut = typeof p.stock === "number" && p.stock <= 0;
  let qty = 1;
  const qtyEl = el("span", { class: "qty-n" }, "1");
  put($("productBody"),
    imgs.length ? main : el("div", { class: "noimg big" }, "🛍️"),
    imgs.length > 1 ? el("div", { class: "thumbs" },
      imgs.map((u) => el("img", { src: u, alt: "", onclick: () => { main.src = u; } }))) : null,
    el("h2", {}, p.name || ""),
    el("div", { class: "price big-price" }, money(p.price)),
    p.category ? el("div", { class: "muted" }, p.category) : null,
    p.description ? el("p", { class: "desc" }, p.description) : null,
    typeof p.stock === "number" ? el("div", { class: "muted" }, soldOut ? "Дууссан" : `Үлдэгдэл: ${p.stock}`) : null,
    el("div", { class: "row buy" },
      el("div", { class: "qty" },
        el("button", { onclick: () => { qty = Math.max(1, qty - 1); qtyEl.textContent = qty; } }, "−"),
        qtyEl,
        el("button", { onclick: () => { qty++; qtyEl.textContent = qty; } }, "+"),
      ),
      el("button", {
        class: "btn primary", disabled: soldOut,
        onclick: () => { addToCart(p.id, qty); closeModal("productModal"); },
      }, "Сагслах"),
    ),
  );
  openModal("productModal");
}

// ---------- Сагс ----------
function openCart() {
  renderCart();
  openModal("cartModal");
}

function renderCart() {
  const lines = cartLines();
  const body = $("cartBody");
  if (!lines.length) {
    put(body,el("h2", {}, "Сагс"), el("p", { class: "muted" }, "Сагс хоосон байна."));
    return;
  }
  put(body,
    el("h2", {}, "Сагс"),
    el("div", { class: "lines" }, lines.map(({ p, qty }) =>
      el("div", { class: "line" },
        p.images?.[0] ? el("img", { src: img(p.images[0], 160), alt: "" }) : el("div", { class: "noimg thumb" }, "🛍️"),
        el("div", { class: "grow" },
          el("div", { class: "lname" }, p.name || ""),
          el("div", { class: "muted" }, money(p.price)),
        ),
        el("div", { class: "qty small" },
          el("button", { onclick: () => { cart[p.id]--; if (cart[p.id] <= 0) delete cart[p.id]; saveCart(); renderCart(); } }, "−"),
          el("span", { class: "qty-n" }, qty),
          el("button", { onclick: () => { addToCart(p.id); renderCart(); } }, "+"),
        ),
      )
    )),
    el("div", { class: "total" }, el("span", {}, "Нийт"), el("b", {}, money(cartTotal()))),
    checkoutForm(),
  );
}

function checkoutForm() {
  const f = el("form", { class: "form" },
    el("h3", {}, "Хүргэлтийн мэдээлэл"),
    el("input", { name: "name", placeholder: "Нэр", required: true, maxlength: 80 }),
    el("input", { name: "phone", placeholder: "Утасны дугаар", required: true, inputmode: "tel", maxlength: 20, pattern: "[0-9 +\\-]{8,20}" }),
    el("textarea", { name: "address", placeholder: "Хаяг (дүүрэг, хороо, байр, тоот)", required: true, maxlength: 300, rows: 2 }),
    el("textarea", { name: "note", placeholder: "Нэмэлт тэмдэглэл (заавал биш)", maxlength: 300, rows: 2 }),
    settings.deliveryNote ? el("p", { class: "muted small-t" }, settings.deliveryNote) : null,
    el("button", { class: "btn primary wide", type: "submit" }, "Захиалах"),
  );
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Илгээж байна...";
    const fd = new FormData(f);
    const lines = cartLines();
    const code = "L" + Date.now().toString().slice(-6);
    const order = {
      code,
      items: lines.map(({ p, qty }) => ({ id: p.id, name: p.name, price: p.price, qty })),
      total: cartTotal(),
      customer: {
        name: String(fd.get("name") || "").trim(),
        phone: String(fd.get("phone") || "").trim(),
        address: String(fd.get("address") || "").trim(),
        note: String(fd.get("note") || "").trim(),
      },
      status: "new",
      createdAt: serverTimestamp(),
    };
    try {
      await addDoc(collection(db, "orders"), order);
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

function showPayment(order) {
  const s = settings;
  put($("cartBody"),
    el("div", { class: "done" }, "✓"),
    el("h2", { class: "center" }, "Захиалга хүлээн авлаа!"),
    el("p", { class: "center muted" }, "Захиалгын дугаар: ", el("b", {}, order.code)),
    el("div", { class: "total" }, el("span", {}, "Төлөх дүн"), el("b", {}, money(order.total))),
    el("h3", {}, "Төлбөр төлөх"),
    s.qpayQrUrl ? el("div", { class: "qr" },
      el("img", { src: img(s.qpayQrUrl, 600), alt: "QPay QR" }),
      el("p", { class: "muted small-t" }, "Банкны апп-аараа QR кодыг уншуулж төлнө үү.")) : null,
    s.accountNumber ? el("div", { class: "bank" },
      s.bankName ? el("div", {}, "Банк: ", el("b", {}, s.bankName)) : null,
      el("div", {}, "Данс: ", el("b", {}, s.accountNumber),
        el("button", { class: "copy", onclick: () => copy(s.accountNumber) }, "хуулах")),
      s.accountName ? el("div", {}, "Хүлээн авагч: ", el("b", {}, s.accountName)) : null,
    ) : null,
    el("div", { class: "bank" },
      el("div", {}, "Гүйлгээний утга: ", el("b", {}, `${order.code} ${order.customer.phone}`),
        el("button", { class: "copy", onclick: () => copy(`${order.code} ${order.customer.phone}`) }, "хуулах")),
    ),
    el("p", { class: "muted small-t" },
      "Төлбөр орсны дараа бид тантай холбогдож хүргэлтээ тохирно.",
      s.phone ? ` Асуух зүйл байвал: ${s.phone}` : ""),
    el("button", { class: "btn wide", onclick: () => closeModal("cartModal") }, "Дэлгүүр рүү буцах"),
  );
}

async function copy(t) {
  try { await navigator.clipboard.writeText(t); toast("Хуулагдлаа"); } catch { toast(t); }
}

function renderFooter() {
  const s = settings;
  const links = [];
  if (s.phone) links.push(el("a", { href: "tel:" + String(s.phone).replace(/[^0-9+]/g, "") }, "📞 " + s.phone));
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
