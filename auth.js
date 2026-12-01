import { showMessage, hideMessage, usernameToEmail, auth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "./firebase-config.js";
import { getUserFromFirestore, registerUser } from "./sheets-service.js";

// Old versions kept plain-text passwords in the browser — remove them.
try { localStorage.removeItem('vora_users'); } catch (e) { /* ignore */ }

function toEmail(value) {
    return value.includes('@') ? value.toLowerCase() : usernameToEmail(value);
}

function saveSession(user, username, role) {
    localStorage.setItem('vora_user', JSON.stringify({ uid: user.uid, email: user.email, username, role: role || 'customer' }));
}

function authErrorMessage(e) {
    const code = e?.code || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)) return t('authInvalid');
    if (/email-already-in-use/.test(code)) return t('authExists');
    if (/weak-password/.test(code)) return t('authWeakPassword');
    if (/too-many-requests/.test(code)) return getLang() === 'ar' ? 'محاولات كثيرة، حاول بعد قليل.' : 'Too many attempts, try again later.';
    if (/network/.test(code)) return getLang() === 'ar' ? 'تحقق من اتصال الإنترنت.' : 'Check your internet connection.';
    return t('authInvalid');
}

window.signIn = async function() {
    const user = document.getElementById('username').value.trim();
    const pass = document.getElementById('password').value;
    if (!user || !pass) return showMessage(t('authFillFields'));
    try {
        const cred = await signInWithEmailAndPassword(auth, toEmail(user), pass);
        let profile = await getUserFromFirestore(cred.user.uid);
        if (!profile) {
            await registerUser({ uid: cred.user.uid, username: user, email: cred.user.email });
            profile = { role: 'customer' };
        }
        saveSession(cred.user, profile.username || user, profile.role);
        hideMessage();
        window.location.href = "home.html";
    } catch (e) {
        console.warn("Sign-in failed:", e);
        showMessage(authErrorMessage(e));
    }
};

window.signUp = async function() {
    const user = document.getElementById('username').value.trim();
    const pass = document.getElementById('password').value;
    if (!user || pass.length < 6) return showMessage(t('authWeakPassword'));
    try {
        const cred = await createUserWithEmailAndPassword(auth, toEmail(user), pass);
        await registerUser({ uid: cred.user.uid, username: user, email: cred.user.email });
        saveSession(cred.user, user, 'customer');
        showMessage(t('authCreated'));
        setTimeout(() => { hideMessage(); window.location.href = "home.html"; }, 1500);
    } catch (e) {
        console.warn("Sign-up failed:", e);
        showMessage(authErrorMessage(e));
    }
};

window.signOutUser = async function() {
    try { await signOut(auth); } catch (e) { /* ignore */ }
    localStorage.removeItem('vora_user');
    window.location.href = "login.html";
};

window.hideMessage = hideMessage;
