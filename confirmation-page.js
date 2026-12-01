// Order confirmation + payment page
// COD → confirmation.  InstaPay / Vodafone Cash → guided payment: pay → upload receipt → we confirm.
import { escapeHTML as esc } from './security-utils.js';
import { getOrderStatus, getSettingsFromFirestore, submitPaymentReceipt, paymentStatusOf, MANUAL_PAYMENTS } from './sheets-service.js';

const L = (ar, en) => (window.getLang && getLang() === 'en') ? en : ar;
const money = n => `${Math.round(Number(n) || 0).toLocaleString('en-US')} ${L('ج.م', 'EGP')}`;
const root = document.getElementById('confirmRoot');

const SVG = {
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z"/></svg>',
    ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>'
};

let order = null;
let settings = {};
let pollTimer = null;

// ------------------------------------------------------------------ helpers
function waNumber(n) {
    const d = String(n || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('20')) return d;
    if (d.startsWith('0')) return '2' + d;
    return d;
}
function isInstapayLink(u) { return /^https:\/\/ipn\.eg\/S\/[^/\s]+\/instapay\/[A-Za-z0-9]+/.test(String(u || '').trim()); }
function instapayHandle() {
    const name = String(settings.instaName || '').trim();
    if (/@instapay$/i.test(name)) return name;
    const m = String(settings.instapayLink || '').match(/ipn\.eg\/S\/([^/]+)\/instapay/);
    return m ? `${m[1]}@instapay` : '';
}

function toast(msg) {
    const el = document.getElementById('copyToast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 1800);
}
async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
        const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch { /* ignore */ } ta.remove();
    }
    toast(L('تم النسخ ✓', 'Copied ✓'));
}
document.addEventListener('click', e => {
    const b = e.target.closest('[data-copy]');
    if (b) { e.preventDefault(); copy(b.dataset.copy); }
});

function copyRow(label, value, { mono = true, big = false } = {}) {
    if (!value) return '';
    return `
        <div class="pay-row">
            <div class="min-w-0">
                <div class="pay-row-label">${esc(label)}</div>
                <div class="pay-row-value ${mono ? 'mono' : ''} ${big ? 'big' : ''}" dir="ltr">${esc(value)}</div>
            </div>
            <button type="button" class="pay-copy" data-copy="${esc(value)}" aria-label="${L('نسخ', 'Copy')}">${SVG.copy}<span>${L('نسخ', 'Copy')}</span></button>
        </div>`;
}

function qrSvg(text) {
    try {
        if (typeof qrcode !== 'function' || !text) return '';
        const q = qrcode(0, 'M');
        q.addData(text);
        q.make();
        return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch { return ''; }
}

function waReceiptLink() {
    const wa = waNumber(settings.whatsapp || settings.instaNumber);
    if (!wa) return '';
    const method = order.paymentMethod === 'vodafone' ? L('فودافون كاش', 'Vodafone Cash') : 'InstaPay';
    const msg = L(
        `مرحباً VORA، حوّلت ${money(order.total)} عن طريق ${method} لطلب رقم ${order.orderId}. مرفق صورة الإيصال.`,
        `Hi VORA, I paid ${money(order.total)} via ${method} for order ${order.orderId}. Receipt attached.`
    );
    return `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
}

// ------------------------------------------------------------------ views
function summaryCard(open = false) {
    let items = [];
    try { items = typeof order.itemDetails === 'string' ? JSON.parse(order.itemDetails) : (order.itemDetails || []); } catch { items = []; }
    const pay = { instapay: 'InstaPay', vodafone: L('فودافون كاش', 'Vodafone Cash'), cod: L('الدفع عند الاستلام', 'Cash on delivery') }[order.paymentMethod] || '—';
    const d = order.orderDate ? new Date(order.orderDate) : null;
    return `
    <details class="pay-card pay-summary" ${open ? 'open' : ''}>
        <summary>
            <span>${L('تفاصيل الطلب', 'Order details')} <span class="text-stone-400 font-normal" dir="ltr">#${esc(order.orderId)}</span></span>
            <span class="pay-chevron">⌄</span>
        </summary>
        <div class="mt-4 space-y-2 text-sm">
            ${items.map(i => `<div class="flex justify-between gap-3"><span class="text-stone-700 truncate">${esc(i.name)}${i.variantLabel ? ` <span class="text-stone-400">(${esc(i.variantLabel)})</span>` : ''} × ${esc(i.qty)}</span><span class="font-semibold text-stone-900 whitespace-nowrap">${money((Number(i.price) || 0) * (Number(i.qty) || 1))}</span></div>`).join('') || `<p class="text-stone-500">${esc(order.items || '')}</p>`}
            <div class="border-t border-stone-100 pt-3 mt-3 space-y-1.5">
                ${order.shippingCost !== undefined ? `<div class="flex justify-between text-stone-500"><span>${L('الشحن', 'Shipping')}</span><span>${Number(order.shippingCost) ? money(order.shippingCost) : L('مجاني', 'Free')}</span></div>` : ''}
                ${order.discount ? `<div class="flex justify-between text-green-700"><span>${L('الخصم', 'Discount')}</span><span>${esc(order.discount)}</span></div>` : ''}
                <div class="flex justify-between font-bold text-stone-900"><span>${L('الإجمالي', 'Total')}</span><span style="color:var(--primary)">${money(order.total)}</span></div>
            </div>
            <div class="border-t border-stone-100 pt-3 mt-3 grid grid-cols-2 gap-2 text-xs text-stone-500">
                <div>${L('طريقة الدفع', 'Payment')}: <b class="text-stone-800">${pay}</b></div>
                ${order.governorate ? `<div>${L('المحافظة', 'Governorate')}: <b class="text-stone-800">${esc(order.governorate)}</b></div>` : ''}
                ${d && !isNaN(d) ? `<div class="col-span-2">${L('التاريخ', 'Date')}: <b class="text-stone-800">${d.toLocaleString(L('ar-EG', 'en-US'), { dateStyle: 'medium', timeStyle: 'short' })}</b></div>` : ''}
            </div>
        </div>
    </details>`;
}

function footerLinks() {
    return `
    <div class="grid grid-cols-2 gap-3 pt-2">
        <a href="tracking.html?orderId=${encodeURIComponent(order.orderId)}" class="pay-btn-outline">${SVG.pin}<span>${L('تتبع الطلب', 'Track order')}</span></a>
        <a href="shop.html" class="pay-btn-outline">${L('متابعة التسوق', 'Keep shopping')}</a>
    </div>`;
}

function renderConfirmed(paidNow = false) {
    stopPolling();
    const wa = settings.whatsapp ? `<li class="flex gap-2"><span class="pay-dot"></span>${L('للاستفسار واتساب', 'Questions? WhatsApp')}: <span dir="ltr" class="font-semibold">${esc(settings.whatsapp)}</span></li>` : '';
    root.innerHTML = `
    <section class="pay-card text-center">
        <div class="pay-hero-icon ok">${SVG.check}</div>
        <h1 class="pay-title">${paidNow ? L('تم تأكيد الدفع وطلبك اتأكد!', 'Payment confirmed — your order is confirmed!') : L('تم استلام طلبك بنجاح', 'Your order is confirmed')}</h1>
        <p class="pay-sub">${L('شكراً لاختيارك VORA. رقم طلبك', 'Thank you for choosing VORA. Your order number is')} <b dir="ltr">#${esc(order.orderId)}</b></p>
        <button type="button" class="pay-chip" data-copy="${esc(order.orderId)}">${SVG.copy} ${L('نسخ رقم الطلب', 'Copy order number')}</button>
    </section>
    <section class="pay-card">
        <ul class="space-y-2.5 text-sm text-stone-700">
            <li class="flex gap-2"><span class="pay-dot"></span>${L('هنجهز طلبك ونشحنه خلال 24 ساعة.', 'We\'ll prepare and ship your order within 24 hours.')}</li>
            <li class="flex gap-2"><span class="pay-dot"></span>${L('التوصيل عادة من 2 لـ 3 أيام عمل حسب محافظتك.', 'Delivery usually takes 2–3 business days.')}</li>
            ${order.paymentMethod === 'cod' || !order.paymentMethod ? `<li class="flex gap-2"><span class="pay-dot"></span>${L('جهّز المبلغ', 'Please have')} <b>${money(order.total)}</b> ${L('للدفع عند الاستلام.', 'ready on delivery.')}</li>` : ''}
            ${wa}
        </ul>
    </section>
    ${summaryCard(false)}
    ${footerLinks()}`;
}

function payInstructions() {
    const isVF = order.paymentMethod === 'vodafone';
    if (isVF) {
        const number = settings.vodafoneNumber || '';
        return `
        <div class="pay-step-body">
            ${number ? copyRow(L('حوّل على رقم فودافون كاش', 'Send to Vodafone Cash number'), number, { big: true }) : `<p class="text-sm text-stone-600">${L('هنبعتلك رقم المحفظة على واتساب.', 'We\'ll send you the wallet number on WhatsApp.')}</p>`}
            ${settings.vodafoneName ? `<p class="text-xs text-stone-500 mt-2">${L('باسم', 'Name')}: <b class="text-stone-700">${esc(settings.vodafoneName)}</b></p>` : ''}
            ${order.vodafoneNumber ? `<p class="text-xs text-stone-500 mt-2">${L('من رقمك', 'From your number')}: <b dir="ltr" class="text-stone-700">${esc(order.vodafoneNumber)}</b></p>` : ''}
            <p class="pay-tip">${L('من تطبيق أنا فودافون أو اطلب', 'Use the Ana Vodafone app or dial')} <b dir="ltr">*9*7#</b></p>
        </div>`;
    }
    const link = isInstapayLink(settings.instapayLink) ? settings.instapayLink.trim() : '';
    const handle = instapayHandle();
    const qr = link ? qrSvg(link) : '';
    return `
    <div class="pay-step-body">
        ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener" class="pay-btn-primary">${SVG.ext}<span>${L('افتح InstaPay وادفع', 'Open InstaPay & pay')}</span></a>
                  <p class="text-xs text-stone-500 text-center mt-2">${L('هيفتح التطبيق وبياناتنا متكتبة جاهزة — اكتب المبلغ بس', 'The app opens with our account filled in — just enter the amount')}</p>` : ''}
        <div class="${link ? 'mt-4' : ''} space-y-2">
            ${copyRow(L('حساب InstaPay', 'InstaPay address'), handle)}
            ${copyRow(L('أو رقم الموبايل', 'Or mobile number'), settings.instaNumber)}
            ${settings.instaName && !/@instapay$/i.test(settings.instaName) ? `<p class="text-xs text-stone-500">${L('اسم المستلم', 'Recipient name')}: <b class="text-stone-700">${esc(settings.instaName)}</b></p>` : ''}
        </div>
        ${qr ? `
        <details class="pay-qr" ${matchMedia('(min-width: 768px)').matches ? 'open' : ''}>
            <summary>${L('بتدفع من موبايل تاني؟ امسح الكود', 'Paying from another phone? Scan the code')}</summary>
            <div class="pay-qr-box">${qr}</div>
        </details>` : ''}
        ${settings.instaNote ? `<p class="pay-tip">${esc(settings.instaNote)}</p>` : ''}
    </div>`;
}

function uploadBox(status) {
    if (status === 'review') {
        return `
        <div class="pay-received">
            ${order.receiptUrl ? `<a href="${esc(order.receiptUrl)}" target="_blank" rel="noopener"><img src="${esc(order.receiptUrl)}" alt="" class="pay-receipt-thumb"></a>` : ''}
            <div>
                <p class="font-bold text-stone-900">${L('استلمنا الإيصال ✓', 'Receipt received ✓')}</p>
                <p class="text-sm text-stone-600">${L('بنراجع التحويل دلوقتي، وأول ما يتأكد هنجهز طلبك. الصفحة دي بتتحدث لوحدها.', 'We\'re verifying your transfer. This page updates automatically.')}</p>
            </div>
        </div>`;
    }
    return `
    <label class="pay-drop" id="receiptDrop">
        <input type="file" accept="image/*" id="receiptInput" hidden>
        <span class="pay-drop-icon">${SVG.upload}</span>
        <span class="pay-drop-title">${L('ارفع صورة (سكرين شوت) الإيصال', 'Upload a screenshot of the receipt')}</span>
        <span class="pay-drop-sub">${L('صورة واحدة توضح المبلغ ورقم العملية', 'One image showing the amount and reference')}</span>
        <span class="pay-progress hidden" id="receiptProgress"><i></i></span>
    </label>
    <p class="pay-error hidden" id="receiptError"></p>`;
}

function renderPayment() {
    const status = paymentStatusOf(order);
    if (status === 'paid') return renderConfirmed(true);
    const isVF = order.paymentMethod === 'vodafone';
    const method = isVF ? L('فودافون كاش', 'Vodafone Cash') : 'InstaPay';
    const waLink = waReceiptLink();
    const step = status === 'review' ? 3 : 1;
    const rejected = status === 'rejected';

    root.innerHTML = `
    <section class="pay-card text-center">
        <div class="pay-hero-icon ${status === 'review' ? 'info' : 'wait'}">${status === 'review' ? SVG.check : SVG.clock}</div>
        <h1 class="pay-title">${status === 'review' ? L('شكراً! بنراجع الدفع', 'Thanks! Verifying your payment') : L('خطوة أخيرة: ادفع لتأكيد طلبك', 'One last step: pay to confirm')}</h1>
        <p class="pay-sub">${L('طلبك اتسجل برقم', 'Your order number is')} <b dir="ltr">#${esc(order.orderId)}</b></p>
        <div class="pay-amount">
            <span class="pay-amount-label">${L('المبلغ المطلوب', 'Amount to pay')}</span>
            <span class="pay-amount-value">${money(order.total)}</span>
            <button type="button" class="pay-chip" data-copy="${Math.round(Number(order.total) || 0)}">${SVG.copy} ${L('نسخ المبلغ', 'Copy amount')}</button>
        </div>
    </section>

    ${rejected ? `<div class="pay-alert">${L('الإيصال اللي اتبعت ما اتقبلش (غالباً المبلغ أو الحساب مش مطابق). ارفع إيصال صحيح أو كلمنا واتساب.', 'The receipt was not accepted (amount or account mismatch). Please upload a correct one or contact us on WhatsApp.')}</div>` : ''}

    <section class="pay-card">
        <ol class="pay-steps">
            <li class="${step > 1 ? 'done' : 'active'}">
                <div class="pay-step-head"><span class="pay-step-num">${step > 1 ? SVG.check : '1'}</span><span>${L(`حوّل ${money(order.total)} عن طريق ${method}`, `Send ${money(order.total)} via ${method}`)}</span></div>
                ${step === 1 ? payInstructions() : ''}
            </li>
            <li class="${step > 1 ? 'done' : 'active'}">
                <div class="pay-step-head"><span class="pay-step-num">${step > 1 ? SVG.check : '2'}</span><span>${L('ارفع صورة الإيصال', 'Upload the receipt')}</span></div>
                <div class="pay-step-body">${uploadBox(status)}</div>
            </li>
            <li class="${step === 3 ? 'active' : ''}">
                <div class="pay-step-head"><span class="pay-step-num">3</span><span>${L('هنأكد طلبك ونجهزه للشحن', 'We confirm and ship your order')}</span></div>
            </li>
        </ol>
        ${waLink ? `<a href="${esc(waLink)}" target="_blank" rel="noopener" class="pay-btn-wa">${SVG.wa}<span>${status === 'review' ? L('عندك سؤال؟ كلمنا واتساب', 'Questions? WhatsApp us') : L('أو ابعت الإيصال على واتساب', 'Or send the receipt on WhatsApp')}</span></a>` : ''}
    </section>

    <p class="text-center text-xs text-stone-500">${L('تقدر ترجع للصفحة دي في أي وقت من رابط تتبع الطلب.', 'You can come back to this page any time from the tracking link.')}</p>
    ${summaryCard(false)}
    ${footerLinks()}`;

    const input = document.getElementById('receiptInput');
    if (input) input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; if (f) uploadReceipt(f); });
    startPolling();
}

async function uploadReceipt(file) {
    const err = document.getElementById('receiptError');
    const drop = document.getElementById('receiptDrop');
    const bar = document.getElementById('receiptProgress');
    err.classList.add('hidden');
    if (!file.type.startsWith('image/')) { err.textContent = L('اختار صورة (JPG أو PNG).', 'Please choose an image (JPG or PNG).'); err.classList.remove('hidden'); return; }
    if (file.size > 10 * 1024 * 1024) { err.textContent = L('الصورة أكبر من 10 ميجا.', 'Image is larger than 10MB.'); err.classList.remove('hidden'); return; }
    drop.classList.add('busy');
    bar.classList.remove('hidden');
    drop.querySelector('.pay-drop-title').textContent = L('جاري رفع الإيصال...', 'Uploading receipt...');
    const res = await submitPaymentReceipt(order.orderId, file, p => { bar.querySelector('i').style.width = p + '%'; });
    if (res.success) {
        order = { ...order, receiptUrl: res.receiptUrl, paymentStatus: 'review', receiptAt: new Date().toISOString() };
        renderPayment();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
        drop.classList.remove('busy');
        bar.classList.add('hidden');
        drop.querySelector('.pay-drop-title').textContent = L('ارفع صورة (سكرين شوت) الإيصال', 'Upload a screenshot of the receipt');
        err.innerHTML = `${L('معرفناش نرفع الإيصال. جرّب تاني، أو ابعته على واتساب من الزرار اللي تحت.', 'Upload failed. Try again, or send it on WhatsApp using the button below.')}`;
        err.classList.remove('hidden');
    }
}

// Refresh status in the background so "paid" appears without a reload
function startPolling() {
    stopPolling();
    pollTimer = setInterval(async () => {
        if (document.hidden) return;
        const remote = await getOrderStatus(order.orderId).catch(() => null);
        if (!remote) return;
        const before = paymentStatusOf(order);
        order = { ...order, ...remote };
        if (paymentStatusOf(order) !== before) render();
    }, 30000);
}
function stopPolling() { if (pollTimer) clearInterval(pollTimer); pollTimer = null; }

function render() {
    if (MANUAL_PAYMENTS.includes(order.paymentMethod)) renderPayment();
    else renderConfirmed(false);
}

// ------------------------------------------------------------------ boot
async function init() {
    const idParam = new URLSearchParams(location.search).get('orderId');
    let last = null;
    try { last = JSON.parse(localStorage.getItem('vora_lastOrder')); } catch { /* ignore */ }
    const id = idParam || last?.orderId;
    if (!id) {
        root.innerHTML = `<div class="pay-card text-center"><p class="text-stone-600">${typeof t === 'function' ? t('orderNotFoundHint') : ''}</p><a href="shop.html" class="pay-btn-primary mt-4">${L('تسوق الآن', 'Shop now')}</a></div>`;
        return;
    }
    const [s, remote] = await Promise.all([
        getSettingsFromFirestore().catch(() => null),
        getOrderStatus(id).catch(() => null)
    ]);
    settings = s || {};
    order = { ...(last && last.orderId === id ? last : {}), ...(remote || {}), orderId: id };
    if (!order.total && !remote && !(last && last.orderId === id)) {
        root.innerHTML = `<div class="pay-card text-center"><p class="text-stone-600">${typeof t === 'function' ? t('orderNotFound') : 'Order not found'}</p></div>`;
        return;
    }
    render();
}

document.addEventListener('langchange', () => { if (order) render(); });
init();
