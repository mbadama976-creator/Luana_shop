import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { app, db, money, img, el, toast } from "./common.js";
import { ADMIN_EMAIL, CLOUDINARY } from "./config.js";

const $ = (id) => document.getElementById(id);
const F = (form, n) => form.elements.namedItem(n);
const auth = getAuth(app);
let unsub = [];
let products = [];
let orders = [];
let editingId = null;
let pfImages = [];
let qrUrl = "";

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
    for (const name of ["orders", "products", "settings"]) $("tab-" + name).hidden = t.dataset.tab !== name;
  })
);

function start() {
  unsub.push(onSnapshot(query(collection(db, "products"), orderBy("createdAt", "desc")), (s) => {
    products = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProducts();
  }, (e) => { console.error(e); toast("Бараа ачаалж чадсангүй"); }));
  unsub.push(onSnapshot(query(collection(db, "orders"), orderBy("createdAt", "desc")), (s) => {
    orders = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderOrders();
  }, (e) => { console.error(e); toast("Захиалга ачаалж чадсангүй"); }));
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
  const recomputed = (o.items || []).reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);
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
      el("b", {}, "Нийт: " + money(o.total)),
      sel,
    ),
    recomputed !== o.total ? el("div", { class: "err" }, "⚠ Дүн таарахгүй байна, шалгаарай") : null,
    el("div", { class: "muted small-t" }, "Гүйлгээний утга: " + (o.code || "") + " " + (c.phone || "")),
  );
}

// ---------- Бараа ----------
function renderProducts() {
  $("catList").replaceChildren(...[...new Set(products.map((p) => p.category).filter(Boolean))]
    .map((c) => el("option", { value: c })));
  if (!products.length) { $("productList").replaceChildren(el("p", { class: "muted" }, "Бараа алга. «+ Шинэ бараа» дарж нэмнэ үү.")); return; }
  $("productList").replaceChildren(...products.map((p) =>
    el("div", { class: "aitem" + (p.active ? "" : " off") },
      p.images?.[0] ? el("img", { src: img(p.images[0], 160), alt: "" }) : el("div", { class: "noimg thumb" }, "🛍️"),
      el("div", { class: "grow" },
        el("b", {}, p.name || ""),
        el("div", { class: "muted small-t" },
          money(p.price),
          typeof p.stock === "number" ? ` · Үлдэгдэл: ${p.stock}` : "",
          p.category ? ` · ${p.category}` : "",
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
  F(f,"category").value = p?.category || "";
  F(f,"description").value = p?.description || "";
  F(f,"active").checked = p ? !!p.active : true;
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
    category: F(f,"category").value.trim(),
    description: F(f,"description").value.trim(),
    active: F(f,"active").checked,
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
async function loadSettings() {
  try {
    const s = await getDoc(doc(db, "settings", "shop"));
    const d = s.exists() ? s.data() : {};
    const f = $("settingsForm");
    for (const k of ["phone", "facebook", "instagram", "bankName", "accountNumber", "accountName", "deliveryNote"]) {
      F(f,k).value = d[k] || "";
    }
    qrUrl = d.qpayQrUrl || "";
    renderQr();
  } catch (err) { console.error(err); }
}
function renderQr() {
  $("qrPreview").hidden = !qrUrl;
  $("qrRemove").hidden = !qrUrl;
  if (qrUrl) $("qrPreview").src = img(qrUrl, 400);
}
$("qrFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try { qrUrl = await upload(file); renderQr(); toast("QR оруулсан. «Хадгалах» дарна уу."); }
  catch (err) { console.error(err); toast("Зураг оруулж чадсангүй"); }
});
$("qrRemove").addEventListener("click", () => { qrUrl = ""; renderQr(); });

$("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const data = { qpayQrUrl: qrUrl };
  for (const k of ["phone", "facebook", "instagram", "bankName", "accountNumber", "accountName", "deliveryNote"]) {
    data[k] = F(f,k).value.trim();
  }
  for (const k of ["facebook", "instagram"]) {
    if (data[k] && !data[k].startsWith("https://")) { toast(`${k} холбоос https:// -ээр эхлэх ёстой`); return; }
  }
  try { await setDoc(doc(db, "settings", "shop"), data, { merge: true }); toast("Хадгалагдлаа ✓"); }
  catch (err) { console.error(err); toast("Хадгалж чадсангүй"); }
});
