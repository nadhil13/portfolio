import {
  collection,
  addDoc,
  getDocs,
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

const COLLECTION_NAME = 'comments';
const LIKED_KEY = 'portfolio_liked_comments_v1';
const LAST_POST_KEY = 'portfolio_comment_last_post_v1';
const LOCAL_OVERRIDES_KEY = 'portfolio_comments_moderation_overrides_v1';
const COMMENTS_CACHE_KEY = 'portfolio_comments_snapshot_cache_v1';
const EVENT_NAME = 'portfolio-comments-updated';
const CHANNEL_NAME = 'portfolio-comments-channel';

// Basic spam & profanity keyword filter (Indonesia + English)
const BLOCKED_TERMS = [
  'gacorrr',
  'slot gacor',
  'judi online',
  'judol',
  'togel',
  'maxwin',
  'casino',
  'anjing',
  'bangsat',
  'kontol',
  'memek',
  'ngentot',
  'fuck',
  'shit',
  'bitch',
  'asshole'
];

export function checkCommentSpam(name, message) {
  const combined = `${name} ${message}`.toLowerCase();
  const matched = BLOCKED_TERMS.find((term) => combined.includes(term));
  if (matched) {
    return { flagged: true, reason: 'Contains blocked spam or offensive wording' };
  }
  const urlMatches = combined.match(/https?:\/\/|www\./g) || [];
  if (urlMatches.length >= 2) {
    return { flagged: true, reason: 'Contains multiple external links' };
  }
  return { flagged: false, reason: '' };
}

export function getLikedCommentIds() {
  try {
    const raw = localStorage.getItem(LIKED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveLikedCommentIds(idSet) {
  try {
    localStorage.setItem(LIKED_KEY, JSON.stringify(Array.from(idSet)));
  } catch {
    // Ignore storage issues
  }
}

function readModerationOverrides() {
  try {
    const raw = localStorage.getItem(LOCAL_OVERRIDES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeModerationOverrides(map) {
  try {
    localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

function broadcastComments() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ ts: Date.now() });
    ch.close();
  }
}

function normalizeDoc(id, data, overrides = {}) {
  const ov = overrides[id] || {};
  let timestampIso = new Date().toISOString();
  if (data?.timestamp?.toDate) {
    timestampIso = data.timestamp.toDate().toISOString();
  } else if (typeof data?.timestamp === 'string' && data.timestamp) {
    timestampIso = data.timestamp;
  } else if (typeof data?.createdAt === 'string' && data.createdAt) {
    timestampIso = data.createdAt;
  }

  const hidden = typeof ov.hidden === 'boolean' ? ov.hidden : Boolean(data.hidden);
  const deleted = typeof ov.deleted === 'boolean' ? ov.deleted : Boolean(data.deleted);
  const status = ov.status || data.status || (hidden ? 'hidden' : 'approved');

  return {
    id,
    name: String(data.name || 'Visitor').trim(),
    message: String(data.message || '').trim(),
    photo: data.photo || null,
    likes: Math.max(0, Number(data.likes || 0)),
    timestamp: timestampIso,
    hidden,
    deleted,
    status,
    moderationNote: ov.moderationNote ?? data.moderationNote ?? ''
  };
}

function readCachedRawDocs() {
  try {
    const raw = localStorage.getItem(COMMENTS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedRawDocs(docs) {
  try {
    localStorage.setItem(COMMENTS_CACHE_KEY, JSON.stringify(docs));
  } catch {
    // Ignore storage quota issues
  }
}

export function getCachedComments({ includeHidden = false } = {}) {
  const cached = readCachedRawDocs();
  if (!cached) return null;
  const overrides = readModerationOverrides();
  return cached
    .map((item) => normalizeDoc(item.id, item.data, overrides))
    .filter((c) => !c.deleted)
    .filter((c) => (includeHidden ? true : !c.hidden && c.status !== 'pending'));
}

export function subscribeComments({ includeHidden = false, onUpdate, onError }) {
  let active = true;
  const cachedRaw = readCachedRawDocs();
  let rawDocs = Array.isArray(cachedRaw) ? cachedRaw : [];
  let hasResolvedLive = false;

  const emit = (meta = {}) => {
    if (!active) return;
    const overrides = readModerationOverrides();
    const list = rawDocs
      .map((item) => normalizeDoc(item.id, item.data, overrides))
      .filter((c) => !c.deleted)
      .filter((c) => (includeHidden ? true : !c.hidden && c.status !== 'pending'));
    onUpdate(list, { fromCache: !hasResolvedLive, ...meta });
  };

  // If we have a previously persisted Firestore snapshot, hydrate immediately so refresh never flashes 0
  if (Array.isArray(cachedRaw) && cachedRaw.length > 0) {
    emit({ fromCache: true });
  }

  const onLocal = () => {
    if (hasResolvedLive || rawDocs.length > 0) emit();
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

  if (!db) {
    try {
      const saved = localStorage.getItem('portfolioComments');
      const parsed = saved ? JSON.parse(saved) : [];
      rawDocs = parsed.map((c) => ({ id: c.id, data: c }));
      hasResolvedLive = true;
      emit({ fromCache: false });
    } catch {
      onUpdate([], { fromCache: false });
    }
    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(EVENT_NAME, onLocal);
        window.removeEventListener('storage', onLocal);
      }
      if (channel) channel.close();
    };
  }

  const q = query(collection(db, COLLECTION_NAME), orderBy('timestamp', 'desc'));
  const unsub = onSnapshot(
    q,
    (snapshot) => {
      rawDocs = snapshot.docs.map((d) => {
        const data = d.data();
        const tsIso = data?.timestamp?.toDate
          ? data.timestamp.toDate().toISOString()
          : typeof data?.timestamp === 'string'
            ? data.timestamp
            : new Date().toISOString();
        return { id: d.id, data: { ...data, timestamp: tsIso } };
      });
      hasResolvedLive = true;
      writeCachedRawDocs(rawDocs);
      emit({ fromCache: false });
    },
    (error) => {
      console.error('Comments subscription error:', error);
      hasResolvedLive = true;
      onError?.(error);
      emit({ fromCache: false, error: true });
    }
  );

  return () => {
    active = false;
    unsub();
    if (typeof window !== 'undefined') {
      window.removeEventListener(EVENT_NAME, onLocal);
      window.removeEventListener('storage', onLocal);
    }
    if (channel) channel.close();
  };
}

export async function getComments() {
  if (!db) return [];
  const q = query(collection(db, COLLECTION_NAME), orderBy('timestamp', 'desc'));
  const snap = await getDocs(q);
  const overrides = readModerationOverrides();
  return snap.docs
    .map((d) => normalizeDoc(d.id, d.data(), overrides))
    .filter((c) => !c.deleted && !c.hidden);
}

export async function addComment({ name, message, honeypot = '' }) {
  if (honeypot && String(honeypot).trim().length > 0) {
    return { id: `hp-${Date.now()}`, pending: true, blocked: true };
  }

  try {
    const last = Number(localStorage.getItem(LAST_POST_KEY) || '0');
    const elapsed = Math.floor((Date.now() - last) / 1000);
    if (last > 0 && elapsed < 15) {
      throw new Error(`Please wait ${15 - elapsed} seconds before posting another comment.`);
    }
  } catch (err) {
    if (err?.message?.includes('Please wait')) throw err;
  }

  const cleanName = String(name || '').trim();
  const cleanMessage = String(message || '').trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    throw new Error('Name must be between 2 and 60 characters.');
  }
  if (cleanMessage.length < 3 || cleanMessage.length > 500) {
    throw new Error('Comment must be between 3 and 500 characters.');
  }

  const spamCheck = checkCommentSpam(cleanName, cleanMessage);
  const payload = {
    name: cleanName,
    message: cleanMessage,
    photo: null,
    timestamp: serverTimestamp(),
    likes: 0,
    hidden: spamCheck.flagged,
    status: spamCheck.flagged ? 'pending' : 'approved',
    moderationNote: spamCheck.flagged ? spamCheck.reason : ''
  };

  if (!db) {
    throw new Error('Comment service is currently unavailable.');
  }

  const docRef = await addDoc(collection(db, COLLECTION_NAME), payload);
  try {
    localStorage.setItem(LAST_POST_KEY, String(Date.now()));
  } catch {
    // Ignore
  }

  return {
    id: docRef.id,
    ...payload,
    timestamp: new Date().toISOString(),
    flaggedForModeration: spamCheck.flagged
  };
}

// Per-comment serialized anti-spam write queue so rapid or back-to-back
// Like <-> Unlike clicks in the same session toggle immediately without
// freezing the button, never spam > +1 per visitor, and sync cleanly to Firestore.
const likeSyncQueue = new Map();

function flushLikeQueue(commentId) {
  const entry = likeSyncQueue.get(commentId);
  if (!entry || entry.inFlight) return entry?.flushPromise || Promise.resolve();

  entry.inFlight = true;
  entry.flushPromise = (async () => {
    try {
      // Short coalesce window prevents rapid spam clicks from flooding Firestore
      await new Promise((r) => setTimeout(r, 120));

      while (true) {
        const current = likeSyncQueue.get(commentId);
        if (!current) break;
        if (current.desiredLiked === current.serverLiked) break;

        const targetLiked = current.desiredLiked;
        const delta = (targetLiked ? 1 : 0) - (current.serverLiked ? 1 : 0);
        const targetLikes = Math.max(0, current.baseServerLikes + delta);

        if (db) {
          await updateDoc(doc(db, COLLECTION_NAME, commentId), { likes: targetLikes });
        }

        current.serverLiked = targetLiked;
        current.baseServerLikes = targetLikes;
      }
    } catch (err) {
      const failed = likeSyncQueue.get(commentId);
      if (failed) {
        const revertedSet = getLikedCommentIds();
        if (failed.serverLiked) revertedSet.add(commentId);
        else revertedSet.delete(commentId);
        saveLikedCommentIds(revertedSet);
        failed.onRollback?.({
          liked: failed.serverLiked,
          likes: failed.baseServerLikes,
          error: err
        });
      }
    } finally {
      const done = likeSyncQueue.get(commentId);
      if (done) {
        done.inFlight = false;
        if (done.desiredLiked === done.serverLiked) {
          likeSyncQueue.delete(commentId);
        } else {
          // Another click arrived right as the write finished; flush the new target
          flushLikeQueue(commentId);
        }
      }
    }
  })();

  return entry.flushPromise;
}

export function isCommentLikePending(commentId) {
  return likeSyncQueue.has(commentId);
}

// Single-visitor Like toggle (1 like per visitor per comment, instant undo in same session, anti-spam)
export function toggleCommentLike(commentId, currentLikes = 0, { onRollback } = {}) {
  const likedSet = getLikedCommentIds();
  const wasLiked = likedSet.has(commentId);
  const nextLiked = !wasLiked;

  if (nextLiked) {
    likedSet.add(commentId);
  } else {
    likedSet.delete(commentId);
  }
  saveLikedCommentIds(likedSet);

  let entry = likeSyncQueue.get(commentId);
  if (!entry) {
    entry = {
      serverLiked: wasLiked,
      desiredLiked: nextLiked,
      baseServerLikes: Math.max(0, Number(currentLikes || 0)),
      inFlight: false,
      flushPromise: null,
      onRollback
    };
    likeSyncQueue.set(commentId, entry);
  } else {
    entry.desiredLiked = nextLiked;
    if (onRollback) entry.onRollback = onRollback;
  }

  const netDelta = (entry.desiredLiked ? 1 : 0) - (entry.serverLiked ? 1 : 0);
  const optimisticLikes = Math.max(0, entry.baseServerLikes + netDelta);
  const syncPromise = flushLikeQueue(commentId);

  return {
    liked: nextLiked,
    likes: optimisticLikes,
    syncPromise
  };
}

export async function moderateComment(commentId, { hidden, status, deleted = false, moderationNote = '' }) {
  const patch = {
    hidden: Boolean(hidden),
    status: status || (hidden ? 'hidden' : 'approved'),
    deleted: Boolean(deleted),
    moderationNote
  };

  let persistedCloud = false;
  if (db) {
    try {
      await updateDoc(doc(db, COLLECTION_NAME, commentId), patch);
      persistedCloud = true;
    } catch {
      persistedCloud = false;
    }
  }

  const overrides = readModerationOverrides();
  if (persistedCloud) {
    delete overrides[commentId];
  } else {
    overrides[commentId] = patch;
  }
  writeModerationOverrides(overrides);
  broadcastComments();

  await logActivity({
    type: 'comment',
    action: deleted ? 'Deleted comment' : hidden ? 'Hid comment' : 'Approved comment',
    target: commentId,
    detail: moderationNote || patch.status
  });

  return { ok: true, persistedCloud };
}

export async function hardDeleteComment(commentId) {
  if (db) {
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, commentId));
      return true;
    } catch {
      // Fallback to soft-delete via update rule when delete rule is not enabled
      await moderateComment(commentId, {
        hidden: true,
        status: 'hidden',
        deleted: true,
        moderationNote: 'Removed by admin'
      });
      return true;
    }
  }
  return false;
}
