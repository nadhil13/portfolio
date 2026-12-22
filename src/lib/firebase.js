import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAg6jR8q_Q7FK58Zq78MxNAUgTAp1kbCAQ',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'portfolio-comments-35ad8.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'portfolio-comments-35ad8',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'portfolio-comments-35ad8.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '189892092974',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:189892092974:web:e9e53f5b49c363aab0ebbf',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-F630K5D7L3'
};

let app = null;
let db = null;
let auth = null;
let storage = null;

try {
  app = initializeApp(firebaseConfig);
  db = getFirestore(app);
  auth = getAuth(app);
  storage = getStorage(app);
} catch (error) {
  console.error('Firebase initialization error:', error);
}

export { app, db, auth, storage };
export default app;
