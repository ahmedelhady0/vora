// VORA service worker
// Pages, scripts and styles: network-first (always the latest deploy, cache only when offline).
// Images: cache-first. Admin, Firebase and APIs are never cached.
const CACHE_PREFIX = 'vora-';
const CACHE_VERSION = 'v3';
const STATIC_CACHE = CACHE_PREFIX + 'static-' + CACHE_VERSION;
const IMAGE_CACHE = CACHE_PREFIX + 'images-' + CACHE_VERSION;

const PRECACHE = [
    '/home.html', '/shop.html', '/product.html', '/styles.css', '/translations.js', '/icons.js'
];

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(STATIC_CACHE);
        await Promise.all(PRECACHE.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(n => n.startsWith(CACHE_PREFIX) && n !== STATIC_CACHE && n !== IMAGE_CACHE).map(n => caches.delete(n)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== location.origin) {
        if (request.destination === 'image' && /res\.cloudinary\.com$/.test(url.hostname)) event.respondWith(imageStrategy(request));
        return;
    }
    if (/\/admin(\.html|\.js|\.css)?$/.test(url.pathname) || url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

    if (request.destination === 'image') event.respondWith(imageStrategy(request));
    else event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
    const cache = await caches.open(STATIC_CACHE);
    try {
        const network = await fetch(request);
        if (network.ok && network.type === 'basic') cache.put(request, network.clone());
        return network;
    } catch {
        const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
        if (cached) return cached;
        if (request.mode === 'navigate') return (await cache.match('/home.html')) || Response.error();
        return Response.error();
    }
}

async function imageStrategy(request) {
    const cache = await caches.open(IMAGE_CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
        const network = await fetch(request);
        if (network.ok || network.type === 'opaque') cache.put(request, network.clone());
        return network;
    } catch {
        return new Response(
            '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 64 180"><rect fill="#fce8f0" width="64" height="180"/><path d="M22 18 L42 18 Q46 18 46 22 L50 50 Q52 70 52 90 L52 150 Q52 160 46 160 L18 160 Q12 160 12 150 L12 90 Q12 70 14 50 Z" fill="none" stroke="#f8c8dc" stroke-width="1.5"/></svg>',
            { headers: { 'Content-Type': 'image/svg+xml' } }
        );
    }
}
