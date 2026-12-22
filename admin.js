import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { app, db, money, img, el, toast, splitPhones, catsOf } from "./common.js?v=9";
import { ADMIN_EMAIL, CLOUDINARY } from "./config.js?v=9";

const $ = (id) => document.getElementById(id);
const F = (form, n) => form.elements.namedItem(n);
const auth = getAuth(app);
let unsub = [];
let products = [];
let orders = [];
let editingId = null;
let pfImages = [];

const STATUS = {
  new: "Шинэ", paid: "Төлсөн", shipped: "Хүргэлтэд", done: "Дууссан", cancelled: "Цуцалсан",
};

// ---------- Нэвтрэлт ----------
onAuthStateChanged(auth, (user) => {
  unsub.forEach((u) => u()); unsub = [];
  const ok = user && user.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  $("loginView").hidden = !!ok;
  $("appView").hidden = !ok;
  $("logoutBtn").hidden = !user;
  if (user && !ok) $("loginErr").textContent = "Энэ имэйл админ эрхгүй байна.";
  if (ok) start();
});

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  $("loginErr").textContent = "";
  try {
    await signInWithEmailAndPassword(auth, String(fd.get("email")), String(fd.get("password")));
  } catch (err) {
    console.error(err);
    $("loginErr").textContent = "Имэйл эсвэл нууц үг буруу байна.";
  }
});
$("logoutBtn").addEventListener("click", () => signOut(auth));

// ---------- Табууд ----------
document.querySelectorAll(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === t));
    for (const name of ["orders", "requests", "products", "settings"]) $("tab-" + name).hidden = t.dataset.tab !== name;
  })
);

function start() {
  unsub.push(onSnapshot(query(collection(db, "products"), orderBy("createdAt", "desc")), (s) => {
    products = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProducts();
  }, (e) => { console.error(e); toast("Бараа ачаалж чадсангүй"); }));
  unsub.push(onSnapshot(query(collection(db, "orders"), orderBy("createdAt", "desc")), (s) => {
    orders = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    checkNewOrders(orders);
    renderOrders();
  }, (e) => { console.error(e); toast("Захиалга ачаалж чадсангүй"); }));
  watchRequests();
  loadSettings();
}

// ---------- Захиалга ----------
$("orderFilter").addEventListener("change", renderOrders);

function renderOrders() {
  const f = $("orderFilter").value;
  const list = orders.filter((o) => f === "all" || o.status === f);
  const n = orders.filter((o) => o.status === "new").length;
  $("newCount").textContent = n;
  $("newCount").style.display = n ? "" : "none";
  if (!list.length) { $("orderList").replaceChildren(el("p", { class: "muted" }, "Захиалга алга.")); return; }
  $("orderList").replaceChildren(...list.map(orderCard));
}

function orderCard(o) {
  const d = o.createdAt?.toDate ? o.createdAt.toDate() : null;
  const sel = el("select", {
    onchange: async (e) => {
      try { await updateDoc(doc(db, "orders", o.id), { status: e.target.value }); toast("Төлөв шинэчлэгдлээ"); }
      catch (err) { console.error(err); toast("Хадгалж чадсангүй"); }
    },
  }, Object.entries(STATUS).map(([k, v]) => el("option", { value: k, selected: o.status === k }, v)));
  const c = o.customer || {};
  // Захиалгын дүнг барааны үнээр дахин тооцож шалгах
  const recomputed = (o.items || []).reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0) + (Number(o.deliveryFee) || 0);
  const dl = o.delivery === "pickup" ? "🏪 Очиж авна" : `🚚 Хүргэлт: ${o.deliveryFee ? money(o.deliveryFee) : "үнэгүй"}`;
  return el("div", { class: "order status-" + (o.status || "new") },
    el("div", { class: "row between" },
      el("b", {}, o.code || o.id.slice(0, 6)),
      el("span", { class: "muted small-t" }, d ? d.toLocaleString("mn-MN") : ""),
    ),
    el("div", {}, el("b", {}, c.name || ""), " · ",
      el("a", { href: "tel:" + String(c.phone || "").replace(/[^0-9+]/g, "") }, c.phone || "")),
    el("div", { class: "muted" }, c.address || ""),
    c.note ? el("div", { class: "muted" }, "📝 " + c.note) : null,
    el("ul", { class: "items" }, (o.items || []).map((i) =>
      el("li", {}, `${i.name} × ${i.qty}`, el("span", {}, money(i.price * i.qty))))),
    el("div", { class: "row between" },
      el("div", {}, el("div", { class: "muted small-t" }, dl), el("b", {}, "Нийт: " + money(o.total))),
      sel,
    ),
    recomputed !== o.total ? el("div", { class: "err" }, "⚠ Дүн таарахгүй байна, шалгаарай") : null,
    el("div", { class: "muted small-t" }, "Гүйлгээний утга: " + (o.code || "") + " " + (c.phone || "")),
  );
}

// ---------- Бараа ----------
function renderProducts() {
  renderCatPick();
  if (!products.length) { $("productList").replaceChildren(el("p", { class: "muted" }, "Бараа алга. «+ Шинэ бараа» дарж нэмнэ үү.")); return; }
  $("productList").replaceChildren(...products.map((p) =>
    el("div", { class: "aitem" + (p.active ? "" : " off") },
      p.images?.[0] ? el("img", { src: img(p.images[0], 160), alt: "" }) : el("div", { class: "noimg thumb" }, "🛍️"),
      el("div", { class: "grow" },
        el("b", {}, p.name || ""),
        el("div", { class: "muted small-t" },
          money(p.price),
          typeof p.stock === "number" ? ` · Үлдэгдэл: ${p.stock}` : "",
          catsOf(p).length ? ` · ${catsOf(p).join(", ")}` : "",
          p.freeDelivery ? " · 🚚 Үнэгүй хүргэлт" : "",
          p.active ? "" : " · Нуусан"),
      ),
      el("button", { class: "btn small", onclick: () => editProduct(p) }, "Засах"),
      el("button", { class: "btn small danger", onclick: () => removeProduct(p) }, "Устгах"),
    )));
}

$("newProductBtn").addEventListener("click", () => editProduct(null));
$("pfCancel").addEventListener("click", () => { $("productForm").hidden = true; });

function editProduct(p) {
  editingId = p ? p.id : null;
  const f = $("productForm");
  f.reset();
  $("pfTitle").textContent = p ? "Бараа засах" : "Шинэ бараа";
  F(f,"name").value = p?.name || "";
  F(f,"price").value = p?.price ?? "";
  F(f,"stock").value = typeof p?.stock === "number" ? p.stock : "";
  F(f,"category").value = p ? catsOf(p).join(", ") : "";
  F(f,"restockNote").value = p?.restockNote || "";
  renderCatPick();
  F(f,"description").value = p?.description || "";
  F(f,"active").checked = p ? !!p.active : true;
  F(f,"freeDelivery").checked = !!p?.freeDelivery;
  pfImages = [...(p?.images || [])];
  renderPfImages();
  f.hidden = false;
  f.scrollIntoView({ behavior: "smooth" });
}

function renderPfImages() {
  $("pfImages").replaceChildren(...pfImages.map((u, i) =>
    el("div", { class: "ithumb" },
      el("img", { src: img(u, 200), alt: "" }),
      el("button", { type: "button", title: "Устгах", onclick: () => { pfImages.splice(i, 1); renderPfImages(); } }, "×"),
      i > 0 ? el("button", { type: "button", class: "left", title: "Гол зураг болгох",
        onclick: () => { pfImages.unshift(...pfImages.splice(i, 1)); renderPfImages(); } }, "★") : null,
    )));
}

$("pfFile").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  for (let i = 0; i < files.length; i++) {
    $("pfUploading").textContent = `Зураг оруулж байна ${i + 1}/${files.length}...`;
    try { pfImages.push(await upload(files[i])); renderPfImages(); }
    catch (err) { console.error(err); toast("Зураг оруулж чадсангүй"); }
  }
  $("pfUploading").textContent = "";
});

$("productForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const stockRaw = String(F(f,"stock").value).trim();
  const data = {
    name: F(f,"name").value.trim(),
    price: Math.max(0, Math.round(Number(F(f,"price").value) || 0)),
    stock: stockRaw === "" ? null : Math.max(0, Math.round(Number(stockRaw))),
    categories: catsOf({ category: F(f,"category").value }),
    category: catsOf({ category: F(f,"category").value }).join(", "),
    restockNote: F(f,"restockNote").value.trim(),
    description: F(f,"description").value.trim(),
    active: F(f,"active").checked,
    freeDelivery: F(f,"freeDelivery").checked,
    images: pfImages,
    updatedAt: serverTimestamp(),
  };
  try {
    if (editingId) await updateDoc(doc(db, "products", editingId), data);
    else await addDoc(collection(db, "products"), { ...data, createdAt: serverTimestamp() });
    toast("Хадгалагдлаа ✓");
    f.hidden = true;
  } catch (err) { console.error(err); toast("Хадгалж чадсангүй"); }
});

async function removeProduct(p) {
  if (!confirm(`«${p.name}» барааг устгах уу? Буцаах боломжгүй.`)) return;
  try { await deleteDoc(doc(db, "products", p.id)); toast("Устгагдлаа"); }
  catch (err) { console.error(err); toast("Устгаж чадсангүй"); }
}

// ---------- Ангилал сонгох товчнууд ----------
function renderCatPick() {
  const box = $("catPick"); if (!box) return;
  const f = $("productForm"); const inp = F(f, "category");
  const cur = catsOf({ category: inp.value });
  const all = [...new Set(products.flatMap(catsOf))];
  box.replaceChildren(...all.map((c) => el("button", {
    type: "button", class: "chip small-chip" + (cur.includes(c) ? " on" : ""),
    onclick: () => {
      const now = catsOf({ category: inp.value });
      inp.value = (now.includes(c) ? now.filter((x) => x !== c) : [...now, c]).join(", ");
      renderCatPick();
    },
  }, c)));
}
document.addEventListener("input", (e) => { if (e.target?.name === "category") renderCatPick(); });

// ---------- Дууссан бараанд ирсэн хүсэлт ----------
const REQ = { new: "Шинэ", contacted: "Холбогдсон", ordered: "Захиалсан", closed: "Хаасан" };
let requests = [];
let knownReq = null;
$("reqFilter").addEventListener("change", renderRequests);
function watchRequests() {
  unsub.push(onSnapshot(query(collection(db, "requests"), orderBy("createdAt", "desc")), (s) => {
    requests = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const ids = new Set(requests.map((r) => r.id));
    if (knownReq) {
      const fresh = requests.filter((r) => !knownReq.has(r.id));
      if (fresh.length) { beep(); toast(`🔔 Шинэ хүсэлт: ${fresh[0].productName} × ${fresh[0].qty}`); }
    }
    knownReq = ids;
    renderRequests();
  }, (e) => { console.error(e); }));
}
function renderRequests() {
  const f = $("reqFilter").value;
  const list = requests.filter((r) => f === "all" || r.status === f);
  const n = requests.filter((r) => r.status === "new").length;
  $("reqCount").textContent = n; $("reqCount").style.display = n ? "" : "none";
  if (!list.length) { $("reqList").replaceChildren(el("p", { class: "muted" }, "Хүсэлт алга.")); return; }
  $("reqList").replaceChildren(...list.map((r) => {
    const d = r.createdAt?.toDate ? r.createdAt.toDate() : null;
    return el("div", { class: "order status-" + (r.status === "new" ? "new" : r.status === "closed" ? "cancelled" : r.status === "ordered" ? "done" : "paid") },
      el("div", { class: "row between" }, el("b", {}, `📦 ${r.productName || ""} × ${r.qty || 1}`),
        el("span", { class: "muted small-t" }, d ? d.toLocaleString("mn-MN") : "")),
      el("div", {}, el("b", {}, r.name || ""), " · ",
        el("a", { href: "tel:" + String(r.phone || "").replace(/[^0-9+]/g, "") }, r.phone || "")),
      r.neededBy ? el("div", {}, "📅 Хэзээ хэрэгтэй: " + r.neededBy) : null,
      r.note ? el("div", { class: "muted" }, "📝 " + r.note) : null,
      el("div", { class: "row between" },
        el("select", { onchange: async (e) => {
          try { await updateDoc(doc(db, "requests", r.id), { status: e.target.value }); toast("Шинэчлэгдлээ"); }
          catch (err) { console.error(err); toast("Хадгалж чадсангүй"); } } },
          Object.entries(REQ).map(([k, v]) => el("option", { value: k, selected: r.status === k }, v))),
        el("button", { class: "btn small danger", onclick: async () => {
          if (!confirm("Энэ хүсэлтийг устгах уу?")) return;
          try { await deleteDoc(doc(db, "requests", r.id)); } catch (err) { console.error(err); toast("Устгаж чадсангүй"); } } }, "Устгах"),
      ),
    );
  }));
}

// ---------- Cloudinary руу зураг оруулах ----------
async function upload(file) {
  if (!CLOUDINARY.cloudName || CLOUDINARY.cloudName.startsWith("ТАНЫ")) {
    throw new Error("config.js дотор Cloudinary тохиргоог оруулаагүй байна");
  }
  const fd = new FormData();
  fd.append("file", file);
  fd.append("upload_preset", CLOUDINARY.uploadPreset);
  fd.append("folder", "luana-shop");
  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUDINARY.cloudName)}/image/upload`, {
    method: "POST", body: fd,
  });
  if (!res.ok) throw new Error("upload failed " + res.status);
  const j = await res.json();
  return j.secure_url;
}

// ---------- Тохиргоо ----------
let accounts = [];

async function loadSettings() {
  try {
    const s = await getDoc(doc(db, "settings", "shop"));
    const d = s.exists() ? s.data() : {};
    const f = $("settingsForm");
    F(f, "phones").value = splitPhones(Array.isArray(d.phones) && d.phones.length ? d.phones : String(d.phone || "")).join("\n");
    for (const k of ["facebook", "instagram", "deliveryNote", "pickupAddress"]) F(f, k).value = d[k] || "";
    F(f, "deliveryFee").value = d.deliveryFee ?? "";
    F(f, "freeOver").value = d.freeOver || "";
    F(f, "pickupEnabled").checked = !!d.pickupEnabled;
    if (Array.isArray(d.accounts)) accounts = d.accounts.map((a) => ({ ...a }));
    else if (d.accountNumber || d.qpayQrUrl) {
      accounts = [{ bankName: d.bankName || "", accountNumber: d.accountNumber || "", accountName: d.accountName || "", qrUrl: d.qpayQrUrl || "" }];
    } else accounts = [];
    if (!accounts.length) accounts.push({ bankName: "", accountNumber: "", accountName: "", qrUrl: "" });
    renderAccounts();
  } catch (err) { console.error(err); }
}

function renderAccounts() {
  $("accountList").replaceChildren(...accounts.map((a, i) => {
    const inp = (key, ph, max) => el("input", {
      value: a[key] || "", placeholder: ph, maxlength: max,
      oninput: (e) => { a[key] = e.target.value; },
    });
    const file = el("input", { type: "file", accept: "image/*", hidden: true,
      onchange: async (e) => {
        const fl = e.target.files[0]; e.target.value = "";
        if (!fl) return;
        try { a.qrUrl = await upload(fl); renderAccounts(); toast("QR оруулсан. «Хадгалах» дарна уу."); }
        catch (err) { console.error(err); toast("Зураг оруулж чадсангүй"); }
      } });
    return el("div", { class: "acc" },
      el("div", { class: "row between" },
        el("b", {}, `Данс ${i + 1}`),
        el("button", { type: "button", class: "btn small danger",
          onclick: () => { if (confirm("Энэ дансыг хасах уу?")) { accounts.splice(i, 1); renderAccounts(); } } }, "Хасах"),
      ),
      inp("bankName", "Банкны нэр (жишээ: Голомт банк)", 60),
      inp("accountNumber", "Дансны дугаар / IBAN", 40),
      inp("accountName", "Данс эзэмшигчийн нэр", 80),
      el("div", { class: "row" },
        a.qrUrl ? el("img", { class: "qr-prev", src: img(a.qrUrl, 300), alt: "" }) : null,
        el("label", { class: "btn small upload" }, a.qrUrl ? "📷 QR солих" : "📷 QPay QR оруулах (заавал биш)", file),
        a.qrUrl ? el("button", { type: "button", class: "btn small", onclick: () => { a.qrUrl = ""; renderAccounts(); } }, "QR устгах") : null,
      ),
    );
  }));
}
$("addAccount").addEventListener("click", () => {
  accounts.push({ bankName: "", accountNumber: "", accountName: "", qrUrl: "" });
  renderAccounts();
});

$("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const data = {
    phones: splitPhones(F(f, "phones").value),
    accounts: accounts
      .map((a) => ({ bankName: (a.bankName || "").trim(), accountNumber: (a.accountNumber || "").trim(), accountName: (a.accountName || "").trim(), qrUrl: a.qrUrl || "" }))
      .filter((a) => a.accountNumber || a.qrUrl),
  };
  for (const k of ["facebook", "instagram", "deliveryNote", "pickupAddress"]) data[k] = F(f, k).value.trim();
  data.deliveryFee = Math.max(0, Math.round(Number(F(f, "deliveryFee").value) || 0));
  data.freeOver = Math.max(0, Math.round(Number(F(f, "freeOver").value) || 0));
  data.pickupEnabled = F(f, "pickupEnabled").checked;
  for (const k of ["facebook", "instagram"]) {
    if (data[k] && !data[k].startsWith("https://")) { toast(`${k} холбоос https:// -ээр эхлэх ёстой`); return; }
  }
  // хуучин талбаруудыг цэвэрлэх
  Object.assign(data, { phone: "", bankName: "", accountNumber: "", accountName: "", qpayQrUrl: "" });
  try { await setDoc(doc(db, "settings", "shop"), data, { merge: true }); toast("Хадгалагдлаа ✓"); }
  catch (err) { console.error(err); toast("Хадгалж чадсангүй"); }
});

// ---------- Шинэ захиалгын мэдэгдэл ----------
let knownOrders = null;
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.start(t); o.stop(t + 0.17);
    });
  } catch {}
}
export function checkNewOrders(list) {
  const ids = new Set(list.map((o) => o.id));
  if (knownOrders) {
    const fresh = list.filter((o) => !knownOrders.has(o.id) && o.status === "new");
    if (fresh.length) {
      const o = fresh[0];
      const msg = `Шинэ захиалга: ${o.code || ""} · ${money(o.total)}`;
      beep(); toast("🛍️ " + msg);
      document.title = `(${fresh.length}) Шинэ захиалга — Luana`;
      try { if ("Notification" in window && Notification.permission === "granted") new Notification("Luana shop", { body: msg }); } catch {}
    }
  }
  knownOrders = ids;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) document.title = "Luana shop — Админ"; });
if ("Notification" in window && Notification.permission !== "granted") {
  $("notifyBtn").hidden = false;
  $("notifyBtn").addEventListener("click", async () => {
    try { const p = await Notification.requestPermission(); if (p === "granted") { $("notifyBtn").hidden = true; toast("Мэдэгдэл асаалаа"); } } catch {}
    beep();
  });
}
