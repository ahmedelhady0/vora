// VORA Admin Panel
import {
    getProducts, addProduct, updateProduct, deleteProduct, uploadImageToStorage,
    getOrders, updateOrder, deleteOrder,
    getSettingsFromFirestore, saveSettingsToFirestore,
    getAdminStatus, waitForAuth, explainError, paymentStatusOf
} from "./sheets-service.js";
import { auth, signInWithEmailAndPassword, signOut, usernameToEmail } from "./firebase-config.js";
import { escapeHTML as esc } from "./security-utils.js";

// =====================================================================
// constants
// =====================================================================
const GOVERNORATES = [
    "القاهرة", "الجيزة", "الإسكندرية", "الدقهلية", "الشرقية", "القليوبية",
    "كفر الشيخ", "الغربية", "المنوفية", "البحيرة", "الإسماعيلية", "السويس",
    "بني سويف", "الفيوم", "المنيا", "أسيوط", "سوهاج", "قنا", "الأقصر",
    "أسوان", "البحر الأحمر", "الوادي الجديد", "مطروح", "شمال سيناء",
    "جنوب سيناء", "دمياط", "بورسعيد"
];
const DEFAULT_SHIPPING = {
    "القاهرة": 50, "الجيزة": 50, "الإسكندرية": 70, "الدقهلية": 80, "الشرقية": 80, "القليوبية": 60,
    "كفر الشيخ": 80, "الغربية": 80, "المنوفية": 80, "البحيرة": 80, "الإسماعيلية": 90, "السويس": 90,
    "بني سويف": 100, "الفيوم": 100, "المنيا": 120, "أسيوط": 130, "سوهاج": 130, "قنا": 140, "الأقصر": 150,
    "أسوان": 160, "البحر الأحمر": 150, "الوادي الجديد": 200, "مطروح": 150, "شمال سيناء": 180,
    "جنوب سيناء": 180, "دمياط": 80, "بورسعيد": 90
};
const DEFAULT_BANNERS = [
    { tag: '🧬 جديد', title: 'أحدث العطور', subtitle: 'اكتشف تشكيلتنا الجديدة كلياً', link: 'shop.html', tagStyle: '' },
    { tag: '🔥 تخفيضات', title: 'عروض خاصة', subtitle: 'خصم يصل إلى 50% على تشكيلة محددة', link: 'shop.html', tagStyle: 'background:linear-gradient(135deg,#dc2626,#b91c1c);' },
    { tag: '🎁 هدايا', title: 'مجموعات الهدايا', subtitle: 'هدية فاخرة تناسب كل مناسبة', link: 'shop.html', tagStyle: '' }
];
const STATUSES = [
    { v: 'قيد المراجعة', cls: 'b-warn' },
    { v: 'قيد التجهيز', cls: 'b-info' },
    { v: 'تم الشحن', cls: 'b-brand' },
    { v: 'تم التسليم', cls: 'b-ok' },
    { v: 'ملغي', cls: 'b-bad' }
];
const STATUS_EN = { 'Pending Review': 'قيد المراجعة', 'Pending': 'قيد المراجعة', 'Processing': 'قيد التجهيز', 'Shipped': 'تم الشحن', 'Delivered': 'تم التسليم', 'Cancelled': 'ملغي', 'Canceled': 'ملغي' };
const SECTION_LABELS = { 'best-sellers': 'الأكثر مبيعاً', 'new-arrivals': 'وصل حديثاً', 'for-him': 'For Him', 'for-her': 'For Her', 'unisex': 'Unisex' };
const PAYMENT_LABELS = { cod: 'عند الاستلام', instapay: 'InstaPay', vodafone: 'فودافون كاش', card: 'بطاقة' };
const LOW_STOCK = 5;
const PAY_STATUS = {
    awaiting: ['بانتظار الدفع', 'b-warn'],
    review: ['إيصال للمراجعة', 'b-info'],
    paid: ['مدفوع', 'b-ok'],
    rejected: ['إيصال مرفوض', 'b-bad'],
    cod: ['عند الاستلام', 'b-muted']
};
const payBadge = o => { const [l, c] = PAY_STATUS[paymentStatusOf(o)] || PAY_STATUS.cod; return `<span class="badge ${c}">${l}</span>`; };

const ICON = {
    bottle: '<svg viewBox="0 0 24 24"><path d="M9 3h6v3l2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V8l2-2z"/><line x1="9" y1="12" x2="15" y2="12"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M17.9 17.9A10 10 0 0 1 12 20c-7 0-11-8-11-8a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
    ext: '<svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    x: '<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    upload: '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
    check: '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    bag: '<svg viewBox="0 0 24 24"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    money: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    wa: '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.5A8.4 8.4 0 1 1 21 11.5z"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
};

// =====================================================================
// state + utils
// =====================================================================
const state = {
    products: [], orders: [], settings: {},
    ordersLoaded: false, productsLoaded: false, settingsLoaded: false,
    orderFilter: 'all', settingsDirty: false, admin: null
};
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const money = n => `${Math.round(Number(n) || 0).toLocaleString('en-US')} ج.م`;
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const normStatus = s => STATUS_EN[s] || s || 'قيد المراجعة';
const statusCls = s => (STATUSES.find(x => x.v === normStatus(s)) || { cls: 'b-muted' }).cls;
const isHttp = u => typeof u === 'string' && /^https?:\/\//.test(u);

function fmtDate(o) {
    const d = o.orderDate ? new Date(o.orderDate) : (o.createdAt ? new Date(o.createdAt) : null);
    if (d && !isNaN(d)) return d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return o.date || '—';
}
function orderTime(o) {
    const d = new Date(o.orderDate || o.createdAt || 0);
    return isNaN(d) ? 0 : d.getTime();
}

function toast(msg, type = 'info', ms = 4200) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${type === 'ok' ? ICON.check : type === 'bad' ? ICON.alert : ''}<span>${esc(msg)}</span><button class="x">${ICON.x}</button>`;
    $('#toasts').appendChild(el);
    const kill = () => el.remove();
    el.querySelector('.x').onclick = kill;
    setTimeout(kill, type === 'bad' ? Math.max(ms, 7000) : ms);
}

function confirmDialog(title, text, okLabel = 'حذف') {
    return new Promise(resolve => {
        const m = $('#confirmModal');
        $('#confirmTitle').textContent = title;
        $('#confirmText').textContent = text;
        $('#confirmYes').textContent = okLabel;
        m.classList.remove('hidden');
        const done = v => { m.classList.add('hidden'); $('#confirmYes').onclick = $('#confirmNo').onclick = m.onclick = null; resolve(v); };
        $('#confirmYes').onclick = () => done(true);
        $('#confirmNo').onclick = () => done(false);
        m.onclick = e => { if (e.target === m) done(false); };
    });
}

function busy(btn, on) {
    if (!btn) return;
    btn.disabled = on;
    btn.classList.toggle('loading', on);
}

function download(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// =====================================================================
// image uploader component
// =====================================================================
const pendingUploads = new Set();

function createUploader(el, { value = '', label = 'اضغط أو اسحب صورة هنا', hint = 'JPG / PNG / WEBP — حتى 10MB', onChange } = {}) {
    let current = value || '';
    el.innerHTML = `
        <div class="preview hidden"><img alt=""><button type="button" class="rm" title="إزالة">${ICON.x}</button><div class="state hidden"></div><div class="bar hidden"><i></i></div></div>
        <div class="drop">${ICON.upload}<b>${esc(label)}</b><small>${esc(hint)}</small></div>
        <input type="file" accept="image/*">`;
    const preview = $('.preview', el), img = $('img', preview), drop = $('.drop', el), input = $('input', el);
    const stateEl = $('.state', preview), bar = $('.bar', preview), barI = $('i', bar);

    const render = () => {
        preview.classList.toggle('hidden', !current);
        if (current) img.src = current;
        $('b', drop).textContent = current ? 'تغيير الصورة' : label;
    };
    const handle = async file => {
        if (!file || !file.type.startsWith('image/')) return toast('الملف ده مش صورة', 'bad');
        if (file.size > 10 * 1024 * 1024) return toast('الصورة أكبر من 10MB', 'bad');
        const before = current;
        const localUrl = URL.createObjectURL(file);
        img.src = localUrl; preview.classList.remove('hidden');
        stateEl.textContent = 'جاري الرفع...'; stateEl.classList.remove('hidden');
        bar.classList.remove('hidden'); barI.style.width = '0';
        const job = uploadImageToStorage(file, p => { barI.style.width = p + '%'; stateEl.textContent = p + '%'; });
        pendingUploads.add(job);
        try {
            current = await job;
            onChange && onChange(current);
        } catch (e) {
            current = before;
            toast(explainError(e), 'bad');
        } finally {
            pendingUploads.delete(job);
            stateEl.classList.add('hidden'); bar.classList.add('hidden');
            URL.revokeObjectURL(localUrl);
            render();
        }
    };
    drop.onclick = () => input.click();
    input.onchange = () => { handle(input.files[0]); input.value = ''; };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files[0]); };
    $('.rm', preview).onclick = () => { current = ''; render(); onChange && onChange(''); };
    render();
    return { get: () => current, set: v => { current = v || ''; render(); } };
}

async function waitUploads() {
    if (!pendingUploads.size) return;
    toast('مستني الصور تخلص رفع...');
    await Promise.allSettled([...pendingUploads]);
}

// =====================================================================
// auth gate
// =====================================================================
function showGate(which) {
    $('#authGate').classList.remove('hidden');
    $('#app').classList.add('hidden');
    ['gateLoading', 'gateLogin', 'gateDenied'].forEach(id => $('#' + id).classList.toggle('hidden', id !== which));
}

async function checkAccess() {
    showGate('gateLoading');
    const user = await waitForAuth(8000);
    if (!user) return showGate('gateLogin');
    const status = await getAdminStatus();
    state.admin = status;
    if (!status.isAdmin) {
        $('#deniedUid').textContent = status.uid;
        return showGate('gateDenied');
    }
    $('#authGate').classList.add('hidden');
    $('#app').classList.remove('hidden');
    const name = (status.email || '').replace(/@vora\.app$/, '') || 'admin';
    $('#userName').textContent = name;
    $('#userAvatar').textContent = name.charAt(0);
    $('#userRole').textContent = status.role === 'manager' ? 'مدير' : 'أدمن';
    try { localStorage.setItem('vora_user', JSON.stringify({ uid: status.uid, email: status.email, username: name, role: status.role || 'admin' })); } catch { /* ignore */ }
    startApp();
}

$('#gateLogin').addEventListener('submit', async e => {
    e.preventDefault();
    const user = $('#loginUser').value.trim();
    const pass = $('#loginPass').value;
    const err = $('#loginError');
    err.classList.add('hidden');
    if (!user || !pass) return;
    const btn = $('#loginBtn');
    busy(btn, true);
    try {
        const email = user.includes('@') ? user : usernameToEmail(user);
        await signInWithEmailAndPassword(auth, email, pass);
        await checkAccess();
    } catch (ex) {
        const code = ex?.code || '';
        err.textContent = /invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)
            ? 'اسم المستخدم أو كلمة المرور غلط.'
            : /too-many-requests/.test(code) ? 'محاولات كتير. استنى شوية وحاول تاني.'
            : /network/.test(code) ? 'مفيش اتصال بالإنترنت.' : (ex?.message || 'فشل تسجيل الدخول');
        err.classList.remove('hidden');
    } finally { busy(btn, false); }
});

async function logout() {
    try { await signOut(auth); } catch { /* ignore */ }
    try { localStorage.removeItem('vora_user'); } catch { /* ignore */ }
    location.reload();
}
$('#logoutBtn').onclick = logout;
$('#deniedLogout').onclick = logout;
$('#copyUidBtn').onclick = () => navigator.clipboard?.writeText($('#deniedUid').textContent).then(() => toast('اتنسخ', 'ok'));

// =====================================================================
// navigation
// =====================================================================
const VIEWS = {
    dashboard: ['الرئيسية', 'نظرة سريعة على المتجر'],
    orders: ['الطلبات', 'تابع وحدّث حالة الطلبات'],
    products: ['المنتجات', 'إضافة وتعديل وحذف المنتجات'],
    settings: ['الإعدادات', 'شكل المتجر والدفع والشحن']
};

function go(view) {
    if (!VIEWS[view]) view = 'dashboard';
    $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'view-' + view));
    $$('.nav-item[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    $('#viewTitle').textContent = VIEWS[view][0];
    $('#viewSub').textContent = VIEWS[view][1];
    if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
    closeSidebar();
    if (view === 'settings' && !state.settingsLoaded) loadSettings();
    window.scrollTo({ top: 0 });
}
$$('.nav-item[data-view]').forEach(b => b.onclick = () => go(b.dataset.view));
document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) go(g.dataset.goto); });
const closeSidebar = () => { $('#sidebar').classList.remove('open'); $('#sidebarScrim').classList.remove('show'); };
$('#menuBtn').onclick = () => { $('#sidebar').classList.add('open'); $('#sidebarScrim').classList.add('show'); };
$('#sidebarScrim').onclick = closeSidebar;

function setConn(ok) {
    const c = $('#connStatus');
    c.classList.toggle('off', !ok);
    $('span', c).textContent = ok ? 'متصل بقاعدة البيانات' : 'غير متصل';
}
window.addEventListener('online', () => setConn(true));
window.addEventListener('offline', () => setConn(false));

let started = false;
async function startApp() {
    if (started) return;
    started = true;
    setConn(navigator.onLine);
    go(location.hash.slice(1) || 'dashboard');
    renderDashboard();
    await Promise.all([loadProducts(), loadOrders()]);
}

window.addEventListener('beforeunload', e => {
    if (state.settingsDirty || pendingUploads.size) { e.preventDefault(); e.returnValue = ''; }
});

// =====================================================================
// dashboard
// =====================================================================
function renderDashboard() {
    const P = state.products, O = state.orders;
    const sk = '<span class="sk" style="width:60px;height:26px"></span>';
    const activeOrders = O.filter(o => normStatus(o.status) !== 'ملغي');
    const pending = O.filter(o => normStatus(o.status) === 'قيد المراجعة').length;
    const receipts = O.filter(o => paymentStatusOf(o) === 'review').length;
    const now = new Date();
    const monthOrders = activeOrders.filter(o => { const d = new Date(o.orderDate || o.createdAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
    const monthRevenue = monthOrders.reduce((s, o) => s + num(o.total), 0);
    const visible = P.filter(p => p.active !== false).length;
    const out = P.filter(p => Number(p.stock) === 0).length;

    const stat = (icon, label, value, foot) => `<div class="stat"><span class="stat-label">${icon}${label}</span><span class="stat-value">${value}</span><span class="stat-foot">${foot}</span></div>`;
    $('#statsGrid').innerHTML = [
        stat(ICON.money, 'مبيعات الشهر', state.ordersLoaded ? `${Math.round(monthRevenue).toLocaleString('en-US')} <small>ج.م</small>` : sk, state.ordersLoaded ? `${monthOrders.length} طلب هذا الشهر` : ''),
        stat(ICON.clock, 'طلبات محتاجة مراجعة', state.ordersLoaded ? pending : sk, state.ordersLoaded ? (receipts ? `<b style="color:var(--info)">${receipts} إيصال دفع مستني تأكيدك</b>` : `من إجمالي ${O.length} طلب`) : ''),
        stat(ICON.bottle, 'المنتجات الظاهرة', state.productsLoaded ? visible : sk, state.productsLoaded ? `${P.length - visible} مخفي` : ''),
        stat(ICON.alert, 'نفذ من المخزون', state.productsLoaded ? out : sk, state.productsLoaded ? `${P.filter(p => Number(p.stock) > 0 && Number(p.stock) <= LOW_STOCK).length} قربوا يخلصوا` : '')
    ].join('');

    const badge = $('#pendingBadge');
    badge.textContent = pending + receipts;
    badge.classList.toggle('hidden', !(pending + receipts));

    if (state.ordersLoaded) {
        $('#recentOrders').innerHTML = O.slice(0, 6).map(o => `
            <div class="list-row" data-open-order="${esc(o.id)}">
                <div class="lr-main"><div class="lr-title">${esc(o.customerName || '—')}</div><div class="lr-sub"><span class="mono">${esc(o.orderId)}</span> · ${esc(fmtDate(o))}</div></div>
                <span class="price">${money(o.total)}</span>
                ${paymentStatusOf(o) === 'review' ? payBadge(o) : `<span class="badge ${statusCls(o.status)}">${esc(normStatus(o.status))}</span>`}
            </div>`).join('') || '<div class="empty"><b>لسه مفيش طلبات</b>أول ما عميل يطلب هيظهر هنا</div>';
    } else if (state.ordersError) {
        $('#recentOrders').innerHTML = `<div class="empty"><b>تعذر تحميل الطلبات</b>${esc(state.ordersError)}</div>`;
    } else {
        $('#recentOrders').innerHTML = skRows(4);
    }

    if (state.productsLoaded) {
        const low = P.filter(p => Number.isFinite(Number(p.stock)) && Number(p.stock) <= LOW_STOCK).sort((a, b) => a.stock - b.stock).slice(0, 6);
        $('#lowStock').innerHTML = low.map(p => `
            <div class="list-row" data-edit-product="${esc(p.id)}">
                ${thumb(p.image)}
                <div class="lr-main"><div class="lr-title">${esc(p.name)}</div><div class="lr-sub">${esc(p.vendor || '—')}</div></div>
                <span class="badge ${Number(p.stock) === 0 ? 'b-bad' : 'b-warn'}">${Number(p.stock) === 0 ? 'نفذ' : p.stock + ' قطعة'}</span>
            </div>`).join('') || '<div class="empty"><b>المخزون تمام</b>مفيش منتج أقل من ' + LOW_STOCK + ' قطع</div>';
    } else {
        $('#lowStock').innerHTML = skRows(4);
    }
}
const skRows = n => Array.from({ length: n }, () => '<div class="list-row"><div class="lr-main"><span class="sk" style="width:60%"></span><span class="sk mt" style="width:35%;height:10px"></span></div></div>').join('');
const thumb = src => isHttp(src) || (src && src.startsWith('data:'))
    ? `<img class="thumb" src="${esc(src)}" alt="" loading="lazy" onerror="this.removeAttribute('src');this.onerror=null">`
    : `<div class="thumb">${ICON.bottle}</div>`;

// =====================================================================
// orders
// =====================================================================
async function loadOrders() {
    state.ordersError = null;
    $('#ordersTable').innerHTML = `<tr><td colspan="8">${skRows(5)}</td></tr>`;
    try {
        state.orders = (await getOrders()).map(o => ({ ...o, status: normStatus(o.status) }));
        state.ordersLoaded = true;
        setConn(true);
    } catch (e) {
        state.ordersLoaded = false;
        state.ordersError = e.message;
        $('#ordersTable').innerHTML = `<tr><td colspan="8"><div class="empty"><b>تعذر تحميل الطلبات</b>${esc(e.message)}</div></td></tr>`;
        if (e.code === 'unavailable') setConn(false);
    }
    renderOrders();
    renderDashboard();
}

function renderOrders() {
    if (!state.ordersLoaded) return;
    const counts = { all: state.orders.length };
    STATUSES.forEach(s => counts[s.v] = state.orders.filter(o => o.status === s.v).length);
    counts['pay:review'] = state.orders.filter(o => paymentStatusOf(o) === 'review').length;
    counts['pay:awaiting'] = state.orders.filter(o => ['awaiting', 'rejected'].includes(paymentStatusOf(o)) && o.status !== 'ملغي').length;
    $('#orderStatusChips').innerHTML = [['all', 'الكل'], ['pay:review', '🧾 إيصالات للمراجعة'], ['pay:awaiting', 'بانتظار الدفع'], ...STATUSES.map(s => [s.v, s.v])]
        .filter(([k]) => !k.startsWith('pay:') || counts[k] || state.orderFilter === k)
        .map(([k, l]) => `<button class="chip ${state.orderFilter === k ? 'active' : ''}" data-chip="${esc(k)}">${esc(l)} <span>${counts[k] || 0}</span></button>`).join('');

    const q = $('#orderSearch').value.trim().toLowerCase();
    let list = state.orders;
    if (state.orderFilter === 'pay:review') list = list.filter(o => paymentStatusOf(o) === 'review');
    else if (state.orderFilter === 'pay:awaiting') list = list.filter(o => ['awaiting', 'rejected'].includes(paymentStatusOf(o)) && o.status !== 'ملغي');
    else if (state.orderFilter !== 'all') list = list.filter(o => o.status === state.orderFilter);
    if (q) list = list.filter(o => [o.orderId, o.customerName, o.customerPhone, o.userEmail, o.items, o.governorate].some(v => String(v || '').toLowerCase().includes(q)));

    if (!list.length) {
        $('#ordersTable').innerHTML = `<tr><td colspan="8"><div class="empty"><b>${state.orders.length ? 'مفيش طلبات بالفلتر ده' : 'لسه مفيش طلبات'}</b>${state.orders.length ? 'جرّب تغير البحث أو الحالة' : 'الطلبات الجديدة هتظهر هنا تلقائي'}</div></td></tr>`;
        return;
    }
    $('#ordersTable').innerHTML = list.map(o => `
        <tr data-row-order="${esc(o.id)}">
            <td><span class="mono">${esc(o.orderId)}</span></td>
            <td class="nowrap muted">${esc(fmtDate(o))}</td>
            <td><div class="prod-name">${esc(o.customerName || '—')}</div><div class="prod-meta mono">${esc(o.customerPhone || '')}</div></td>
            <td class="nowrap">${esc(o.governorate || '—')}</td>
            <td class="nowrap"><div class="prod-meta" style="margin-bottom:3px">${esc(PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod || '—')}</div>${paymentStatusOf(o) !== 'cod' ? payBadge(o) : ''}</td>
            <td class="price">${money(o.total)}</td>
            <td><select class="status-select ${statusCls(o.status)}" data-status-order="${esc(o.id)}">${STATUSES.map(s => `<option ${s.v === o.status ? 'selected' : ''}>${s.v}</option>`).join('')}</select></td>
            <td><div class="row-actions"><button class="btn btn-ghost btn-sm" data-open-order="${esc(o.id)}">التفاصيل</button></div></td>
        </tr>`).join('');
}

$('#orderSearch').addEventListener('input', renderOrders);
$('#refreshOrdersBtn').onclick = async () => { const b = $('#refreshOrdersBtn'); busy(b, true); await loadOrders(); busy(b, false); };
$('#orderStatusChips').addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { state.orderFilter = c.dataset.chip; renderOrders(); } });

$('#ordersTable').addEventListener('change', async e => {
    const sel = e.target.closest('[data-status-order]');
    if (!sel) return;
    const order = state.orders.find(o => o.id === sel.dataset.statusOrder);
    if (!order) return;
    const prev = order.status;
    sel.disabled = true;
    const res = await updateOrder(order, { status: sel.value });
    sel.disabled = false;
    if (res.success) { order.status = sel.value; toast(`تم تحديث الطلب ${order.orderId}`, 'ok'); }
    else { sel.value = prev; toast(res.error, 'bad'); }
    renderOrders(); renderDashboard();
});

document.addEventListener('click', e => {
    const o = e.target.closest('[data-open-order]');
    if (o) openOrder(o.dataset.openOrder);
});

let openOrderId = null;
function parseItems(o) {
    let items = [];
    try { items = typeof o.itemDetails === 'string' ? JSON.parse(o.itemDetails) : (o.itemDetails || o.cart || []); } catch { items = o.cart || []; }
    return Array.isArray(items) ? items : [];
}
function waNumber(phone) {
    const p = String(phone || '').replace(/\D/g, '');
    if (p.startsWith('20')) return p;
    if (p.startsWith('0')) return '2' + p;
    return p;
}

function paymentCard(o) {
    const ps = paymentStatusOf(o);
    if (ps === 'cod') return '';
    const method = PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod;
    const receipt = o.receiptUrl ? `
        <a href="${esc(o.receiptUrl)}" target="_blank" rel="noopener" class="receipt-link" title="فتح الإيصال بالحجم الكامل">
            <img src="${esc(o.receiptUrl)}" alt="إيصال الدفع" class="receipt-img">
        </a>
        <p class="muted small" style="margin-top:6px">اتبعت ${o.receiptAt ? esc(new Date(o.receiptAt).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : ''} — اتأكد إن المبلغ <b>${money(o.total)}</b> وصل حسابك قبل التأكيد.</p>`
        : `<p class="muted small">العميل لسه ما رفعش إيصال. ممكن يكون بعته على واتساب.</p>`;
    const actions = ps === 'paid'
        ? `<button class="btn btn-ghost btn-sm" data-pay-action="awaiting">إلغاء تأكيد الدفع</button>`
        : `<button class="btn btn-primary btn-sm" data-pay-action="paid">${ICON.check} تأكيد استلام الدفع</button>
           ${o.receiptUrl && ps !== 'rejected' ? `<button class="btn btn-danger-ghost btn-sm" data-pay-action="rejected">رفض الإيصال</button>` : ''}`;
    return `
        <div class="card">
            <div class="card-head"><h3>الدفع — ${esc(method)}</h3>${payBadge(o)}</div>
            ${receipt}
            <div class="row gap-sm mt" style="flex-wrap:wrap">${actions}</div>
        </div>`;
}

async function setPayment(o, value, btn) {
    if (value === 'rejected' && !await confirmDialog('رفض الإيصال؟', 'العميل هيشوف إن الإيصال ما اتقبلش ويقدر يرفع واحد تاني. ابعتله واتساب توضح السبب.', 'رفض')) return;
    const fields = { paymentStatus: value };
    // Payment confirmed → move a new order into processing automatically
    if (value === 'paid' && normStatus(o.status) === 'قيد المراجعة') fields.status = 'قيد التجهيز';
    busy(btn, true);
    const res = await updateOrder(o, fields);
    busy(btn, false);
    if (!res.success) return toast(res.error, 'bad');
    Object.assign(o, fields);
    toast(value === 'paid' ? `تم تأكيد دفع ${o.orderId}${fields.status ? ' وتحويله لقيد التجهيز' : ''}` : value === 'rejected' ? 'تم رفض الإيصال' : 'تم التحديث', 'ok');
    openOrder(o.id);
    renderOrders(); renderDashboard();
}

function openOrder(id) {
    const o = state.orders.find(x => x.id === id);
    if (!o) return;
    openOrderId = id;
    const items = parseItems(o);
    $('#orderDrawerId').textContent = o.orderId;
    const trackUrl = `${location.origin}/tracking.html?orderId=${encodeURIComponent(o.orderId)}`;
    $('#orderDrawerBody').innerHTML = `
        <div class="form-grid">
            <label class="field"><span>الحالة</span><select id="od_status">${STATUSES.map(s => `<option ${s.v === o.status ? 'selected' : ''}>${s.v}</option>`).join('')}</select></label>
            <label class="field"><span>رقم الشحنة (Tracking)</span><input id="od_tracking" type="text" dir="ltr" value="${esc(o.trackingId || '')}" placeholder="J&T / Bosta ..."></label>
        </div>
        <div class="quick-links">
            <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/${esc(waNumber(o.customerPhone))}?text=${encodeURIComponent(`أهلاً ${o.customerName || ''}، بخصوص طلبك ${o.orderId} من VORA`)}">${ICON.wa} واتساب</a>
            <a class="btn btn-ghost btn-sm" href="tel:${esc(o.customerPhone || '')}">${ICON.phone} اتصال</a>
            <button class="btn btn-ghost btn-sm" type="button" id="od_copy">${ICON.link} نسخ رابط التتبع</button>
        </div>
        ${paymentCard(o)}
        <div class="card">
            <div class="card-head"><h3>بيانات العميل</h3></div>
            <dl class="kv">
                <dt>الاسم</dt><dd>${esc(o.customerName || '—')}</dd>
                <dt>الموبايل</dt><dd class="mono">${esc(o.customerPhone || '—')}</dd>
                ${o.userEmail ? `<dt>البريد</dt><dd class="mono">${esc(o.userEmail)}</dd>` : ''}
                <dt>المحافظة</dt><dd>${esc(o.governorate || '—')}</dd>
                <dt>العنوان</dt><dd>${esc(o.customerAddress || '—')}</dd>
                <dt>الدفع</dt><dd>${esc(PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod || '—')}${o.vodafoneNumber ? ` — <span class="mono">${esc(o.vodafoneNumber)}</span>` : ''}</dd>
                <dt>التاريخ</dt><dd>${esc(fmtDate(o))}</dd>
            </dl>
        </div>
        <div class="field">
            <span>المنتجات</span>
            <div class="items">${items.length ? items.map(i => `
                <div class="item">${thumb(i.image)}
                    <div class="item-main"><div class="prod-name">${esc(i.name)}</div><div class="prod-meta">${i.variantLabel ? esc(i.variantLabel) + ' · ' : ''}${money(i.price)} × ${esc(i.qty)}</div></div>
                    <span class="item-total">${money(num(i.price) * num(i.qty))}</span>
                </div>`).join('') : `<div class="item"><div class="item-main">${esc(o.items || '—')}</div></div>`}
            </div>
        </div>
        <div>
            ${o.subtotal !== undefined ? `<div class="sum-row"><span class="muted">المجموع</span><span>${money(o.subtotal)}</span></div>` : ''}
            ${o.shippingCost !== undefined ? `<div class="sum-row"><span class="muted">الشحن</span><span>${num(o.shippingCost) ? money(o.shippingCost) : 'مجاني'}</span></div>` : ''}
            ${o.discount ? `<div class="sum-row"><span class="muted">الخصم</span><span>${esc(o.discount)}</span></div>` : ''}
            <div class="sum-row total"><span>الإجمالي</span><span>${money(o.total)}</span></div>
        </div>
        <label class="field"><span>ملاحظات داخلية (مش بتظهر للعميل)</span><textarea id="od_notes" rows="3">${esc(o.adminNotes || '')}</textarea></label>`;
    $('#od_copy').onclick = () => navigator.clipboard?.writeText(trackUrl).then(() => toast('اتنسخ رابط التتبع', 'ok'));
    $$('[data-pay-action]', $('#orderDrawerBody')).forEach(b => b.onclick = () => setPayment(o, b.dataset.payAction, b));
    openDrawer('order');
}

$('#saveOrderBtn').onclick = async () => {
    const o = state.orders.find(x => x.id === openOrderId);
    if (!o) return;
    const fields = { status: $('#od_status').value, trackingId: $('#od_tracking').value.trim(), adminNotes: $('#od_notes').value.trim() };
    const btn = $('#saveOrderBtn');
    busy(btn, true);
    const res = await updateOrder(o, fields);
    busy(btn, false);
    if (!res.success) return toast(res.error, 'bad');
    Object.assign(o, fields);
    toast('تم حفظ الطلب', 'ok');
    closeDrawer('order');
    renderOrders(); renderDashboard();
};

$('#deleteOrderBtn').onclick = async () => {
    const o = state.orders.find(x => x.id === openOrderId);
    if (!o) return;
    if (!await confirmDialog('حذف الطلب؟', `الطلب ${o.orderId} هيتحذف نهائياً من قاعدة البيانات.`)) return;
    const btn = $('#deleteOrderBtn');
    busy(btn, true);
    const res = await deleteOrder(o);
    busy(btn, false);
    if (!res.success) return toast(res.error, 'bad');
    state.orders = state.orders.filter(x => x !== o);
    toast('تم حذف الطلب', 'ok');
    closeDrawer('order');
    renderOrders(); renderDashboard();
};

$('#exportOrdersBtn').onclick = () => {
    if (!state.orders.length) return toast('مفيش طلبات للتصدير');
    const cols = [['orderId', 'رقم الطلب'], ['date', 'التاريخ'], ['customerName', 'الاسم'], ['customerPhone', 'الموبايل'], ['governorate', 'المحافظة'], ['customerAddress', 'العنوان'], ['items', 'المنتجات'], ['paymentMethod', 'الدفع'], ['shippingCost', 'الشحن'], ['total', 'الإجمالي'], ['status', 'الحالة'], ['trackingId', 'رقم الشحنة']];
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [cols.map(c => cell(c[1])).join(',')].concat(state.orders.map(o => cols.map(([k]) => cell(k === 'date' ? fmtDate(o) : o[k])).join(',')));
    download(`vora-orders-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + rows.join('\n'), 'text/csv;charset=utf-8');
};

// =====================================================================
// products
// =====================================================================
let resolveProductsReady;
const productsReady = new Promise(r => { resolveProductsReady = r; });
async function loadProducts() {
    $('#productsTable').innerHTML = `<tr><td colspan="7">${skRows(5)}</td></tr>`;
    state.products = await getProducts({ includeHidden: true, fresh: true });
    state.productsLoaded = true;
    if (getProducts.lastSource !== 'server') {
        setConn(false);
        $('#dupWarning').innerHTML = `<div class="alert bad">${ICON.alert}<span>مقدرناش نوصل لقاعدة البيانات — اللي ظاهر نسخة قديمة محفوظة على الجهاز. ${esc(explainError(getProducts.lastError))}</span><button class="btn btn-ghost btn-sm" id="retryProducts">إعادة المحاولة</button></div>`;
        $('#retryProducts').onclick = loadProducts;
    } else {
        setConn(true);
        $('#dupWarning').innerHTML = '';
    }
    renderVendorOptions();
    renderProducts();
    renderDashboard();
    resolveProductsReady();
}

function renderVendorOptions() {
    const vendors = [...new Set(state.products.map(p => (p.vendor || '').trim()).filter(Boolean))].sort();
    const sel = $('#vendorFilter'), cur = sel.value;
    sel.innerHTML = '<option value="">كل البراندات</option>' + vendors.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
    sel.value = vendors.includes(cur) ? cur : '';
    $('#vendorList').innerHTML = vendors.map(v => `<option value="${esc(v)}">`).join('');
}

function productState(p) {
    if (p.active === false) return ['مخفي', 'b-muted'];
    if (Number(p.stock) === 0) return ['نفذ المخزون', 'b-bad'];
    if (Number(p.stock) <= LOW_STOCK) return ['مخزون قليل', 'b-warn'];
    return ['ظاهر', 'b-ok'];
}

function filteredProducts() {
    const q = $('#productSearch').value.trim().toLowerCase();
    const vendor = $('#vendorFilter').value, section = $('#sectionFilter').value, st = $('#stateFilter').value;
    return state.products.filter(p => {
        if (q && ![p.name, p.vendor, p.id, p.description].some(v => String(v || '').toLowerCase().includes(q))) return false;
        if (vendor && (p.vendor || '').trim() !== vendor) return false;
        if (section && !(p.sections || []).includes(section)) return false;
        if (st === 'active' && p.active === false) return false;
        if (st === 'hidden' && p.active !== false) return false;
        if (st === 'out' && Number(p.stock) !== 0) return false;
        if (st === 'low' && !(Number(p.stock) > 0 && Number(p.stock) <= LOW_STOCK)) return false;
        if (st === 'sale' && !(p.discount && (p.originalPrice || p.discountPercent))) return false;
        return true;
    });
}

function renderProducts() {
    const list = filteredProducts();
    // duplicates by name
    const counts = {};
    state.products.forEach(p => { const k = (p.name || '').trim().toLowerCase(); if (k) counts[k] = (counts[k] || 0) + 1; });
    const dups = Object.entries(counts).filter(([, c]) => c > 1);
    if (getProducts.lastSource === 'server') {
        $('#dupWarning').innerHTML = dups.length
            ? `<div class="alert warn">${ICON.alert}<span>فيه ${dups.length} منتج متكرر بنفس الاسم (${dups.slice(0, 3).map(d => esc(d[0])).join('، ')}${dups.length > 3 ? '...' : ''}).</span><button class="btn btn-ghost btn-sm" id="showDups">عرض المكرر</button></div>` : '';
        const sd = $('#showDups');
        if (sd) sd.onclick = () => { $('#productSearch').value = dups[0][0]; renderProducts(); };
    }

    $('#productsCount').textContent = `${list.length} من ${state.products.length} منتج`;
    if (!list.length) {
        $('#productsTable').innerHTML = `<tr><td colspan="7"><div class="empty"><b>${state.products.length ? 'مفيش نتائج' : 'لسه مفيش منتجات'}</b>${state.products.length ? 'جرّب تغير البحث أو الفلتر' : 'اضغط "منتج جديد" وابدأ'}</div></td></tr>`;
        return;
    }
    $('#productsTable').innerHTML = list.map(p => {
        const [stLabel, stCls] = productState(p);
        const hasSale = p.discount && num(p.originalPrice) > num(p.price);
        return `
        <tr class="${p.active === false ? 'dim' : ''}">
            <td><div class="prod-cell">${thumb(p.image)}<div><div class="prod-name">${esc(p.name)}</div><div class="prod-meta">${esc(p.size || '')}${p.variants?.length ? ` · ${p.variants.length} خيارات` : ''}</div></div></div></td>
            <td class="nowrap">${esc(p.vendor || '—')}</td>
            <td class="price">${money(p.price)}${hasSale ? `<s>${money(p.originalPrice)}</s>` : ''}${p.discountPercent ? ` <span class="badge b-bad">-${esc(p.discountPercent)}%</span>` : ''}</td>
            <td><input type="number" min="0" class="stock-input" value="${esc(p.stock ?? '')}" data-stock="${esc(p.id)}" title="عدّل واضغط Enter"></td>
            <td>${(p.sections || []).map(s => `<span class="tag">${esc(SECTION_LABELS[s] || s)}</span>`).join('') || '<span class="muted">—</span>'}</td>
            <td><span class="badge ${stCls}">${stLabel}</span></td>
            <td><div class="row-actions">
                <button class="icon-btn" title="تعديل" data-edit-product="${esc(p.id)}">${ICON.edit}</button>
                <button class="icon-btn" title="${p.active === false ? 'إظهار في المتجر' : 'إخفاء من المتجر'}" data-toggle-product="${esc(p.id)}">${p.active === false ? ICON.eyeOff : ICON.eye}</button>
                <a class="icon-btn" title="عرض في المتجر" target="_blank" href="product.html?id=${encodeURIComponent(p.id)}">${ICON.ext}</a>
                <button class="icon-btn" title="نسخ المنتج" data-dup-product="${esc(p.id)}">${ICON.copy}</button>
                <button class="icon-btn danger" title="حذف" data-del-product="${esc(p.id)}">${ICON.trash}</button>
            </div></td>
        </tr>`;
    }).join('');
}

['#productSearch', '#vendorFilter', '#sectionFilter', '#stateFilter'].forEach(s => $(s).addEventListener(s === '#productSearch' ? 'input' : 'change', renderProducts));

document.addEventListener('click', async e => {
    const ed = e.target.closest('[data-edit-product]');
    if (ed) { openProduct(ed.dataset.editProduct); return; }
    const tg = e.target.closest('[data-toggle-product]');
    if (tg) return toggleProduct(tg.dataset.toggleProduct, tg);
    const dp = e.target.closest('[data-dup-product]');
    if (dp) return duplicateProduct(dp.dataset.dupProduct, dp);
    const dl = e.target.closest('[data-del-product]');
    if (dl) return removeProduct(dl.dataset.delProduct, dl);
});

$('#productsTable').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-stock]')) e.target.blur(); });
$('#productsTable').addEventListener('change', async e => {
    const inp = e.target.closest('[data-stock]');
    if (!inp) return;
    const p = state.products.find(x => x.id === inp.dataset.stock);
    if (!p) return;
    const stock = Math.max(0, parseInt(inp.value, 10) || 0);
    inp.disabled = true;
    const res = await updateProduct(p.id, { stock });
    inp.disabled = false;
    if (!res.success) { inp.value = p.stock; return toast(res.error, 'bad'); }
    p.stock = stock;
    toast(`مخزون "${p.name}" بقى ${stock}`, 'ok');
    renderProducts(); renderDashboard();
});

async function toggleProduct(id, btn) {
    const p = state.products.find(x => x.id === id);
    if (!p) return;
    const active = p.active === false;
    busy(btn, true);
    const res = await updateProduct(id, { active });
    busy(btn, false);
    if (!res.success) return toast(res.error, 'bad');
    p.active = active;
    toast(active ? `"${p.name}" ظاهر في المتجر دلوقتي` : `"${p.name}" اتخفى من المتجر`, 'ok');
    renderProducts(); renderDashboard();
}

async function duplicateProduct(id, btn) {
    const p = state.products.find(x => x.id === id);
    if (!p) return;
    const copy = { ...p, name: p.name + ' (نسخة)', active: false };
    delete copy.id; delete copy.createdAt; delete copy.updatedAt;
    busy(btn, true);
    const res = await addProduct(copy);
    busy(btn, false);
    if (!res.success) return toast(res.error, 'bad');
    state.products.unshift(res.product);
    toast('تم نسخ المنتج (مخفي لحد ما تعدله وتظهره)', 'ok');
    renderVendorOptions(); renderProducts(); renderDashboard();
}

async function removeProduct(id, btn) {
    const p = state.products.find(x => x.id === id);
    if (!p) return;
    if (!await confirmDialog('حذف المنتج؟', `"${p.name}" هيتحذف نهائياً من المتجر. لو عايز تخفيه بس استخدم زرار الإخفاء.`)) return;
    busy(btn, true);
    const res = await deleteProduct(id);
    busy(btn, false);
    if (!res.success) return toast(res.error, 'bad');
    state.products = state.products.filter(x => x.id !== id);
    toast(`تم حذف "${p.name}"`, 'ok');
    renderVendorOptions(); renderProducts(); renderDashboard();
}

// ---------- product drawer ----------
let editingId = null;
const productImage = createUploader($('#productImageUploader'), { label: 'صورة المنتج الرئيسية' });

function openDrawer(name) {
    $(`#${name}Drawer`).classList.remove('hidden');
    $(`#${name}Scrim`).classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}
function closeDrawer(name) {
    $(`#${name}Drawer`).classList.add('hidden');
    $(`#${name}Scrim`).classList.add('hidden');
    document.body.style.overflow = '';
}
$$('[data-close-drawer]').forEach(b => b.onclick = () => closeDrawer(b.dataset.closeDrawer));
$('#productScrim').onclick = () => closeDrawer('product');
$('#orderScrim').onclick = () => closeDrawer('order');
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('#confirmModal').classList.contains('hidden')) return;
    closeDrawer('product'); closeDrawer('order');
});

function addVariantRow(v = {}) {
    const row = document.createElement('div');
    row.className = 'variant';
    row.innerHTML = `
        <div class="v-img" title="صورة الخيار">${isHttp(v.image) ? `<img src="${esc(v.image)}">` : ICON.image}<input type="file" accept="image/*" hidden></div>
        <div class="v-fields">
            <input type="text" class="v-name" placeholder="الاسم (عربي)" value="${esc(v.name || '')}">
            <input type="text" class="v-name-en" placeholder="Name (English)" dir="ltr" value="${esc(v.nameEn || '')}">
            <input type="number" class="v-price" placeholder="السعر (ج.م)" title="السعر" min="0" step="any" value="${esc(v.price ?? '')}">
            <input type="number" class="v-stock" placeholder="المخزون" title="المخزون" min="0" value="${esc(v.stock ?? 50)}">
        </div>
        <button type="button" class="icon-btn danger rm-v" title="حذف الخيار">${ICON.trash}</button>`;
    row.dataset.image = isHttp(v.image) ? v.image : '';
    const box = $('.v-img', row), file = $('input[type=file]', box);
    box.onclick = e => { if (e.target !== file) file.click(); };
    file.onchange = async () => {
        const f = file.files[0]; file.value = '';
        if (!f) return;
        box.innerHTML = '<div class="spinner" style="width:18px;height:18px;border-width:2px"></div>';
        box.appendChild(file);
        const job = uploadImageToStorage(f);
        pendingUploads.add(job);
        try { row.dataset.image = await job; }
        catch (err) { toast(explainError(err), 'bad'); }
        finally {
            pendingUploads.delete(job);
            box.innerHTML = row.dataset.image ? `<img src="${esc(row.dataset.image)}">` : ICON.image;
            box.appendChild(file);
        }
    };
    $('.rm-v', row).onclick = () => row.remove();
    $('#variantsEditor').appendChild(row);
}
$('#addVariantBtn').onclick = () => addVariantRow();

function readVariants() {
    const out = [];
    $$('#variantsEditor .variant').forEach(row => {
        const name = $('.v-name', row).value.trim();
        const price = num($('.v-price', row).value);
        if (!name && !price) return;
        out.push({ name, nameEn: $('.v-name-en', row).value.trim(), price, stock: Math.max(0, parseInt($('.v-stock', row).value, 10) || 0), image: row.dataset.image || '' });
    });
    return out;
}

function updatePricePreview() {
    const price = num($('#prodPrice').value), pct = num($('#prodDiscountPercent').value);
    let orig = num($('#prodOriginalPrice').value);
    if (pct > 0 && pct < 100 && price) orig = Math.round(price / (1 - pct / 100));
    $('#pricePreview').innerHTML = price ? `السعر في المتجر: <b>${money(price)}</b>${orig > price ? `<s>${money(orig)}</s> (وفر ${Math.round((1 - price / orig) * 100)}%)` : ''}` : '';
}
['#prodPrice', '#prodDiscountPercent', '#prodOriginalPrice'].forEach(s => $(s).addEventListener('input', updatePricePreview));
$('#productForm').addEventListener('input', e => e.target.classList.remove('invalid'));

function openProduct(id = null) {
    const p = id ? state.products.find(x => x.id === id) : null;
    if (id && !p) return toast('المنتج مش موجود', 'bad');
    editingId = p ? p.id : null;
    $('#productDrawerTitle').textContent = p ? 'تعديل المنتج' : 'منتج جديد';
    $('#saveProductBtn').textContent = p ? 'حفظ التعديلات' : 'إضافة المنتج';
    $('#productFormError').classList.add('hidden');
    $$('#productForm .invalid').forEach(i => i.classList.remove('invalid'));
    $('#prodName').value = p?.name || '';
    $('#prodVendor').value = p?.vendor || '';
    $('#prodGender').value = p?.gender || '';
    $('#prodSize').value = p?.size || '50ml';
    if (!$('#prodSize').value) $('#prodSize').value = '50ml';
    $('#prodStock').value = p ? (p.stock ?? 0) : 50;
    $('#prodPrice').value = p?.price || '';
    $('#prodDiscountPercent').value = p?.discountPercent || '';
    $('#prodOriginalPrice').value = p?.originalPrice || '';
    $('#prodDesc').value = p?.description || '';
    $('#prodAdditionalInfo').value = p?.additionalInfo || '';
    $('#prodActive').checked = p ? p.active !== false : true;
    const sections = p ? (p.sections || []) : ['best-sellers'];
    $$('#productForm input[name=sections]').forEach(c => c.checked = sections.includes(c.value));
    productImage.set(p?.image || '');
    $('#variantsEditor').innerHTML = '';
    (p?.variants || []).forEach(addVariantRow);
    updatePricePreview();
    openDrawer('product');
    if (matchMedia('(pointer: fine)').matches) setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) $('#prodName').focus(); }, 50);
}
$('#addProductBtn').onclick = () => openProduct();

$('#saveProductBtn').onclick = async () => {
    const err = $('#productFormError');
    err.classList.add('hidden');
    $$('#productForm .invalid').forEach(i => i.classList.remove('invalid'));
    const name = $('#prodName').value.trim();
    const price = num($('#prodPrice').value);
    const problems = [];
    if (!name) { problems.push('اسم المنتج'); $('#prodName').classList.add('invalid'); }
    if (!(price > 0)) { problems.push('السعر'); $('#prodPrice').classList.add('invalid'); }
    const pct = num($('#prodDiscountPercent').value);
    if (pct < 0 || pct >= 100) { problems.push('نسبة الخصم (0–95)'); $('#prodDiscountPercent').classList.add('invalid'); }
    if (problems.length) {
        err.textContent = 'لازم تكمل: ' + problems.join('، ');
        err.classList.remove('hidden');
        return;
    }
    const btn = $('#saveProductBtn');
    busy(btn, true);
    await waitUploads();

    let originalPrice = '';
    if (pct > 0) originalPrice = Math.round(price / (1 - pct / 100));
    else if (num($('#prodOriginalPrice').value) > price) originalPrice = num($('#prodOriginalPrice').value);

    const existing = editingId ? state.products.find(x => x.id === editingId) : null;
    const variants = readVariants();
    const data = {
        name, price,
        vendor: $('#prodVendor').value.trim(),
        gender: $('#prodGender').value,
        size: $('#prodSize').value,
        stock: Math.max(0, parseInt($('#prodStock').value, 10) || 0),
        description: $('#prodDesc').value.trim(),
        additionalInfo: $('#prodAdditionalInfo').value.trim(),
        image: productImage.get(),
        originalPrice,
        discount: !!originalPrice,
        discountPercent: pct || 0,
        sections: $$('#productForm input[name=sections]:checked').map(c => c.value),
        variants: variants.length ? variants : null,
        active: $('#prodActive').checked,
        rating: existing?.rating ?? 5,
        ratingCount: existing?.ratingCount ?? 1
    };

    const res = editingId ? await updateProduct(editingId, data) : await addProduct(data);
    busy(btn, false);
    if (!res.success) {
        err.textContent = res.error;
        err.classList.remove('hidden');
        return toast(res.error, 'bad');
    }
    if (editingId) Object.assign(existing, data);
    else state.products.unshift(res.product);
    toast(editingId ? `تم حفظ "${name}"` : `تم إضافة "${name}" وظهر في المتجر${data.active ? '' : ' (مخفي)'}`, 'ok');
    closeDrawer('product');
    renderVendorOptions(); renderProducts(); renderDashboard();
};

// =====================================================================
// settings
// =====================================================================
const settingImages = {};
let slides = [];
let bannerImages = ['', '', ''];
let brands = [];

const markDirty = () => { state.settingsDirty = true; const d = $('#settingsDirty'); d.textContent = 'فيه تغييرات مش محفوظة'; d.classList.add('on'); };
const clearDirty = () => { state.settingsDirty = false; const d = $('#settingsDirty'); d.textContent = 'كل التغييرات محفوظة'; d.classList.remove('on'); };
$('#view-settings').addEventListener('input', markDirty);
$('#view-settings').addEventListener('change', markDirty);

const SIMPLE_FIELDS = {
    instaName: 'set_instaName', instaNumber: 'set_instaNumber', instaNote: 'set_instaNote',
    whatsapp: 'set_whatsapp', email: 'set_email', instagram: 'set_instagram', loginTitle: 'set_loginTitle',
    heroBadge: 'hero_badge', heroTitle: 'hero_title', heroSubtitleAr: 'hero_subtitle_ar', heroSubtitleEn: 'hero_subtitle_en',
    returnPolicyAr: 'set_returnPolicyAr', returnPolicyEn: 'set_returnPolicyEn',
    instapayLink: 'set_instapayLink', vodafoneNumber: 'set_vodafoneNumber', vodafoneName: 'set_vodafoneName'
};

async function loadSettings() {
    state.settingsLoaded = true;
    await productsReady; // bundles editor lists products
    const s = (await getSettingsFromFirestore({ fresh: true })) || {};
    state.settings = s;
    Object.entries(SIMPLE_FIELDS).forEach(([k, id]) => { $('#' + id).value = s[k] || ''; });
    validateInstapayLink();

    $$('[data-setting-image]').forEach(el => {
        const key = el.dataset.settingImage;
        settingImages[key] = createUploader(el, { value: isHttp(s[key]) ? s[key] : '', onChange: markDirty, label: 'اختر صورة' });
    });

    slides = (s.slideshowImages || []).filter(isHttp);
    renderSlides();

    const banners = (s.banners && s.banners.length ? s.banners : DEFAULT_BANNERS).slice(0, 3);
    while (banners.length < 3) banners.push({ ...DEFAULT_BANNERS[banners.length] });
    bannerImages = banners.map(b => isHttp(b.image) ? b.image : '');
    $('#bannersEditor').innerHTML = banners.map((b, i) => `
        <div class="sub-card">
            <div class="sub-card-head">البانر ${i + 1}</div>
            <div class="form-grid">
                <div class="field span-2"><span>صورة الخلفية</span><div class="uploader wide" id="bannerImg${i}"></div></div>
                <label class="field"><span>الوسم (Tag)</span><input type="text" id="bannerTag${i}" value="${esc(b.tag || '')}"></label>
                <label class="field"><span>العنوان</span><input type="text" id="bannerTitle${i}" value="${esc(b.title || '')}"></label>
                <label class="field"><span>النص الفرعي</span><input type="text" id="bannerSubtitle${i}" value="${esc(b.subtitle || '')}"></label>
                <label class="field"><span>الرابط</span><input type="text" id="bannerLink${i}" dir="ltr" value="${esc(b.link || 'shop.html')}"></label>
                <label class="field span-2"><span>CSS للوسم (اختياري)</span><input type="text" id="bannerTagStyle${i}" dir="ltr" value="${esc(b.tagStyle || '')}"></label>
            </div>
        </div>`).join('');
    banners.forEach((b, i) => createUploader($('#bannerImg' + i), { value: bannerImages[i], label: 'اختر صورة', onChange: url => { bannerImages[i] = url; markDirty(); } }));

    brands = (s.brands || []).map(b => ({ name: b.name || '', image: isHttp(b.image) ? b.image : '' }));
    renderBrands();

    const rates = { ...DEFAULT_SHIPPING, ...(s.shipping || {}) };
    $('#shippingGrid').innerHTML = GOVERNORATES.map(g => `<div class="gov"><span title="${esc(g)}">${esc(g)}</span><input type="number" min="0" data-ship="${esc(g)}" value="${esc(rates[g] ?? 0)}"></div>`).join('');
    const cod = Array.isArray(s.codGovernorates) ? s.codGovernorates : ["القاهرة", "الجيزة", "الإسكندرية"];
    $('#codGrid').innerHTML = GOVERNORATES.map(g => `<label class="gov"><input type="checkbox" data-cod="${esc(g)}" ${cod.includes(g) ? 'checked' : ''}><span>${esc(g)}</span></label>`).join('');

    renderCoupons(Object.entries(s.coupons || {}));
    renderBundles(s.bundles || []);
    clearDirty();
}

function renderSlides() {
    $('#slideshowThumbs').innerHTML = slides.map((u, i) => `<div class="t"><img src="${esc(u)}"><button class="rm" data-rm-slide="${i}">${ICON.x}</button><span class="n">${i + 1}</span></div>`).join('')
        + (slides.length < 5 ? `<label class="add">${ICON.upload}<span>إضافة صورة</span><input type="file" accept="image/*" multiple hidden id="slideInput"></label>` : '');
    const inp = $('#slideInput');
    if (inp) inp.onchange = async () => {
        const files = [...inp.files].slice(0, 5 - slides.length);
        inp.value = '';
        for (const f of files) {
            const job = uploadImageToStorage(f);
            pendingUploads.add(job);
            toast('جاري رفع الصورة...');
            try { slides.push(await job); markDirty(); }
            catch (e) { toast(explainError(e), 'bad'); }
            finally { pendingUploads.delete(job); }
            renderSlides();
        }
    };
}
$('#slideshowThumbs').addEventListener('click', e => { const b = e.target.closest('[data-rm-slide]'); if (b) { slides.splice(+b.dataset.rmSlide, 1); markDirty(); renderSlides(); } });

function renderBrands() {
    $('#brandsEditor').innerHTML = brands.length ? brands.map((b, i) => `
        <div class="sub-card">
            <div class="sub-card-head"><span>ماركة ${i + 1}</span><button class="icon-btn danger" data-rm-brand="${i}">${ICON.trash}</button></div>
            <div class="form-grid">
                <label class="field"><span>الاسم</span><input type="text" data-brand-name="${i}" value="${esc(b.name)}" placeholder="Dior"></label>
                <div class="field"><span>الشعار</span><div class="uploader" id="brandImg${i}"></div></div>
            </div>
        </div>`).join('') : '<div class="empty">مفيش ماركات مضافة</div>';
    brands.forEach((b, i) => createUploader($('#brandImg' + i), { value: b.image, label: 'اختر شعار', onChange: url => { brands[i].image = url; markDirty(); } }));
}
$('#brandsEditor').addEventListener('input', e => { const n = e.target.dataset.brandName; if (n !== undefined) brands[+n].name = e.target.value; });
$('#brandsEditor').addEventListener('click', e => { const b = e.target.closest('[data-rm-brand]'); if (b) { brands.splice(+b.dataset.rmBrand, 1); markDirty(); renderBrands(); } });
$('#addBrandBtn').onclick = () => { brands.push({ name: '', image: '' }); markDirty(); renderBrands(); };

function renderCoupons(entries) {
    $('#couponsEditor').innerHTML = entries.length ? entries.map(([code, d]) => `
        <div class="coupon-row">
            <input type="text" class="c-code" dir="ltr" value="${esc(code)}" placeholder="VORA10" style="text-transform:uppercase;font-weight:700">
            <input type="number" class="c-pct" min="1" max="100" value="${esc(d)}" placeholder="%">
            <button class="icon-btn danger" data-rm-coupon>${ICON.trash}</button>
        </div>`).join('') : '<div class="empty">مفيش كوبونات</div>';
}
const readCoupons = () => $$('#couponsEditor .coupon-row').map(r => [$('.c-code', r).value.trim().toUpperCase(), num($('.c-pct', r).value)]);
$('#couponsEditor').addEventListener('click', e => { const b = e.target.closest('[data-rm-coupon]'); if (b) { b.closest('.coupon-row').remove(); markDirty(); if (!readCoupons().length) renderCoupons([]); } });
$('#addCouponBtn').onclick = () => { const c = readCoupons(); c.push(['VORA' + (c.length + 1) * 10, 10]); renderCoupons(c); markDirty(); };

function renderBundles(list) {
    $('#bundlesEditor').innerHTML = list.length ? list.map((b, i) => `
        <div class="sub-card bundle">
            <div class="sub-card-head"><span>عرض ${i + 1}</span><button class="icon-btn danger" data-rm-bundle>${ICON.trash}</button></div>
            <div class="form-grid">
                <label class="field"><span>الاسم (عربي)</span><input type="text" class="b-name" value="${esc(b.name || '')}"></label>
                <label class="field"><span>Name (English)</span><input type="text" class="b-name-en" dir="ltr" value="${esc(b.nameEn || '')}"></label>
                <label class="field"><span>السعر</span><input type="number" class="b-price" min="0" value="${esc(b.price || '')}"></label>
                <label class="field"><span>المنتجات</span><select class="b-products" multiple size="4">${state.products.map(p => `<option value="${esc(p.id)}" ${(b.products || []).includes(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
                <label class="field"><span>الوصف (عربي)</span><textarea class="b-desc" rows="2">${esc(b.description || '')}</textarea></label>
                <label class="field"><span>Description (English)</span><textarea class="b-desc-en" rows="2" dir="ltr">${esc(b.descEn || '')}</textarea></label>
            </div>
        </div>`).join('') : '<div class="empty">مفيش عروض مجمعة</div>';
    $$('#bundlesEditor .b-products').forEach(s => { s.style.height = 'auto'; });
}
const readBundles = () => $$('#bundlesEditor .bundle').map(c => ({
    name: $('.b-name', c).value.trim(), nameEn: $('.b-name-en', c).value.trim(), price: num($('.b-price', c).value),
    products: [...$('.b-products', c).selectedOptions].map(o => o.value),
    description: $('.b-desc', c).value.trim(), descEn: $('.b-desc-en', c).value.trim()
}));
$('#bundlesEditor').addEventListener('click', e => { const b = e.target.closest('[data-rm-bundle]'); if (b) { b.closest('.bundle').remove(); markDirty(); if (!$$('#bundlesEditor .bundle').length) renderBundles([]); } });
$('#addBundleBtn').onclick = () => { const l = readBundles(); l.push({ name: '', nameEn: '', price: '', products: [], description: '', descEn: '' }); renderBundles(l); markDirty(); };

function validateInstapayLink() {
    const v = $('#set_instapayLink').value.trim();
    const hint = $('#instapayLinkHint');
    const ok = !v || /^https:\/\/ipn\.eg\/S\/[^/\s]+\/instapay\/[A-Za-z0-9]+/.test(v);
    $('#set_instapayLink').classList.toggle('invalid', !ok);
    hint.textContent = ok ? (v ? '✓ رابط InstaPay صحيح' : 'من التطبيق: اضغط على QR/مشاركة الحساب ← شارك الرابط ← انسخه هنا.') : 'الرابط لازم يبدأ بـ https://ipn.eg/S/ — انسخه من تطبيق InstaPay.';
    hint.style.color = ok ? (v ? 'var(--ok)' : '') : 'var(--bad)';
    return ok;
}
$('#set_instapayLink').addEventListener('input', e => {
    // people often paste the whole share text — keep only the link
    const m = e.target.value.match(/https:\/\/ipn\.eg\/S\/[^\s]+/);
    if (m && m[0] !== e.target.value.trim()) e.target.value = m[0];
    validateInstapayLink();
});

$('#codAll').onclick = () => { $$('[data-cod]').forEach(c => c.checked = true); markDirty(); };
$('#codNone').onclick = () => { $$('[data-cod]').forEach(c => c.checked = false); markDirty(); };

$('#saveSettingsBtn').onclick = async () => {
    if (!validateInstapayLink()) { $('#s-payment').scrollIntoView({ behavior: 'smooth' }); return toast('رابط InstaPay مش صحيح', 'bad'); }
    const btn = $('#saveSettingsBtn');
    busy(btn, true);
    await waitUploads();
    const s = { ...state.settings };
    Object.entries(SIMPLE_FIELDS).forEach(([k, id]) => { s[k] = $('#' + id).value.trim(); });
    Object.entries(settingImages).forEach(([k, u]) => { s[k] = u.get(); });
    s.slideshowImages = slides.filter(isHttp);
    s.banners = [0, 1, 2].map(i => ({
        image: bannerImages[i] || '',
        tag: $('#bannerTag' + i).value.trim(), title: $('#bannerTitle' + i).value.trim(),
        subtitle: $('#bannerSubtitle' + i).value.trim(), link: $('#bannerLink' + i).value.trim() || 'shop.html',
        tagStyle: $('#bannerTagStyle' + i).value.trim()
    }));
    s.brands = brands.filter(b => b.name.trim()).map(b => ({ name: b.name.trim(), image: b.image || '' }));
    const coupons = {};
    readCoupons().forEach(([c, d]) => { if (c && d > 0) coupons[c] = Math.min(100, d); });
    s.coupons = coupons;
    s.bundles = readBundles().filter(b => b.name && b.price > 0);
    s.shipping = {};
    $$('[data-ship]').forEach(i => { s.shipping[i.dataset.ship] = Math.max(0, parseInt(i.value, 10) || 0); });
    s.codGovernorates = $$('[data-cod]:checked').map(c => c.dataset.cod);

    const res = await saveSettingsToFirestore(s);
    busy(btn, false);
    if (!res.success) return toast(res.error, 'bad');
    state.settings = s;
    clearDirty();
    toast('تم حفظ الإعدادات وظهرت في المتجر', 'ok');
};

// settings nav highlight
$('#settingsNav').addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    $(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $$('#settingsNav a').forEach(x => x.classList.toggle('active', x === a));
});

$('#backupBtn').onclick = async () => {
    const btn = $('#backupBtn');
    busy(btn, true);
    const products = await getProducts({ includeHidden: true, fresh: true });
    const settings = await getSettingsFromFirestore({ fresh: true });
    busy(btn, false);
    download(`vora-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), products, settings }, null, 2), 'application/json');
    toast(`تم تحميل نسخة فيها ${products.length} منتج`, 'ok');
};

// =====================================================================
// boot
// =====================================================================
window.addEventListener('hashchange', () => { if (started) go(location.hash.slice(1)); });
checkAccess();
