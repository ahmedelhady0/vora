import Icon from './icons.js';
import { placeOrder, getSettingsFromFirestore } from "./sheets-service.js";
import { escapeHTML } from "./security-utils.js";
import { showMessage, hideMessage } from "./firebase-config.js";

const DEFAULT_SHIPPING = {
    "القاهرة": 50, "الجيزة": 50, "الإسكندرية": 70, "الدقهلية": 80,
    "الشرقية": 80, "القليوبية": 60, "كفر الشيخ": 80, "الغربية": 80,
    "المنوفية": 80, "البحيرة": 80, "الإسماعيلية": 90, "السويس": 90,
    "بني سويف": 100, "الفيوم": 100, "المنيا": 120, "أسيوط": 130,
    "سوهاج": 130, "قنا": 140, "الأقصر": 150, "أسوان": 160,
    "البحر الأحمر": 150, "الوادي الجديد": 200, "مطروح": 150,
    "شمال سيناء": 180, "جنوب سيناء": 180, "دمياط": 80, "بورسعيد": 90
};

let stripe, elements, cardElement;

async function initStripe() {
    // Card payments are disabled; never let a Stripe load failure break checkout.
    if (typeof Stripe === 'undefined' || !document.getElementById('card-element')) return;
    stripe = Stripe('pk_test_4eC39HqLyjWDarhtT1ZIdwO7');
    elements = stripe.elements();
    cardElement = elements.create('card', {
        style: {
            base: { fontFamily: 'Alexandria, sans-serif', fontSize: '16px', color: '#424770', '::placeholder': { color: '#aab7c4' } },
            invalid: { color: '#fa755a', iconColor: '#fa755a' }
        }
    });
    cardElement.mount('#card-element');
    cardElement.addEventListener('change', function(event) {
        const displayError = document.getElementById('card-errors');
        displayError.textContent = event.error ? event.error.message : '';
    });
}

document.addEventListener("DOMContentLoaded", async () => {
    loadCartItems();
    await loadSettingsFromCloud();
    try { initStripe(); } catch (e) { console.warn('Stripe unavailable:', e); }
    loadCartItems();
    setupPaymentMethodListeners();
    loadInstapayInfo();
});

async function loadSettingsFromCloud() {
    try {
        const cloud = await getSettingsFromFirestore();
        if (cloud) localStorage.setItem('vora_settings', JSON.stringify(cloud));
    } catch (e) { /* stay with local */ }
}

function loadCartItems() {
    const cart = JSON.parse(localStorage.getItem('vora_cart')) || [];
    const orderItems = document.getElementById('orderItems');
    const sidebarItems = document.getElementById('sidebarItems');
    const itemCount = document.getElementById('itemCount');
    orderItems.innerHTML = '';
    sidebarItems.innerHTML = '';
    let total = 0;
    let itemsCount = 0;
    if (cart.length === 0) {
        orderItems.innerHTML = '<p class="text-stone-500 py-4">السلة فارغة</p>';
        updateTotals(0, 0);
        return;
    }
    cart.forEach(item => {
        const itemTotal = item.price * item.qty;
        total += itemTotal;
        itemsCount += item.qty;
        const itemDiv = document.createElement('div');
        itemDiv.className = 'flex justify-between items-center py-2 border-b border-stone-100 last:border-0';
        const displayName = item.variantLabel ? `${escapeHTML(item.name)} (${escapeHTML(item.variantLabel)})` : escapeHTML(item.name);
        itemDiv.innerHTML = `<div><p class="font-semibold text-stone-900">${displayName}</p><p class="text-sm text-stone-500">${item.qty} × ${item.price} ${t('currency')}</p></div><p class="font-bold text-amber-600">${itemTotal} ${t('currency')}</p>`;
        orderItems.appendChild(itemDiv);
        const sidebarDiv = document.createElement('div');
        sidebarDiv.className = 'flex justify-between text-sm py-2 border-b border-stone-100 last:border-0';
        sidebarDiv.innerHTML = `<span class="text-stone-600">${displayName} ×${item.qty}</span><span class="font-semibold text-stone-900">${itemTotal} ${t('currency')}</span>`;
        sidebarItems.appendChild(sidebarDiv);
    });
    itemCount.textContent = itemsCount;
    if (appliedDiscount > 0) {
        updateTotalsWithDiscount();
    } else {
        const gov = document.getElementById('governorate')?.value;
        const rates = getShippingRates();
        updateTotals(total, gov && rates[gov] ? rates[gov] : 0);
    }
}

function getShippingRates() {
    // Admin-configured rates come from the cloud settings (cached by sheets-service).
    try {
        const s = JSON.parse(localStorage.getItem('vora_settings')) || {};
        if (s.shipping && Object.keys(s.shipping).length) return { ...DEFAULT_SHIPPING, ...s.shipping };
        return JSON.parse(localStorage.getItem('vora_shipping')) || DEFAULT_SHIPPING;
    } catch { return DEFAULT_SHIPPING; }
}

function getCodGovernorates() {
    try {
        const s = JSON.parse(localStorage.getItem('vora_settings')) || {};
        if (Array.isArray(s.codGovernorates)) return s.codGovernorates;
    } catch { /* ignore */ }
    return null; // not configured → allow everywhere
}

window.updateShipping = function() {
    const gov = document.getElementById('governorate').value;
    const subtotal = parseFloat(localStorage.getItem('vora_cart_total') || 0);
    const rates = getShippingRates();
    const shipping = gov && rates[gov] ? rates[gov] : 0;
    if (appliedDiscount > 0) {
        updateTotalsWithDiscount();
    } else {
        updateTotals(subtotal, shipping);
    }
};

function updateTotals(subtotal, shipping) {
    const total = subtotal + shipping;
    document.getElementById('subtotal').textContent = `${subtotal} ${t('currency')}`;
    document.getElementById('shippingCost').innerHTML = shipping > 0 ? `${shipping} ${t('currency')}` : shipping === 0 && document.getElementById('governorate').value ? `${t('cartFree')} ${Icon.check()}` : `${t('checkoutGovernorate')}`;
    document.getElementById('total').textContent = `${total} ${t('currency')}`;
    document.getElementById('sidebarTotal').textContent = `${total} ${t('currency')}`;
    localStorage.setItem('vora_checkout_total', total);
    localStorage.setItem('vora_cart_total', subtotal);
}

function loadInstapayInfo() {
    // Explain the payment flow up-front: the full transfer details come on the next page
    const ar = getLang() === 'ar';
    const settings = JSON.parse(localStorage.getItem('vora_settings')) || {};
    const box = document.getElementById('instapayContainer');
    if (!box) return;
    const steps = ar
        ? ['اضغط "تأكيد الطلب" تحت', 'هتظهرلك صفحة فيها المبلغ وزرار يفتح InstaPay على حسابنا مباشرة', 'حوّل وارفع سكرين شوت الإيصال — وإحنا نأكد طلبك']
        : ['Tap "Confirm order" below', 'You\'ll get a page with the amount and a button that opens InstaPay on our account', 'Transfer, upload a screenshot of the receipt — we confirm your order'];
    box.className = 'hidden p-4 rounded-lg border';
    box.style.background = 'var(--bg-warm)';
    box.style.borderColor = 'var(--border)';
    box.innerHTML = `
        <p class="font-bold text-stone-900 mb-2 text-sm">${ar ? 'إزاي الدفع بـ InstaPay؟' : 'How InstaPay payment works'}</p>
        <ol class="space-y-1.5 text-sm text-stone-700">${steps.map((s, i) => `<li class="flex gap-2"><span class="w-5 h-5 rounded-full text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0" style="background:var(--primary)">${i + 1}</span><span>${s}</span></li>`).join('')}</ol>
        ${settings.instaName || settings.instaNumber ? `<p class="text-xs text-stone-500 mt-3">${ar ? 'الحساب' : 'Account'}: <b dir="ltr">${escapeHTML(settings.instaName || '')} ${escapeHTML(settings.instaNumber || '')}</b></p>` : ''}`;
    if (!document.querySelector('input[name="paymentMethod"][value="instapay"]')?.checked) box.classList.add('hidden');
    else box.classList.remove('hidden');
    const vfNote = document.querySelector('#vodafoneContainer [data-i18n="checkoutVodafoneNote"]');
    if (vfNote) {
        vfNote.removeAttribute('data-i18n');
        vfNote.textContent = ar
            ? 'اكتب رقم المحفظة اللي هتحوّل منه. بعد تأكيد الطلب هيظهرلك رقمنا والمبلغ، وترفع صورة الإيصال.'
            : 'Enter the wallet number you\'ll pay from. After confirming you\'ll see our number and the amount, then upload the receipt.';
    }
}

let appliedDiscount = 0;

window.applyCoupon = function() {
    const code = document.getElementById('couponCode').value.trim().toUpperCase();
    const msg = document.getElementById('couponMessage');
    const settings = JSON.parse(localStorage.getItem('vora_settings')) || {};
    const coupons = settings.coupons || {};
    if (!code) {
        msg.className = 'text-xs mt-1 text-red-600';
        msg.textContent = t('checkoutDiscountPrompt');
        msg.classList.remove('hidden');
        return;
    }
    if (coupons[code]) {
        appliedDiscount = parseFloat(coupons[code]) || 0;
        msg.className = 'text-xs mt-1 text-green-600';
        msg.textContent = `${Icon.check()} ${t('checkoutCouponApplied').replace('{discount}', appliedDiscount)}`;
        msg.classList.remove('hidden');
        document.getElementById('discountRow').style.display = 'flex';
        updateTotalsWithDiscount();
    } else {
        appliedDiscount = 0;
        msg.className = 'text-xs mt-1 text-red-600';
        msg.textContent = `❌ ${t('checkoutCouponInvalid')}`;
        msg.classList.remove('hidden');
        document.getElementById('discountRow').style.display = 'none';
        updateTotalsWithDiscount();
    }
};

function updateTotalsWithDiscount() {
    const cart = JSON.parse(localStorage.getItem('vora_cart')) || [];
    const subtotal = cart.reduce((s, i) => s + (i.price * i.qty), 0);
    const gov = document.getElementById('governorate').value;
    const rates = getShippingRates();
    const shipping = gov && rates[gov] ? rates[gov] : 0;
    const discount = subtotal * (appliedDiscount / 100);
    const total = subtotal + shipping - discount;
    document.getElementById('subtotal').textContent = `${subtotal} ${t('currency')}`;
    document.getElementById('shippingCost').innerHTML = shipping > 0 ? `${shipping} ${t('currency')}` : shipping === 0 && gov ? `${t('cartFree')} ${Icon.check()}` : `${t('checkoutGovernorate')}`;
    document.getElementById('discountAmount').textContent = `-${Math.round(discount)} ${t('currency')}`;
    document.getElementById('total').textContent = `${Math.round(total)} ${t('currency')}`;
    document.getElementById('sidebarTotal').textContent = `${Math.round(total)} ${t('currency')}`;
    localStorage.setItem('vora_checkout_total', Math.round(total));
    localStorage.setItem('vora_cart_total', subtotal);
}

function updateSubmitLabel() {
    const m = document.querySelector('input[name="paymentMethod"]:checked')?.value;
    const btn = document.getElementById('submitBtn');
    if (!btn) return;
    if (!btn.dataset.defaultHtml) btn.dataset.defaultHtml = btn.innerHTML;
    if (m === 'instapay' || m === 'vodafone') {
        btn.textContent = getLang() === 'ar' ? 'تأكيد الطلب والانتقال للدفع ←' : 'Confirm & continue to payment →';
    } else {
        btn.innerHTML = btn.dataset.defaultHtml;
    }
}

function setupPaymentMethodListeners() {
    document.querySelectorAll('input[name="paymentMethod"]').forEach(radio => {
        radio.addEventListener('change', updateSubmitLabel);
        radio.addEventListener('change', function() {
            document.getElementById('cardContainer').classList.toggle('hidden', this.value !== 'card');
            document.getElementById('vodafoneContainer').classList.toggle('hidden', this.value !== 'vodafone');
            document.getElementById('instapayContainer').classList.toggle('hidden', this.value !== 'instapay');
        });
    });
}

window.submitOrder = async function() {
    const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked').value;
    if (!validateForm()) { showMessage('⚠️ يرجى ملء جميع الحقول بشكل صحيح'); return; }
    showLoading(true, 'جاري معالجة طلبك...');
    try {
        const gov = document.getElementById('governorate').value;
        const rates = getShippingRates();
        const shippingCost = rates[gov] || 0;
        const cart = JSON.parse(localStorage.getItem('vora_cart')) || [];
        if (!cart.length) { showMessage(t('cartEmpty')); showLoading(false); return; }
        const codGovs = getCodGovernorates();
        if (paymentMethod === 'cod' && codGovs && codGovs.length && !codGovs.includes(gov)) {
            showMessage(getLang() === 'ar' ? '⚠️ الدفع عند الاستلام غير متاح في هذه المحافظة. اختر InstaPay أو فودافون كاش.' : '⚠️ Cash on delivery is not available in this governorate. Please choose InstaPay or Vodafone Cash.');
            showLoading(false);
            return;
        }
        const subtotal = cart.reduce((s, i) => s + (i.price * i.qty), 0);
        const discountAmount = subtotal * (appliedDiscount / 100);
        const total = subtotal + shippingCost - discountAmount;
        const orderData = {
            customerName: document.getElementById('customerName').value,
            customerPhone: document.getElementById('customerPhone').value,
            customerAddress: document.getElementById('customerAddress').value,
            governorate: gov,
            paymentMethod: paymentMethod,
            items: cart.map(i => `${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''} (${i.qty})`).join(' + '),
            itemDetails: JSON.stringify(cart),
            total: Math.round(total),
            shippingCost: shippingCost,
            subtotal: subtotal,
            discount: appliedDiscount > 0 ? `${appliedDiscount}%` : '',
            orderDate: new Date().toISOString(),
            date: new Date().toLocaleString(getLang() === 'ar' ? 'ar-EG' : 'en-US'),
            status: 'قيد المراجعة',
            userEmail: document.getElementById('customerEmail').value.trim()
        };
        if (paymentMethod === 'card') {
            showMessage(t('checkoutCardNotAvailable'));
            showLoading(false);
            return;
        } else if (paymentMethod === 'vodafone') {
            const vf = document.getElementById('vodafoneNumber').value;
            if (!vf || vf.length < 11) { showMessage(t('checkoutInvalidVodafone')); showLoading(false); return; }
            orderData.vodafoneNumber = vf;
        }
        orderData.orderId = 'VORA-' + Date.now();
        localStorage.setItem('vora_lastOrder', JSON.stringify(orderData));
        // Save address for account page
        const addrEntry = { name: document.getElementById('customerName').value, phone: document.getElementById('customerPhone').value, address: document.getElementById('customerAddress').value, governorate: document.getElementById('governorate').value };
        let addresses = JSON.parse(localStorage.getItem('vora_addresses')) || [];
        const addrExists = addresses.find(a => a.name === addrEntry.name && a.phone === addrEntry.phone);
        if (!addrExists) addresses.push(addrEntry);
        localStorage.setItem('vora_addresses', JSON.stringify(addresses));
        const saved = await submitOrderToSheet(orderData);
        if (!saved) {
            showMessage(t('checkoutLocalOnly').replace('{orderId}', orderData.orderId));
            showLoading(false);
            return;
        }
        localStorage.removeItem('vora_cart');
        const next = `confirmation.html?orderId=${encodeURIComponent(orderData.orderId)}`;
        if (paymentMethod === 'instapay' || paymentMethod === 'vodafone') {
            window.location.href = next; // straight to the payment page
        } else {
            showMessage(`✅ ${t('checkoutSuccess')}`);
            setTimeout(() => { window.location.href = next; }, 1200);
        }
    } catch (error) {
        console.error('Error:', error);
        showMessage(`❌ ${t('checkoutError')}`);
    } finally { showLoading(false); }
};

async function submitOrderToSheet(orderData) {
    try {
        const result = await placeOrder({
            ...orderData,
            action: 'placeOrder'
        });
        return !!(result && result.success);
    } catch (e) {
        console.error('Order save failed:', e);
        return false;
    }
}

function validateForm() {
    const name = document.getElementById('customerName').value.trim();
    const phone = document.getElementById('customerPhone').value.trim();
    const email = document.getElementById('customerEmail').value.trim();
    const address = document.getElementById('customerAddress').value.trim();
    const governorate = document.getElementById('governorate').value;
    const errors = [];
    if (!name) errors.push(t('checkoutName'));
    if (!phone) errors.push(t('checkoutPhone'));
    if (!email) errors.push(t('checkoutEmail'));
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showMessage(t('checkoutEmailInvalid')); return false; }
    if (!address) errors.push(t('checkoutAddress'));
    if (!governorate) errors.push(t('checkoutGovernorate'));
    if (errors.length > 0) { showMessage(t('checkoutRequiredFields')); return false; }
    if (!/^01[0-2][0-9]{8}$/.test(phone)) { showMessage(t('checkoutPhoneInvalid')); return false; }
    return true;
}

function showLoading(show, text = t('checkoutProcessing')) {
    const loadingBox = document.getElementById('loadingBox');
    const loadingText = document.getElementById('loadingText');
    if (show) { loadingText.textContent = text; loadingBox.classList.remove('hidden'); document.getElementById('submitBtn').disabled = true; }
    else { loadingBox.classList.add('hidden'); document.getElementById('submitBtn').disabled = false; }
}

window.showMessage = showMessage;
window.hideMessage = function() { hideMessage(); };

document.addEventListener('change', function(e) {
    if (e.target.id === 'governorate') updateShipping();
});
