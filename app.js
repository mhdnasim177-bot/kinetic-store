// Supabase public project URL + anon key belong here. These are safe for browser use.
// Get them from Supabase -> Project Settings -> API.
const SUPABASE_URL = "PASTE_SUPABASE_PROJECT_URL";
const SUPABASE_ANON_KEY = "PASTE_SUPABASE_ANON_KEY";

let supabaseClient = null;
let mode = "login";
let session = null;

const $ = (id) => document.getElementById(id);
const setupPanel = $("setupPanel"), appPanel = $("appPanel");
const authMessage = $("authMessage");

function configured() {
  return SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("PASTE_") &&
    SUPABASE_ANON_KEY.length > 20 && !SUPABASE_ANON_KEY.includes("PASTE_");
}
function showMessage(message, error=false) {
  authMessage.textContent = message;
  authMessage.style.color = error ? "#ff9d9d" : "#70e5e1";
}
function setMode(next) {
  mode = next;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  $("authSubmit").innerHTML = mode === "login" ? 'Sign in <span>↗</span>' : 'Create account <span>↗</span>';
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  showMessage(mode === "signup" ? "Use a valid email. Confirm your email if Supabase email confirmation is enabled." : "");
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));

function showAuth() {
  setupPanel.classList.remove("hidden"); appPanel.classList.add("hidden"); $("logoutBtn").classList.add("hidden");
}
function showApp() {
  setupPanel.classList.add("hidden"); appPanel.classList.remove("hidden"); $("logoutBtn").classList.remove("hidden");
}
async function api(path, options={}) {
  const token = session?.access_token;
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type":"application/json", ...(token ? {Authorization:`Bearer ${token}`} : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
async function recordLogin() {
  try { await api("/api/login-log", { method:"POST", body:"{}" }); }
  catch (e) { console.warn("Login activity could not be recorded:", e.message); }
}
async function enterApp(user, shouldLog=false) {
  session = (await supabaseClient.auth.getSession()).data.session;
  showApp();
  if (shouldLog) await recordLogin();
  await searchProducts("bluetooth earbuds");
  if (user) loadAdminLogs();
}

$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return showMessage("Add your Supabase URL and anon key in public/app.js first.", true);
  const email = $("email").value.trim(), password = $("password").value;
  $("authSubmit").disabled = true;
  showMessage(mode === "login" ? "Signing in…" : "Creating account…");
  try {
    if (mode === "signup") {
      const { data, error } = await supabaseClient.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.session) {
        showMessage("Account created. Check your email to confirm, then sign in.");
      } else {
        session = data.session;
        await enterApp(data.user, true);
      }
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      session = data.session;
      await enterApp(data.user, true);
    }
  } catch (e) { showMessage(e.message || "Could not sign in.", true); }
  finally { $("authSubmit").disabled = false; }
});

$("logoutBtn").addEventListener("click", async () => {
  if (supabaseClient) await supabaseClient.auth.signOut();
  session = null; showAuth();
});
$("searchForm").addEventListener("submit", e => { e.preventDefault(); searchProducts($("searchInput").value.trim()); });
document.querySelectorAll(".quick-tags button").forEach(b => b.addEventListener("click", () => {
  $("searchInput").value = b.dataset.query; searchProducts(b.dataset.query);
}));
$("refreshLogs").addEventListener("click", loadAdminLogs);

function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function money(value) {
  return value == null ? "Price on Meesho" : new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(value));
}
async function searchProducts(query) {
  if (!query) return;
  $("resultsTitle").textContent = `Results for “${query}”`;
  $("status").textContent = "Searching Meesho products…";
  $("productGrid").innerHTML = "";
  try {
    const data = await api(`/api/products?q=${encodeURIComponent(query)}`);
    const products = data.products || [];
    $("resultCount").textContent = `${products.length} products`;
    if (!products.length) { $("status").textContent = "No products found for this search. Try another gadget keyword."; return; }
    $("status").textContent = "Product listings are fetched from Meesho search data. Tap a card to view the listing.";
    $("productGrid").innerHTML = products.map(p => `
      <article class="product-card">
        <div class="product-image">${p.image ? `<img src="${safeText(p.image)}" alt="${safeText(p.name)}" loading="lazy" onerror="this.remove()">` : '<span class="no-image">✳</span>'}</div>
        <div class="product-info">
          <div class="product-category">${safeText(p.category)}</div>
          <div class="product-name">${safeText(p.name)}</div>
          <div class="product-meta"><span class="price">${money(p.price)}</span><span class="rating">${p.rating ? `★ ${safeText(p.rating)}${p.ratings ? ` (${safeText(p.ratings)})` : ""}` : ""}</span></div>
          <a class="product-link" href="${safeText(p.url)}" target="_blank" rel="noopener noreferrer">VIEW ON MEESHO ↗</a>
        </div>
      </article>`).join("");
  } catch (e) {
    $("status").textContent = e.message;
    $("resultCount").textContent = "";
  }
}
async function loadAdminLogs() {
  if (!session) return;
  try {
    const data = await api("/api/admin/logs");
    $("adminPanel").classList.remove("hidden");
    $("logsBody").innerHTML = data.logs.length ? data.logs.map(log => `
      <tr><td>${safeText(log.email)}</td><td>${safeText(log.event)}</td><td>${new Date(log.created_at).toLocaleString()}</td></tr>`).join("") : '<tr><td colspan="3" class="empty">No login activity yet.</td></tr>';
  } catch (e) {
    if (e.message === "Admin access only.") $("adminPanel").classList.add("hidden");
    else console.warn("Admin logs:", e.message);
  }
}

async function boot() {
  if (!configured()) {
    showAuth();
    showMessage("Setup needed: add Supabase URL and anon key in public/app.js, then configure the server environment.", true);
    return;
  }
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data } = await supabaseClient.auth.getSession();
  session = data.session;
  if (session) await enterApp(session.user, false); else showAuth();
  supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
    session = nextSession;
    if (!session) showAuth();
  });
}
boot();
