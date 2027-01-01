import {
  collection,
  addDoc,
  onSnapshot,
  orderBy,
  query,
  limit,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { canUseFirestoreCloudStorage } from './firestoreFileStore';

const STORAGE_KEY = 'portfolio_activity_log_v1';
const EVENT_NAME = 'portfolio-activity-updated';
const CHANNEL_NAME = 'portfolio-activity-channel';
const COLLECTION_NAME = 'portfolio_activity';

function readLocalActivity() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalActivity(entries) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, 150)));
  } catch {
    // Ignore quota errors
  }
}

function broadcastUpdate() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ ts: Date.now() });
    ch.close();
  }
}

export async function logActivity({ type, action, target = '', detail = '', actor = 'nadhilarsy@gmail.com' }) {
  const entry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: type || 'system',
    action: action || 'Updated item',
    target,
    detail,
    actor,
    timestamp: new Date().toISOString()
  };

  const current = readLocalActivity();
  writeLocalActivity([entry, ...current]);
  broadcastUpdate();

  // Never block UI saves on cloud audit write; only push to Firestore when owner email is verified
  if (canUseFirestoreCloudStorage()) {
    addDoc(collection(db, COLLECTION_NAME), {
      ...entry,
      createdAt: serverTimestamp()
    }).catch(() => {
      // Local audit log remains intact
    });
  }
  return entry;
}

export function subscribeActivity(onUpdate) {
  let active = true;
  let localItems = readLocalActivity();
  let remoteItems = [];

  const emit = () => {
    if (!active) return;
    const byId = new Map();
    [...remoteItems, ...localItems].forEach((item) => {
      if (!byId.has(item.id)) byId.set(item.id, item);
    });
    const merged = Array.from(byId.values()).sort(
      (a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0)
    );
    onUpdate(merged.slice(0, 150));
  };

  emit();

  const onLocal = () => {
    localItems = readLocalActivity();
    emit();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener(EVENT_NAME, onLocal);
    window.addEventListener('storage', onLocal);
  }

  let channel = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = onLocal;
  }

  let unsubFirestore = null;
  if (db) {
    try {
      const q = query(collection(db, COLLECTION_NAME), orderBy('timestamp', 'desc'), limit(100));
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          remoteItems = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: data.id || d.id,
              ...data,
              timestamp: data.createdAt?.toDate?.()?.toISOString() || data.timestamp || new Date().toISOString()
            };
          });
          emit();
        },
        () => {
          // Firestore rules not yet open for activity read; local log continues cleanly
        }
      );
    } catch {
      // Ignore
    }
  }

  return () => {
    active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener(EVENT_NAME, onLocal);
      window.removeEventListener('storage', onLocal);
    }
    if (channel) channel.close();
    if (unsubFirestore) unsubFirestore();
  };
}
