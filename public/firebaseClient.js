// Firebase Client Auth (Google, Facebook, Apple) & Firestore Preferences Sync (CDN ESM v11.4.0)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  FacebookAuthProvider,
  OAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

let app = null;
let auth = null;
let db = null;
let firebaseConfig = null;
let initialized = false;
let initPromise = null;

function handleFirestoreError(error, operationType, path) {
  const user = auth?.currentUser || null;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid || null,
      email: user?.email || null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId || null,
      providerInfo: (user?.providerData || []).map((p) => ({
        providerId: p.providerId,
        email: p.email
      }))
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

async function initFirebase() {
  if (initialized) return { app, auth, db, config: firebaseConfig };
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const resp = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
    if (!resp.ok) {
      throw new Error('Không tìm thấy cấu hình Firebase.');
    }
    firebaseConfig = await resp.json();
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
    initialized = true;

    testConnection();

    onAuthStateChanged(auth, (fbUser) => {
      window.__firebaseCurrentUser = fbUser || null;
    });

    return { app, auth, db, config: firebaseConfig };
  })();

  return initPromise;
}

function buildProvider(providerKey) {
  const key = String(providerKey || '').toLowerCase();
  if (key === 'google') {
    const p = new GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    return p;
  }
  if (key === 'facebook') {
    const p = new FacebookAuthProvider();
    p.addScope('email');
    p.addScope('public_profile');
    return p;
  }
  if (key === 'apple') {
    const p = new OAuthProvider('apple.com');
    p.addScope('email');
    p.addScope('name');
    return p;
  }
  throw new Error('Nhà cung cấp Firebase không được hỗ trợ.');
}

async function syncUserProfileToFirestore(fbUser, providerKey, prefs = {}) {
  if (!fbUser || !db) return;
  const uid = fbUser.uid;
  const profilePath = `userProfiles/${uid}`;
  const privatePath = `userProfiles/${uid}/private/account`;

  const uiTheme = ['liquid', 'win98'].includes(prefs.uiTheme) ? prefs.uiTheme : 'liquid';
  const pieceTheme = ['staunton', 'royal_gold', 'neon_glass', 'retro_98', 'wood_carved', 'minimal_neo'].includes(prefs.pieceTheme)
    ? prefs.pieceTheme
    : 'staunton';
  const boardTheme = ['ocean', 'wood', 'emerald'].includes(prefs.boardTheme) ? prefs.boardTheme : 'ocean';
  const nationality = /^[A-Z]{2,3}$/.test(String(prefs.nationality || '')) ? String(prefs.nationality) : 'VN';
  const displayName = String(fbUser.displayName || fbUser.email?.split('@')[0] || 'Player98').slice(0, 64);

  try {
    const profileRef = doc(db, 'userProfiles', uid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid,
        displayName,
        provider: providerKey,
        uiTheme,
        pieceTheme,
        boardTheme,
        nationality,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(profileRef, {
        displayName,
        uiTheme,
        pieceTheme,
        boardTheme,
        nationality,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }

  // Sync owner-only private PII record
  try {
    const privRef = doc(db, 'userProfiles', uid, 'private', 'account');
    const privSnap = await getDoc(privRef);
    const safeEmail = String(fbUser.email || '').slice(0, 254);
    if (!privSnap.exists()) {
      await setDoc(privRef, {
        uid,
        email: safeEmail,
        provider: providerKey,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(privRef, {
        email: safeEmail,
        provider: providerKey,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }
}

async function updatePreferencesInFirestore(prefs = {}) {
  try {
    await initFirebase();
    const fbUser = auth?.currentUser;
    if (!fbUser || !db) return;
    const uid = fbUser.uid;
    const profileRef = doc(db, 'userProfiles', uid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) return;
    const patch = { updatedAt: serverTimestamp() };
    if (['liquid', 'win98'].includes(prefs.uiTheme)) patch.uiTheme = prefs.uiTheme;
    if (['staunton', 'royal_gold', 'neon_glass', 'retro_98', 'wood_carved', 'minimal_neo'].includes(prefs.pieceTheme)) patch.pieceTheme = prefs.pieceTheme;
    if (['ocean', 'wood', 'emerald'].includes(prefs.boardTheme)) patch.boardTheme = prefs.boardTheme;
    if (/^[A-Z]{2,3}$/.test(String(prefs.nationality || ''))) patch.nationality = String(prefs.nationality);
    await updateDoc(profileRef, patch);
  } catch (err) {
    console.warn('Firestore preference sync skipped:', err?.message || err);
  }
}

async function signInWithProvider(providerKey, remember = true) {
  await initFirebase();
  const provider = buildProvider(providerKey);
  const result = await signInWithPopup(auth, provider);
  const fbUser = result.user;
  const idToken = await fbUser.getIdToken();

  // Persist preferences & profile in Firestore (best-effort so auth still proceeds)
  try {
    await syncUserProfileToFirestore(fbUser, providerKey, {
      uiTheme: localStorage.getItem('chess98_ui_theme') || 'liquid',
      pieceTheme: localStorage.getItem('chess98_piece_theme') || 'staunton',
      boardTheme: localStorage.getItem('chess98_board_theme') || 'ocean'
    });
  } catch (fsErr) {
    console.warn('Firestore profile sync warning:', fsErr?.message || fsErr);
  }

  // Exchange verified Firebase ID Token for Chess98 server session
  const resp = await fetch('/api/auth/firebase', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify({
      provider: providerKey,
      remember: Boolean(remember),
      displayName: fbUser.displayName || '',
      email: fbUser.email || ''
    })
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Không thể xác thực phiên Firebase với máy chủ.');
  }
  return data;
}

async function signOutFirebase() {
  try {
    if (auth && auth.currentUser) {
      await signOut(auth);
    }
  } catch {}
}

window.Chess98Firebase = {
  initFirebase,
  signInWithProvider,
  updatePreferencesInFirestore,
  signOutFirebase,
  getConfig: () => firebaseConfig
};

// Warm up Firebase connection on page load
initFirebase().catch((e) => console.warn('Firebase init note:', e?.message || e));
