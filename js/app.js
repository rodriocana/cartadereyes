import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("PEGA_AQUI") && !SUPABASE_ANON_KEY.includes("PEGA_AQUI");
const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

let currentUser = null;
let coupleId = null;
let inviteCode = null;
let wishes = [];
let privatePurchases = new Set();
let currentFilter = "all";

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.add("hidden"), 3500);
}
function showView(view) {
  ["auth-view","setup-view","app-view"].forEach(id => $(id).classList.toggle("hidden", id !== view));
  $("header-user").classList.toggle("hidden", !currentUser);
  if (currentUser) $("user-email").textContent = currentUser.email;
}
function escapeHtml(value="") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function safeUrl(value) {
  try { const u = new URL(value); return ["http:","https:"].includes(u.protocol) ? u.href : null; } catch { return null; }
}
async function loadMembership() {
  const { data, error } = await supabase.from("couple_members").select("couple_id").eq("user_id", currentUser.id).maybeSingle();
  if (error) throw error;
  if (!data) { coupleId = null; inviteCode = null; showView("setup-view"); return; }
  coupleId = data.couple_id;
  const { data: couple, error: coupleError } = await supabase.from("couples").select("invite_code").eq("id", coupleId).single();
  if (coupleError) throw coupleError;
  inviteCode = couple.invite_code;
  showView("app-view");
  $("invite-banner").classList.add("hidden");
  await loadWishes();
}
async function loadWishes() {
  const [{ data: wishData, error: wishError }, { data: purchaseData, error: purchaseError }] = await Promise.all([
    supabase.from("wishes").select("*").eq("couple_id", coupleId).order("created_at", { ascending: false }),
    supabase.from("wish_purchases").select("wish_id").eq("user_id", currentUser.id)
  ]);
  if (wishError) throw wishError;
  if (purchaseError) throw purchaseError;
  wishes = wishData || [];
  privatePurchases = new Set((purchaseData || []).map(p => p.wish_id));
  renderWishes();
}
function renderWishes() {
  const query = $("search-input").value.trim().toLowerCase();
  const filtered = wishes.filter(w => {
    const mine = w.owner_id === currentUser.id;
    const matchesTab = currentFilter === "all" || (currentFilter === "mine" && mine) || (currentFilter === "partner" && !mine);
    return matchesTab && `${w.title} ${w.category}`.toLowerCase().includes(query);
  });
  $("wish-list").innerHTML = filtered.map(w => {
    const mine = w.owner_id === currentUser.id;
    const reservedByMe = privatePurchases.has(w.id);
    const price = w.price === null || w.price === undefined ? "" : `<div class="wish-price">${Number(w.price).toLocaleString("es-ES",{style:"currency",currency:"EUR"})}</div>`;
    const link = safeUrl(w.url);
    return `<article class="wish-card">
      <div class="wish-card-top"><span class="tag">${escapeHtml(w.category)}</span><span class="owner-label">${mine ? "Mi deseo" : "Deseo de mi pareja"}</span></div>
      <h3>${escapeHtml(w.title)}</h3>${price}
      <div class="wish-actions">
        ${link ? `<a class="wish-link" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Ver producto ↗</a>` : `<span></span>`}
        <div class="card-actions">
          ${!mine ? `<button class="mini-button ${reservedByMe ? "reserved" : ""}" data-purchase="${w.id}" type="button">${reservedByMe ? "✓ Lo he comprado" : "Marcar comprado"}</button>` : ""}
          ${mine ? `<button class="mini-button delete" data-delete="${w.id}" type="button" aria-label="Eliminar deseo">Eliminar</button>` : ""}
        </div>
      </div>
    </article>`;
  }).join("");
  $("empty-state").classList.toggle("hidden", filtered.length > 0);
}
async function handleAuth(mode) {
  if (!supabase) { showToast("Antes configura la URL y la clave de Supabase en js/config.js."); return; }
  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  try {
    const result = mode === "signup"
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (mode === "signup" && !result.data.session) {
      showToast("Cuenta creada. Revisa tu correo para confirmar el registro y después inicia sesión.");
      return;
    }
    currentUser = result.data.user;
    await loadMembership();
  } catch (e) { showToast(e.message || "No se pudo completar el acceso."); }
}
$("auth-form").addEventListener("submit", e => { e.preventDefault(); handleAuth("login"); });
$("signup-btn").addEventListener("click", () => handleAuth("signup"));
$("logout-btn").addEventListener("click", async () => { await supabase.auth.signOut(); currentUser=null; coupleId=null; showView("auth-view"); });
$("create-couple-btn").addEventListener("click", async () => {
  try {
    const { data, error } = await supabase.rpc("create_couple");
    if (error) throw error;
    $("created-code").innerHTML = `Tu código es <strong>${escapeHtml(data)}</strong>. Compártelo con tu pareja para que se una.`;
    $("created-code").classList.remove("hidden");
    await loadMembership();
  } catch(e) { showToast(e.message || "No se pudo crear la carta."); }
});
$("join-form").addEventListener("submit", async e => {
  e.preventDefault();
  try {
    const code = $("invite-code").value.trim().toLowerCase();
    const { error } = await supabase.rpc("join_couple", { p_invite_code: code });
    if (error) throw error;
    showToast("¡Os habéis unido a la misma carta!");
    await loadMembership();
  } catch(e) { showToast(e.message || "No se pudo utilizar ese código."); }
});
$("wish-form").addEventListener("submit", async e => {
  e.preventDefault();
  const url = safeUrl($("wish-url").value.trim());
  if (!url) { showToast("Introduce un enlace válido que empiece por http:// o https://."); return; }
  const rawPrice = $("wish-price").value;
  const price = rawPrice === "" ? null : Number(rawPrice);
  if (price !== null && (!Number.isFinite(price) || price < 0)) { showToast("Revisa el precio."); return; }
  try {
    const { error } = await supabase.from("wishes").insert({
      couple_id: coupleId, owner_id: currentUser.id, title: $("wish-title").value.trim(),
      url, price, category: $("wish-category").value
    });
    if (error) throw error;
    $("wish-form").reset();
    await loadWishes();
    showToast("Deseo añadido a tu carta.");
  } catch(e) { showToast(e.message || "No se pudo guardar el deseo."); }
});
$("wish-list").addEventListener("click", async e => {
  const purchaseId = e.target.dataset.purchase;
  const deleteId = e.target.dataset.delete;
  try {
    if (purchaseId) {
      if (privatePurchases.has(purchaseId)) {
        const { error } = await supabase.from("wish_purchases").delete().eq("wish_id", purchaseId).eq("user_id", currentUser.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("wish_purchases").insert({ wish_id: purchaseId, user_id: currentUser.id });
        if (error) throw error;
      }
      await loadWishes();
    }
    if (deleteId) {
      if (!confirm("¿Quieres eliminar este deseo de tu carta?")) return;
      const { error } = await supabase.from("wishes").delete().eq("id", deleteId).eq("owner_id", currentUser.id);
      if (error) throw error;
      await loadWishes();
      showToast("Deseo eliminado.");
    }
  } catch(e) { showToast(e.message || "No se pudo completar la acción."); }
});
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => {
  currentFilter = tab.dataset.filter;
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
  renderWishes();
}));
$("search-input").addEventListener("input", renderWishes);
function showInviteCode() {
  const banner = $("invite-banner");
  banner.textContent = `Código para invitar a tu pareja: ${inviteCode}. Compartidlo solo entre vosotros.`;
  banner.classList.toggle("hidden");
}
$("show-code-btn").addEventListener("click", showInviteCode);

if (!configured) {
  showView("auth-view");
  $("auth-email").disabled = true;
  $("auth-password").disabled = true;
  $("login-btn").disabled = true;
  $("signup-btn").disabled = true;
  showToast("Configura primero Supabase en js/config.js. Consulta README.md.");
} else {
  supabase.auth.getSession().then(async ({data}) => {
    currentUser = data.session?.user || null;
    if (!currentUser) { showView("auth-view"); return; }
    try { await loadMembership(); } catch(e) { showToast(e.message || "Error al cargar la carta."); }
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    if (!session) { currentUser=null; coupleId=null; showView("auth-view"); }
  });
}
