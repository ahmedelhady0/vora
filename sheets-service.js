// sheets-service.js — VORA data layer (Firestore + Cloudinary + Apps Script mirror)
//
// Rules of this module:
//  * Firestore is the single source of truth. localStorage is only a read cache
//    used when the network is down — it is never treated as "saved".
//  * Every write either succeeds on the server or returns { success:false, error }.
//    Nothing is reported as saved unless Firestore accepted it.
import { db, auth, onAuthStateChanged } from "./firebase-config.js";
import {
    collection, getDocs, addDoc, updateDoc, deleteDoc, doc, setDoc, getDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const WEB_APP_URL = "https://script.google.com/macros/s/AKfycbzqpERKwbKumUlYM0CU4KAYOKrp8XXJ6c3v-Gvda1151eLN3zFnHU4--1jU1Mz1zPpPCw/exec";
const CLOUD_NAME = "mq2mwonc";
const CLOUD_UPLOAD_PRESET = "vora_shop";

// UIDs that the Firestore rules always treat as admin (keep in sync with firestore.rules)
export const ADMIN_UIDS = ['npZcgEF0SWPDJnrLvAlPOi8H8RQ2'];

const MAX_DOC_BYTES = 900 * 1024; // Firestore hard limit is 1 MiB per document

// ---------------------------------------------------------------- helpers
function readLS(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
}
function writeLS(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

function withTimeout(promise, ms, label = 'timeout') {
    return Promise.race([
        promise,
        new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(label), { code: 'deadline-exceeded' })), ms))
    ]);
}

/** Remove undefined values and private (_xxx) keys — Firestore rejects undefined. */
export function cleanData(value) {
    if (Array.isArray(value)) return value.map(cleanData).filter(v => v !== undefined);
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            if (v === undefined || k.startsWith('_') || typeof v === 'function') continue;
            out[k] = cleanData(v);
        }
        return out;
    }
    return value;
}

function byteSize(obj) {
    try { return new Blob([JSON.stringify(obj)]).size; } catch { return 0; }
}

/** Turns a Firebase/network error into a clear Arabic message. */
export function explainError(e) {
    const code = e?.code || '';
    const msg = e?.message || String(e || '');
    if (code === 'not-signed-in') return 'لازم تسجل دخول بحساب الأدمن الأول.';
    if (code === 'permission-denied' || /insufficient permissions/i.test(msg)) {
        const uid = auth.currentUser?.uid;
        return `قاعدة البيانات رفضت العملية (صلاحيات). الحساب الحالي ${uid ? `(UID: ${uid})` : ''} مش مسموح له بالكتابة في Firestore Rules.`;
    }
    if (code === 'invalid-argument' && /exceeds the maximum|too large|bytes/i.test(msg)) return 'حجم البيانات كبير جداً (غالباً صورة محفوظة جوه المنتج). ارفع الصورة من جديد.';
    if (code === 'doc-too-large') return msg;
    if (code === 'unavailable' || code === 'deadline-exceeded') return 'مفيش اتصال بقاعدة البيانات. اتأكد من الإنترنت وحاول تاني.';
    if (code === 'not-found') return 'العنصر ده مش موجود في قاعدة البيانات (ممكن يكون اتحذف).';
    if (code === 'upload-failed') return msg;
    return msg || 'حصل خطأ غير متوقع.';
}

function fail(e) {
    console.error('[VORA]', e);
    return { success: false, error: explainError(e), code: e?.code || 'unknown' };
}

function mirrorToSheet(payload) {
    // Fire-and-forget copy to the Google Sheet (Apps Script). Never blocks or fails a save.
    try {
        fetch(WEB_APP_URL, {
            method: 'POST', mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
        }).catch(() => {});
    } catch { /* ignore */ }
}

// ---------------------------------------------------------------- auth
let authResolved = false;
const authReady = new Promise(resolve => {
    onAuthStateChanged(auth, user => { authResolved = true; resolve(user); });
});

/** Resolves with the Firebase user once Firebase has restored the session (or null). */
export async function waitForAuth(ms = 6000) {
    if (authResolved) return auth.currentUser;
    try { return await withTimeout(authReady, ms); } catch { return auth.currentUser; }
}

async function requireAuth() {
    const user = await waitForAuth();
    if (!user) throw Object.assign(new Error('not signed in'), { code: 'not-signed-in' });
    return user;
}

/**
 * Returns { isAdmin, role, uid, email } for the signed-in Firebase user.
 * Admin = owner UID, or a document at /admins/{uid} (created from the Firebase console).
 */
export async function getAdminStatus() {
    const user = await waitForAuth();
    if (!user) return { isAdmin: false, signedIn: false };
    let role = ADMIN_UIDS.includes(user.uid) ? 'admin' : '';
    if (!role) {
        try {
            const snap = await getDoc(doc(db, 'admins', user.uid));
            if (snap.exists()) role = snap.data().role || 'admin';
        } catch { /* no access → not admin */ }
    }
    return { isAdmin: !!role, signedIn: true, role, uid: user.uid, email: user.email };
}

// ---------------------------------------------------------------- images
export function smartImage(url, width = 400) {
    if (!url || typeof url !== 'string') return "";
    if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
        return url.replace("/upload/", `/upload/w_${width},`);
    }
    if (url.includes("ibb.co") || url.includes("imgbb.com")) {
        return `https://res.cloudinary.com/${CLOUD_NAME}/image/fetch/f_auto,q_auto,w_${width}/${url}`;
    }
    return url;
}

function dataUrlToBlob(dataUrl) {
    const [head, body] = dataUrl.split(',');
    const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    const bin = atob(body);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
}

/** Shrinks big photos before upload (keeps PNG/SVG/GIF untouched). */
async function compressImage(file, maxSide = 1600, quality = 0.86) {
    try {
        if (!file || !/^image\/(jpeg|jpg|webp)$/i.test(file.type) || file.size < 400 * 1024) return file;
        const bmp = await createImageBitmap(file);
        const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bmp.width * scale);
        canvas.height = Math.round(bmp.height * scale);
        canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', quality));
        return blob && blob.size < file.size ? blob : file;
    } catch { return file; }
}

/**
 * Uploads an image (File/Blob or data: URL) to Cloudinary and returns its https URL.
 * onProgress(percent) is optional.
 */
export async function uploadImageToStorage(fileOrDataUrl, onProgress) {
    if (!fileOrDataUrl) return "";
    let file = typeof fileOrDataUrl === 'string' ? dataUrlToBlob(fileOrDataUrl) : fileOrDataUrl;
    file = await compressImage(file);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUD_UPLOAD_PRESET);
    formData.append("folder", "vora/products");
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);
        xhr.timeout = 90000;
        if (onProgress) xhr.upload.onprogress = ev => { if (ev.lengthComputable) onProgress(Math.round(ev.loaded / ev.total * 100)); };
        xhr.onload = () => {
            let result = {};
            try { result = JSON.parse(xhr.responseText); } catch { /* ignore */ }
            if (xhr.status >= 200 && xhr.status < 300 && result.secure_url) {
                resolve(result.secure_url.replace("/upload/", "/upload/f_auto,q_auto/"));
            } else {
                reject(Object.assign(new Error('فشل رفع الصورة: ' + (result.error?.message || `HTTP ${xhr.status}`)), { code: 'upload-failed' }));
            }
        };
        xhr.onerror = () => reject(Object.assign(new Error('فشل رفع الصورة: مشكلة في الاتصال بـ Cloudinary'), { code: 'upload-failed' }));
        xhr.ontimeout = () => reject(Object.assign(new Error('فشل رفع الصورة: الوقت انتهى'), { code: 'upload-failed' }));
        xhr.send(formData);
    });
}

/** Any image still stored inline as base64 gets uploaded so documents stay small. */
async function ensureRemoteImage(value) {
    if (typeof value === 'string' && value.startsWith('data:')) return uploadImageToStorage(value);
    if (typeof value === 'string' && value.startsWith('blob:')) return '';
    return value || '';
}

async function prepareProduct(product) {
    // Only touch fields that are present — partial updates (e.g. { active }) must not reset others.
    const p = { ...product };
    if ('image' in p) p.image = await ensureRemoteImage(p.image);
    if (Array.isArray(p.images)) p.images = (await Promise.all(p.images.map(ensureRemoteImage))).filter(Boolean);
    if (Array.isArray(p.variants)) {
        p.variants = await Promise.all(p.variants.map(async v => ({ ...v, image: await ensureRemoteImage(v.image) })));
    }
    if ('price' in p) p.price = Number(p.price) || 0;
    if ('stock' in p) p.stock = Number.isFinite(Number(p.stock)) ? Number(p.stock) : 0;
    const data = cleanData(p);
    delete data.id;
    const size = byteSize(data);
    if (size > MAX_DOC_BYTES) {
        throw Object.assign(new Error(`حجم بيانات المنتج ${Math.round(size / 1024)}KB أكبر من المسموح (1MB). قلل الوصف أو الصور.`), { code: 'doc-too-large' });
    }
    return data;
}

// ---------------------------------------------------------------- products
function normalizeProduct(p) {
    return { ...p, price: Number(p.price) || 0, stock: p.stock === '' || p.stock == null ? p.stock : Number(p.stock) };
}

async function fbGetProducts() {
    const qs = await withTimeout(getDocs(collection(db, "products")), 12000);
    const r = [];
    qs.forEach(d => r.push(normalizeProduct({ ...d.data(), id: d.id })));
    return r;
}

function cacheProducts(list) {
    // Cache without inline base64 images so the cache never blows the storage quota
    const slim = list.map(p => (typeof p.image === 'string' && p.image.startsWith('data:')) ? { ...p, image: '' } : p);
    if (!writeLS('vora_products', slim)) { try { localStorage.removeItem('vora_products'); } catch { /* ignore */ } }
}

let productsPromise = null;

/**
 * Loads products from Firestore (fresh on every page load).
 * Falls back to the last good cache only when the server can't be reached.
 * options.includeHidden — admin only; public pages never see hidden products.
 * options.fresh — bypass the per-page memo.
 */
export async function getProducts(options = {}) {
    const { includeHidden = false, fresh = false } = options;
    if (!productsPromise || fresh) {
        productsPromise = fbGetProducts().then(list => {
            cacheProducts(list);
            return { list, source: 'server' };
        }).catch(e => {
            console.warn('[VORA] Firestore products read failed, using cache:', e);
            productsPromise = null; // retry next call
            const cached = readLS('vora_products', null);
            if (Array.isArray(cached) && cached.length) return { list: cached.map(normalizeProduct), source: 'cache', error: e };
            const fallback = Array.isArray(window.__FALLBACK_PRODUCTS) ? window.__FALLBACK_PRODUCTS : [];
            return { list: fallback.map(normalizeProduct), source: 'fallback', error: e };
        });
    }
    const { list, source, error } = await productsPromise;
    getProducts.lastSource = source;
    getProducts.lastError = error || null;
    return includeHidden ? list.slice() : list.filter(p => p.active !== false);
}

/** Cached products for synchronous UI (search suggestions etc.). Never authoritative. */
export function getCachedProducts() {
    return (readLS('vora_products', []) || []).filter(p => p.active !== false);
}

export async function addProduct(product) {
    try {
        await requireAuth();
        const data = await prepareProduct({ ...product, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        if (data.active === undefined) data.active = true;
        const ref = await withTimeout(addDoc(collection(db, "products"), data), 20000);
        productsPromise = null;
        mirrorToSheet({ action: 'addProduct', ...data, id: ref.id });
        return { success: true, id: ref.id, product: { ...data, id: ref.id } };
    } catch (e) { return fail(e); }
}

export async function updateProduct(id, updated) {
    try {
        if (!id) throw Object.assign(new Error('missing id'), { code: 'not-found' });
        await requireAuth();
        const data = await prepareProduct({ ...updated, updatedAt: new Date().toISOString() });
        await withTimeout(setDoc(doc(db, "products", id), data, { merge: true }), 20000);
        productsPromise = null;
        mirrorToSheet({ action: 'updateProduct', id, ...data });
        return { success: true, id };
    } catch (e) { return fail(e); }
}

export async function deleteProduct(id) {
    try {
        await requireAuth();
        await withTimeout(deleteDoc(doc(db, "products", id)), 15000);
        productsPromise = null;
        const cached = readLS('vora_products', []);
        if (Array.isArray(cached)) writeLS('vora_products', cached.filter(p => p.id !== id));
        mirrorToSheet({ action: 'deleteProduct', id });
        return { success: true };
    } catch (e) { return fail(e); }
}

// ---------------------------------------------------------------- orders
function slimCart(items) {
    return (Array.isArray(items) ? items : []).map(i => cleanData({
        id: i.id ?? '', name: i.name ?? '', price: Number(i.price) || 0, qty: Number(i.qty) || 1,
        variantLabel: i.variantLabel || '', variantIndex: i.variantIndex ?? null,
        image: (typeof i.image === 'string' && i.image.startsWith('http')) ? i.image : ''
    }));
}

export const MANUAL_PAYMENTS = ['instapay', 'vodafone'];
/** awaiting → review (receipt uploaded) → paid | rejected.  Cash on delivery = 'cod'. */
export function paymentStatusOf(order) {
    if (!order) return 'cod';
    if (order.paymentStatus) return order.paymentStatus;
    return MANUAL_PAYMENTS.includes(order.paymentMethod) ? 'awaiting' : 'cod';
}

function publicStatusFrom(order) {
    return cleanData({
        orderId: order.orderId, status: order.status || 'قيد المراجعة', trackingId: order.trackingId || '',
        paymentMethod: order.paymentMethod || '', paymentStatus: paymentStatusOf(order),
        receiptUrl: order.receiptUrl || undefined, receiptAt: order.receiptAt || undefined,
        total: Number(order.total) || 0, items: order.items || '', itemDetails: order.itemDetails || '',
        orderDate: order.orderDate || new Date().toISOString(), customerName: (order.customerName || '').split(' ')[0] || '',
        updatedAt: new Date().toISOString()
    });
}

/**
 * Saves an order to Firestore. Returns { success:true, id } only if the server accepted it.
 * Also mirrors to the Google Sheet and keeps a copy in the customer's own browser for tracking.
 */
export async function placeOrder(orderData) {
    let cart = [];
    try { cart = typeof orderData.itemDetails === 'string' ? JSON.parse(orderData.itemDetails) : (orderData.itemDetails || orderData.cart || []); } catch { cart = []; }
    const items = slimCart(cart);
    const orderId = orderData.orderId || ('VORA-' + Date.now());
    const order = cleanData({
        ...orderData,
        action: undefined,
        orderId,
        itemDetails: JSON.stringify(items),
        // fields required by the Firestore rules
        cart: items,
        name: orderData.customerName || '',
        phone: orderData.customerPhone || '',
        address: orderData.customerAddress || '',
        status: orderData.status || 'قيد المراجعة',
        paymentStatus: MANUAL_PAYMENTS.includes(orderData.paymentMethod) ? 'awaiting' : 'cod',
        orderDate: orderData.orderDate || new Date().toISOString(),
        createdAt: new Date().toISOString()
    });

    // customer-side history (account / tracking pages)
    const local = readLS('vora_orders', []);
    writeLS('vora_orders', [...(Array.isArray(local) ? local.filter(o => o.orderId !== orderId) : []), order]);
    mirrorToSheet({ action: 'placeOrder', ...order, cart: undefined });

    if (!items.length) return { success: false, error: 'السلة فاضية' };
    try {
        await withTimeout(setDoc(doc(db, "orders", orderId), order), 15000);
    } catch (e) {
        // older rules may not allow choosing the id — try an auto id once
        if (e?.code !== 'permission-denied') return fail(e);
        try { await withTimeout(addDoc(collection(db, "orders"), order), 15000); }
        catch (e2) { return fail(e2); }
    }
    // public, no-PII status document used by the tracking + payment pages.
    // Awaited (briefly) so it exists before the customer is sent to the payment page.
    try { await withTimeout(setDoc(doc(db, 'orderStatus', orderId), publicStatusFrom(order)), 8000); }
    catch (e) { console.warn('[VORA] orderStatus not saved:', e?.code || e); }
    return { success: true, id: orderId };
}

/** Admin: every order, newest first. Throws a readable error on failure. */
export async function getOrders() {
    await requireAuth();
    try {
        const qs = await withTimeout(getDocs(collection(db, "orders")), 15000);
        const list = [];
        qs.forEach(d => list.push({ ...d.data(), id: d.id, orderId: d.data().orderId || d.id }));
        // Receipts are uploaded by customers to the public orderStatus doc — merge them in
        try {
            const st = await withTimeout(getDocs(collection(db, 'orderStatus')), 15000);
            const byId = {};
            st.forEach(d => { byId[d.id] = d.data(); });
            list.forEach(o => {
                const s = byId[o.orderId];
                if (!s) return;
                if (s.receiptUrl) { o.receiptUrl = s.receiptUrl; o.receiptAt = s.receiptAt || o.receiptAt; }
                if (s.paymentStatus) o.paymentStatus = s.paymentStatus;
            });
        } catch (e) { console.warn('[VORA] orderStatus merge skipped:', e?.code || e); }
        list.forEach(o => { o.paymentStatus = paymentStatusOf(o); });
        list.sort((a, b) => String(b.orderDate || b.createdAt || '').localeCompare(String(a.orderDate || a.createdAt || '')));
        return list;
    } catch (e) {
        throw Object.assign(new Error(explainError(e)), { code: e?.code });
    }
}

/** Admin: update fields of an order (by Firestore doc id) and its public status doc. */
export async function updateOrder(order, fields) {
    try {
        await requireAuth();
        const docId = order.id || order.orderId;
        await withTimeout(updateDoc(doc(db, "orders", docId), cleanData({ ...fields, updatedAt: new Date().toISOString() })), 15000);
        if (order.orderId) {
            setDoc(doc(db, 'orderStatus', order.orderId), publicStatusFrom({ ...order, ...fields }), { merge: true }).catch(() => {});
        }
        mirrorToSheet({ action: 'updateOrder', orderId: order.orderId, ...fields });
        return { success: true };
    } catch (e) { return fail(e); }
}

export async function deleteOrder(order) {
    try {
        await requireAuth();
        await withTimeout(deleteDoc(doc(db, "orders", order.id || order.orderId)), 15000);
        if (order.orderId) deleteDoc(doc(db, 'orderStatus', order.orderId)).catch(() => {});
        return { success: true };
    } catch (e) { return fail(e); }
}

/** Kept for older callers. */
export async function findAndUpdateOrder(orderId, field, value) {
    try {
        const orders = await getOrders();
        const o = orders.find(x => x.orderId === orderId || x.id === orderId);
        if (o) return updateOrder(o, { [field]: value });
    } catch (e) { return fail(e); }
    return { success: false, error: 'not found' };
}

/**
 * Customer: upload a payment receipt (InstaPay / Vodafone Cash screenshot) for an order.
 * Saved on the public orderStatus doc; the admin sees it and confirms or rejects.
 */
export async function submitPaymentReceipt(orderId, file, onProgress) {
    try {
        if (!orderId || !file) throw Object.assign(new Error('بيانات ناقصة'), { code: 'invalid-argument' });
        const receiptUrl = await uploadImageToStorage(file, onProgress);
        const fields = { receiptUrl, receiptAt: new Date().toISOString(), paymentStatus: 'review', updatedAt: new Date().toISOString() };
        const ref = doc(db, 'orderStatus', orderId);
        try {
            await withTimeout(updateDoc(ref, fields), 15000);
        } catch (e) {
            if (e?.code !== 'not-found') throw e;
            // status doc was never created (e.g. connection dropped at checkout) — create it from this browser's copy, then attach
            const local = (readLS('vora_orders', []) || []).find(o => o.orderId === orderId) || readLS('vora_lastOrder', null);
            if (!local || local.orderId !== orderId) throw e;
            await withTimeout(setDoc(ref, publicStatusFrom({ ...local, paymentStatus: undefined })), 15000);
            await withTimeout(updateDoc(ref, fields), 15000);
        }
        const local = readLS('vora_orders', []);
        if (Array.isArray(local)) writeLS('vora_orders', local.map(o => o.orderId === orderId ? { ...o, ...fields } : o));
        const last = readLS('vora_lastOrder', null);
        if (last && last.orderId === orderId) writeLS('vora_lastOrder', { ...last, ...fields });
        mirrorToSheet({ action: 'paymentReceipt', orderId, receiptUrl });
        return { success: true, receiptUrl };
    } catch (e) { return fail(e); }
}

/** Public: status of one order for the tracking page. */
export async function getOrderStatus(orderId) {
    if (!orderId) return null;
    try {
        const snap = await withTimeout(getDoc(doc(db, 'orderStatus', orderId)), 10000);
        if (snap.exists()) return snap.data();
    } catch { /* ignore */ }
    const local = readLS('vora_orders', []);
    return (Array.isArray(local) ? local : []).find(o => o.orderId === orderId) || null;
}

// ---------------------------------------------------------------- users
export async function registerUser(userData) {
    try {
        if (!userData.uid) return { success: false, error: 'missing uid' };
        // Never store passwords and never let the client pick its own role.
        await setDoc(doc(db, "users", userData.uid), {
            uid: userData.uid,
            username: (userData.username || '').toLowerCase(),
            role: 'customer',
            email: userData.email || '',
            createdAt: new Date().toISOString()
        });
        return { success: true };
    } catch (e) { return fail(e); }
}

export async function getUserFromFirestore(uidOrUsername) {
    if (!uidOrUsername) return null;
    try {
        const snap = await getDoc(doc(db, "users", uidOrUsername));
        if (snap.exists()) return { id: snap.id, ...snap.data() };
    } catch { /* ignore */ }
    return null;
}

// ---------------------------------------------------------------- settings
function cacheSettings(s) {
    if (!s) return;
    writeLS('vora_settings', s);
    if (s.shipping && Object.keys(s.shipping).length) writeLS('vora_shipping', s.shipping);
    if (Array.isArray(s.codGovernorates)) writeLS('vora_cod_governorates', s.codGovernorates);
}

let settingsPromise = null;
export async function getSettingsFromFirestore(options = {}) {
    if (!settingsPromise || options.fresh) {
        settingsPromise = withTimeout(getDoc(doc(db, "config", "settings")), 10000).then(snap => {
            if (snap.exists()) { const s = snap.data(); cacheSettings(s); return s; }
            return readLS('vora_settings', null) || window.__FALLBACK_SETTINGS || null;
        }).catch(() => {
            settingsPromise = null;
            return readLS('vora_settings', null) || window.__FALLBACK_SETTINGS || null;
        });
    }
    return settingsPromise;
}

export async function saveSettingsToFirestore(settings) {
    try {
        await requireAuth();
        const data = cleanData({ ...settings, updatedAt: new Date().toISOString() });
        const size = byteSize(data);
        if (size > MAX_DOC_BYTES) throw Object.assign(new Error(`حجم الإعدادات ${Math.round(size / 1024)}KB أكبر من المسموح.`), { code: 'doc-too-large' });
        await withTimeout(setDoc(doc(db, "config", "settings"), data), 15000);
        cacheSettings(data);
        settingsPromise = null;
        return { success: true };
    } catch (e) { return fail(e); }
}
