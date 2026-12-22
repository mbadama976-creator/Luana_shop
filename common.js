import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js?v=9";

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

export const money = (n) =>
  (Math.round(Number(n) || 0)).toLocaleString("en-US") + "₮";

// Cloudinary зургийг жижигрүүлж хурдан ачаалах
export function img(url, w = 600) {
  if (!url || typeof url !== "string" || !url.startsWith("https://")) return "";
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    return url.replace("/upload/", `/upload/f_auto,q_auto,w_${w}/`);
  }
  return url;
}

// Аюулгүйгээр элемент үүсгэх (текстийг textContent-оор тавина)
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}

export function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) {
    t = el("div", { id: "toast", class: "toast" });
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), 2600);
}

// "85252509 95600006" гэх мэт нэг мөрөнд бичсэн дугааруудыг салгана
export function splitPhones(input) {
  const list = Array.isArray(input) ? input : [input];
  const tokens = list.join("\n").split(/[\s,;\/|]+/).filter(Boolean);
  const out = [];
  let cur = "";
  for (const t of tokens) {
    cur = cur ? cur + " " + t : t;
    if (cur.replace(/\D/g, "").length >= 8) { out.push(cur); cur = ""; }
  }
  if (cur && /\d/.test(cur)) out.push(cur);
  return [...new Set(out)].slice(0, 5);
}

// Барааны ангиллууд (олон ангилалтай байж болно)
export function catsOf(p) {
  const raw = Array.isArray(p?.categories) && p.categories.length ? p.categories : String(p?.category || "").split(/[,;\/\n]/);
  return [...new Set(raw.map((c) => String(c).trim()).filter(Boolean))];
}
