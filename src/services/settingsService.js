import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { putLocalBlob, getLocalBlob, fileToDataUrl, computeFileSha256 } from './localMediaStore';
import {
  canUseFirestoreCloudStorage,
  uploadDataUrlToFirestore,
  resolveFirestoreFileUrl,
  MAX_SPARK_FILE_BYTES
} from './firestoreFileStore';
import { logActivity } from './activityService';

const STORAGE_KEY = 'portfolio_site_settings_v1';
const EVENT_NAME = 'portfolio-settings-updated';
const CHANNEL_NAME = 'portfolio-settings-channel';
const LOCAL_CV_BLOB_ID = 'site-cv-pdf-latest';

export const DEFAULT_SITE_SETTINGS = {
  fullName: 'Muhammad Nadhil Arsy Al-Wafi',
  shortName: 'Nadhil Arsy',
  tagline: 'Software Engineering · Data/AI · QA · Product',
  email: 'nadhilarsy@gmail.com',
  linkedin: 'https://www.linkedin.com/in/muhammadnadhilarsy/',
  github: 'https://github.com/nadhil13',
  instagram: 'https://www.instagram.com/_ndlasy',
  instagramHandle: '@_ndlasy',
  location: 'Padang, Indonesia',
  education: 'Informatics Engineering, ITPLN',
  availability: 'Available for a software, data/AI, QA or product internship from January 2027. Ready to work on site in Jakarta.',
  availabilityShort: 'Available from January 2027 · Ready for Jakarta',
  heroSummary:
    'Final-year Informatics Engineering student at Institut Teknologi PLN (GPA 3.81/4.00). I built PERFORMA ITPLN, a KPI platform for 22 university work units with 71 automated tests, and a warehouse app that earned an official PLN award. Available for internships from January 2027, ready for Jakarta.',
  gpaValue: '3.81',
  gpaTitle: 'ITPLN GPA / 4.00',
  gpaDescription: 'Informatics Engineering · SAQ Lab since Aug 2024',
  aboutSubheadline: 'Software Engineering · Quality Assurance · Cloud & Data',
  aboutGreeting: "Hello, I'm",
  aboutNameLine1: 'Muhammad Nadhil',
  aboutNameLine2: 'Arsy Al-Wafi',
  aboutParagraph1:
    'Final-year Informatics Engineering student at Institut Teknologi PLN (GPA 3.81/4.00, expected 2027) and Laboratory Assistant at the Software Architecture & Quality (SAQ) Lab since Aug 2024.',
  aboutParagraph2:
    'Software Development Intern at PRP ITPLN (Sep - Dec 2026), where I built PERFORMA ITPLN with React, a Node.js REST API and SQLite. Before that, a remote part-time Personal & Operational Assistant for Joseph Saputra (May - Jul 2026) and an intern at PLN ULP Tabing (Feb 2026), awarded for the Warehouse Material Return application. As a Google Student Ambassador (Class of 2025), I organized 2 campus events with about 120 participants each, 240 in total.',
  aboutHighlights: [
    'PRP ITPLN Intern, 2026',
    'SAQ Lab Assistant',
    'PLN ULP Tabing Awardee',
    'Google Student Ambassador'
  ],
  aboutQuote: 'Success follows those who put in the effort.',
  aboutQuoteAuthor: 'Nadhil Arsy',
  default3dEnabled: true,
  cvUrl: '/certificates/cv.pdf',
  cvFileName: 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf',
  cvLocalBlobId: '',
  cvUpdatedAt: '2026-12-28T09:20:00.000Z',
  updatedAt: '2026-12-28T09:20:00.000Z'
};

export const NEW_PORTFOLIO_URL = 'https://nadhil-portfolio-five.vercel.app/';

// The newest text wins: saved settings older than this release are replaced by the defaults above,
// and anything saved from the admin panel afterwards replaces the defaults again.
function withFreshDefaults(saved) {
  if (!saved) return { ...DEFAULT_SITE_SETTINGS };
  const savedAt = Date.parse(saved.updatedAt || '') || 0;
  return savedAt >= Date.parse(DEFAULT_SITE_SETTINGS.updatedAt)
    ? { ...DEFAULT_SITE_SETTINGS, ...saved }
    : { ...DEFAULT_SITE_SETTINGS };
}

export function normalizeHighlights(raw) {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [...DEFAULT_SITE_SETTINGS.aboutHighlights];
}

function readLocalSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return withFreshDefaults(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

function writeLocalSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota issues
  }
}

function broadcastSettings() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ ts: Date.now() });
    ch.close();
  }
}

export async function resolveCvHref(settings) {
  if (settings?.cvUrl && String(settings.cvUrl).startsWith('firestore-file:')) {
    const resolved = await resolveFirestoreFileUrl(settings.cvUrl, { asBlobUrl: true });
    if (resolved) return resolved;
  }
  if (settings?.cvUrl && !settings.cvUrl.startsWith('local-blob:') && !settings.cvUrl.startsWith('firestore-file:')) {
    return settings.cvUrl;
  }
  if (settings?.cvLocalBlobId) {
    try {
      const rec = await getLocalBlob(settings.cvLocalBlobId);
      if (rec?.dataUrl) return rec.dataUrl;
    } catch {
      // fallback
    }
  }
  return DEFAULT_SITE_SETTINGS.cvUrl;
}

export function subscribeSiteSettings(onUpdate) {
  let active = true;

  const hydrateAndEmit = async (rawSettings) => {
    if (!active) return;
    const merged = { ...DEFAULT_SITE_SETTINGS, ...(rawSettings || {}) };
    if (
      String(merged.cvUrl || '').startsWith('firestore-file:') ||
      (merged.cvLocalBlobId && (!merged.cvUrl || merged.cvUrl.startsWith('local-blob:')))
    ) {
      const resolved = await resolveCvHref(merged);
      if (active) {
        onUpdate({ ...merged, resolvedCvUrl: resolved });
      }
      return;
    }
    onUpdate({ ...merged, resolvedCvUrl: merged.cvUrl || DEFAULT_SITE_SETTINGS.cvUrl });
  };

  hydrateAndEmit(readLocalSettings());

  const onLocal = () => hydrateAndEmit(readLocalSettings());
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
      unsubFirestore = onSnapshot(
        doc(db, 'portfolio_config', 'settings'),
        (snap) => {
          if (snap.exists()) {
            const merged = withFreshDefaults(snap.data());
            writeLocalSettings(merged);
            hydrateAndEmit(merged);
          }
        },
        () => {
          // Fallback to local settings if Firestore rules not deployed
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

export async function saveSiteSettings(partial) {
  const next = {
    ...readLocalSettings(),
    ...partial,
    ...(partial?.aboutHighlights !== undefined
      ? { aboutHighlights: normalizeHighlights(partial.aboutHighlights) }
      : {}),
    updatedAt: new Date().toISOString()
  };
  writeLocalSettings(next);
  broadcastSettings();

  let savedToFirestore = false;
  if (db) {
    try {
      await setDoc(doc(db, 'portfolio_config', 'settings'), next, { merge: true });
      savedToFirestore = true;
    } catch {
      // Local sync still works immediately
    }
  }

  await logActivity({
    type: 'settings',
    action: 'Updated site settings',
    target: 'Public Profile & Links',
    detail: savedToFirestore ? 'Synced to Firestore' : 'Saved to local sync cache'
  });

  return { ok: true, savedToFirestore, settings: next };
}

export async function uploadNewCv(file, onProgress = () => {}) {
  if (!file || file.type !== 'application/pdf') {
    throw new Error('CV file must be a valid PDF document.');
  }
  if (file.size > MAX_SPARK_FILE_BYTES) {
    throw new Error('CV PDF exceeds the 5 MB free-tier Firestore limit.');
  }

  const fileName = file.name || 'CV_Muhammad_Nadhil_Arsy_Al-Wafi.pdf';
  onProgress(15);
  const fileHash = await computeFileSha256(file);
  const dataUrl = await fileToDataUrl(file);
  onProgress(40);

  let cvUrl = '';
  let cvLocalBlobId = '';
  let storedInCloud = false;

  if (canUseFirestoreCloudStorage()) {
    try {
      const fileId = `cv-${Date.now()}`;
      cvUrl = await uploadDataUrlToFirestore({
        fileId,
        dataUrl,
        fileName,
        mimeType: 'application/pdf',
        size: file.size,
        category: 'cv',
        folder: 'cv',
        fileHash,
        status: 'published',
        linkedEntityType: 'settings',
        linkedEntityId: 'cv',
        linkedTitle: fileName,
        onProgress: (pct) => onProgress(40 + Math.round(pct * 0.6))
      });
      storedInCloud = true;
    } catch {
      storedInCloud = false;
    }
  }

  if (!storedInCloud) {
    await putLocalBlob(LOCAL_CV_BLOB_ID, dataUrl, {
      fileName,
      size: file.size,
      mimeType: file.type,
      category: 'cv',
      folder: 'cv',
      fileHash
    });
    cvLocalBlobId = LOCAL_CV_BLOB_ID;
    cvUrl = `local-blob:${LOCAL_CV_BLOB_ID}`;
    onProgress(100);
  }

  const res = await saveSiteSettings({
    cvUrl,
    cvFileName: fileName,
    cvSize: file.size,
    cvFileHash: fileHash,
    cvLocalBlobId,
    cvUpdatedAt: new Date().toISOString()
  });

  await logActivity({
    type: 'cv',
    action: 'Uploaded new CV',
    target: fileName,
    detail: `${(file.size / 1024).toFixed(1)} KB (${storedInCloud ? 'Firestore Spark Cloud' : 'Local Sync'})`
  });

  return { ...res, storedInCloud };
}
