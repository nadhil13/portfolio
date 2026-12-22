import {
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { logActivity } from './activityService';

const COLLECTION_NAME = 'inquiries';
const STORAGE_KEY = 'portfolio_inquiries_cache_v1';
const RATE_LIMIT_KEY = 'portfolio_inquiry_last_sent_v1';
const EVENT_NAME = 'portfolio-inquiries-updated';
const CHANNEL_NAME = 'portfolio-inquiries-channel';

function readLocalInquiries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalInquiries(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota issues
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

export function checkInquiryRateLimit(cooldownSeconds = 20) {
  try {
    const last = Number(localStorage.getItem(RATE_LIMIT_KEY) || '0');
    const elapsedSec = Math.floor((Date.now() - last) / 1000);
    if (last > 0 && elapsedSec < cooldownSeconds) {
      return { allowed: false, waitSeconds: cooldownSeconds - elapsedSec };
    }
  } catch {
    // Ignore storage restriction
  }
  return { allowed: true, waitSeconds: 0 };
}

export async function submitInquiry(payload) {
  // Honeypot anti-spam trap: silently accept without storing
  if (payload.honeypot && String(payload.honeypot).trim().length > 0) {
    return { ok: true, id: `honeypot-${Date.now()}`, savedToFirestore: false, blocked: true };
  }

  const rate = checkInquiryRateLimit(15);
  if (!rate.allowed) {
    throw new Error(`Please wait ${rate.waitSeconds} seconds before sending another message.`);
  }

  const record = {
    id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: String(payload.name || '').trim(),
    email: String(payload.email || '').trim(),
    organization: String(payload.organization || '').trim(),
    role: String(payload.role || '').trim(),
    opportunityType: String(payload.opportunityType || 'Internship'),
    focusArea: String(payload.focusArea || 'Software Engineering'),
    workMode: String(payload.workMode || 'Hybrid'),
    timeline: String(payload.timeline || '2027'),
    subject: String(payload.subject || '').trim(),
    message: String(payload.message || '').trim(),
    status: 'unread',
    archived: false,
    source: payload.source || 'lets-build',
    createdAt: new Date().toISOString()
  };

  let savedToFirestore = false;
  if (db) {
    try {
      const ref = await addDoc(collection(db, COLLECTION_NAME), {
        ...record,
        serverCreatedAt: serverTimestamp()
      });
      record.id = ref.id;
      record.firestoreId = ref.id;
      savedToFirestore = true;
    } catch {
      savedToFirestore = false;
    }
  }

  const existing = readLocalInquiries();
  writeLocalInquiries([record, ...existing.filter((item) => item.id !== record.id)]);
  try {
    localStorage.setItem(RATE_LIMIT_KEY, String(Date.now()));
  } catch {
    // Ignore
  }
  broadcastUpdate();

  await logActivity({
    type: 'inquiry',
    action: 'New inquiry received',
    target: `${record.name} (${record.opportunityType})`,
    detail: `${record.focusArea} · ${record.workMode} · ${record.timeline}`,
    actor: record.email
  });

  return { ok: true, id: record.id, record, savedToFirestore };
}

export function subscribeInquiries(onUpdate) {
  let active = true;
  let localItems = readLocalInquiries();
  let remoteItems = [];

  const emit = () => {
    if (!active) return;
    const map = new Map();
    remoteItems.forEach((item) => map.set(item.id, item));
    localItems.forEach((item) => {
      if (!map.has(item.id)) map.set(item.id, item);
    });
    const sorted = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    );
    onUpdate(sorted);
  };

  emit();

  const onLocal = () => {
    localItems = readLocalInquiries();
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
      const q = query(collection(db, COLLECTION_NAME), orderBy('createdAt', 'desc'));
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          remoteItems = snap.docs.map((d) => {
            const data = d.data();
            return {
              ...data,
              id: d.id,
              firestoreId: d.id,
              createdAt: data.serverCreatedAt?.toDate?.()?.toISOString() || data.createdAt || new Date().toISOString()
            };
          });
          emit();
        },
        () => {
          // Requires admin Firestore auth/rules; local inbox stays live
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

export async function updateInquiry(id, patch) {
  const list = readLocalInquiries();
  const updated = list.map((item) => (item.id === id ? { ...item, ...patch } : item));
  writeLocalInquiries(updated);
  broadcastUpdate();

  if (db) {
    try {
      await updateDoc(doc(db, COLLECTION_NAME, id), patch);
    } catch {
      // Ignore if local-only
    }
  }

  await logActivity({
    type: 'inquiry',
    action: 'Updated inquiry status',
    target: id,
    detail: Object.entries(patch)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ')
  });
}

export async function deleteInquiry(inquiry) {
  const list = readLocalInquiries();
  writeLocalInquiries(list.filter((item) => item.id !== inquiry.id));
  broadcastUpdate();

  if (db && inquiry.firestoreId) {
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, inquiry.firestoreId));
    } catch {
      // Ignore
    }
  }

  await logActivity({
    type: 'inquiry',
    action: 'Deleted inquiry',
    target: inquiry.name || inquiry.id,
    detail: inquiry.subject || ''
  });
}

export async function restoreInquiry(inquiry) {
  const list = readLocalInquiries();
  writeLocalInquiries([inquiry, ...list.filter((item) => item.id !== inquiry.id)]);
  broadcastUpdate();

  if (db) {
    try {
      await addDoc(collection(db, COLLECTION_NAME), {
        ...inquiry,
        serverCreatedAt: serverTimestamp()
      });
    } catch {
      // Ignore
    }
  }

  await logActivity({
    type: 'inquiry',
    action: 'Restored inquiry (Undo)',
    target: inquiry.name || inquiry.id
  });
}

export function exportInquiriesToCsv(inquiries = []) {
  const headers = [
    'Date',
    'Status',
    'Archived',
    'Name',
    'Email',
    'Organization',
    'Role',
    'Type',
    'Focus Area',
    'Work Mode',
    'Timeline',
    'Subject',
    'Message'
  ];
  const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
  const rows = inquiries.map((inq) =>
    [
      inq.createdAt,
      inq.status,
      inq.archived ? 'Yes' : 'No',
      inq.name,
      inq.email,
      inq.organization,
      inq.role,
      inq.opportunityType,
      inq.focusArea,
      inq.workMode,
      inq.timeline,
      inq.subject,
      inq.message
    ]
      .map(escapeCell)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `portfolio-inbox-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
