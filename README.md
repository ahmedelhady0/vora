# VORA — luxury perfume store

Static HTML/JS site (Vercel) with Firebase Auth + Firestore, images on Cloudinary, and a Google Sheets copy via Apps Script.

## Admin panel — `/admin`

Dashboard, orders, products and store settings. You need to sign in with an admin account.

**Who counts as admin**
1. The owner UID that's hard-coded in `firestore.rules` and in `ADMIN_UIDS` (`sheets-service.js`).
2. Any account that has a document in the `admins` collection: in Firebase Console → Firestore → collection `admins` → Document ID = the account's UID → field `role` = `admin` (or `manager`).

If you sign in with an account that isn't an admin, the panel shows that account's UID so you can add it.

## Firestore rules — must be published

After any change to `firestore.rules`: Firebase Console → Firestore Database → **Rules** → paste the file's contents → **Publish**.
(or: `firebase deploy --only firestore:rules`)

What the rules do:
- `products`, `config`: anyone can read, only admins can write.
- `orders`: anyone can place an order, only admins can read/edit/delete.
- `orderStatus`: public order status without phone or address (used by the tracking page).
- `users`: each user owns their own document and can't change their own `role`.
- `admins`: can only be changed from the console (or by the owner).

## How data is saved
- Firestore is the only source of truth. The browser (localStorage) is just a cache for when there's no connection.
- No save is reported as successful unless Firestore actually accepted it, and any error shows up in the admin panel.
- Images are uploaded to Cloudinary and only their link is saved in the product. Firestore has a 1MB-per-document limit, so images must never be saved inside the product itself.
