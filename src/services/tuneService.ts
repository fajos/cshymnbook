import { Platform } from 'react-native';
import { File, Directory, Paths } from 'expo-file-system';

export interface HymnTuneSubentry {
  tuneOrder: string;
  tuneName: string;
  composer: string;
  fileName: string;
}

export interface HymnTuneInfo {
  hymnId: number;
  hymnNumber: string;
  title: string;
  tuneName: string;
  composer: string;
  arranger?: string;
  allTunes?: HymnTuneSubentry[];
  selectedFileName: string;
  isMeterFallback?: boolean;
  meterFallbackLabel?: string;
}

// Bundled mapping from assets/data/hymnTunes.json (385+ C&S hymns)
const hymnTunesData: Record<string, HymnTuneInfo> = require('../../assets/data/hymnTunes.json');

// Locally bundled audio assets (available 100% offline without R2 download)
const BUNDLED_TUNE_ASSETS: Record<string, number> = {
  'ks217b_lehin_ohun.mp4': require('../../assets/audio/ks217b_lehin_ohun.mp4'),
};

/**
 * Returns the static Expo asset module ID if a tune file is bundled directly in the app.
 */
export function getBundledTuneAsset(fileName: string): number | null {
  return BUNDLED_TUNE_ASSETS[fileName] ?? null;
}

interface MeterTunePreset {
  label: string;
  tunes: HymnTuneSubentry[];
}

/**
 * Curated standard church tunes ALREADY hosted on Cloudflare R2 (organ + piano MP3s),
 * keyed by canonical poetic meter so hymns without a dedicated recording can still be
 * sung with an exact-meter accompaniment.
 */
const COMPATIBLE_METER_TUNES: Record<string, MeterTunePreset> = {
  LM: {
    label: 'Compatible L.M. (8.8.8.8) Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'DUKE STREET', composer: 'John L. Hatton, 1793', fileName: 'tid0078ORJDBdhka5.mp3' },
      { tuneOrder: 'ii', tuneName: 'QUEBEC', composer: 'Henry Baker, 1854', fileName: 'tid0300X6avJkyk0i.mp3' },
      { tuneOrder: 'iii', tuneName: 'TRURO', composer: 'Charles Burney, 1769', fileName: 'tid0400tJwWSTKwl1.mp3' },
    ],
  },
  CM: {
    label: 'Compatible C.M. (8.6.8.6) Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'ST. ANNE', composer: 'attr. William Croft, 1708', fileName: 'tid0343MrT5xn6R7y.mp3' },
      { tuneOrder: 'ii', tuneName: 'MARTYRDOM (Wilson)', composer: 'Hugh Wilson, 1824', fileName: 'tid0218K4ygysaXlb.mp3' },
      { tuneOrder: 'iii', tuneName: 'ST. PETER (Reinagle)', composer: 'Alexander Robert Reinagle, 1836', fileName: 'tid0365XWqRjMsVxz.mp3' },
    ],
  },
  SM: {
    label: 'Compatible S.M. (6.6.8.6) Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'VENICE', composer: 'William Amps, 1853', fileName: 'tid0405y1zmfRBBwT.mp3' },
      { tuneOrder: 'ii', tuneName: 'SILCHESTER', composer: 'Henri Abraham César Malan, 1787-1864', fileName: 'tid0326YqVxSCzU3s.mp3' },
      { tuneOrder: 'iii', tuneName: 'TRENTHAM', composer: 'Robert Jackson, 1888', fileName: 'tid0399SjCcTxARFQ.mp3' },
    ],
  },
  '7S': {
    label: 'Compatible 7s (7.7.7.7) Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'INNOCENTS', composer: 'French melody, 13th cent.', fileName: 'tid0171NY9wHzZw4s.mp3' },
      { tuneOrder: 'ii', tuneName: "PLEYEL'S HYMN", composer: 'Ignaz Joseph Pleyel, 1790', fileName: 'tid0295MAUxAtac1s.mp3' },
      { tuneOrder: 'iii', tuneName: 'HENDON', composer: 'Henri Abraham César Malan, 1827', fileName: 'tid0152XDYHBDWQ35.mp3' },
    ],
  },
  '8787': {
    label: 'Compatible 8.7.8.7 Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'AUSTRIA', composer: 'Francis Joseph Haydn, 1797', fileName: 'tid0023azOqchDNxA.mp3' },
      { tuneOrder: 'ii', tuneName: 'CONVERSE', composer: 'Charles C. Converse, 1868', fileName: 'tid0060mVIYgPUN8y.mp3' },
      { tuneOrder: 'iii', tuneName: 'DISMISSAL (Viner)', composer: 'William Litton Viner, 1845', fileName: 'tid0073joS6W9mIjx.mp3' },
    ],
  },
  '7676': {
    label: 'Compatible 7.6.7.6 Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'AURELIA', composer: 'Samuel S. Wesley, 1864', fileName: 'tid0020f6pGmE9SXT.mp3' },
      { tuneOrder: 'ii', tuneName: 'WEBB', composer: 'George James Webb, 1837', fileName: 'tid0414OUkGVXfk6p.mp3' },
    ],
  },
  '10S': {
    label: 'Compatible 10s (10.10.10.10) Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'EVENTIDE (Monk)', composer: 'William Henry Monk, 1861', fileName: 'tid0091otKx1x7jm8.mp3' },
    ],
  },
  '6S8S': {
    label: 'Compatible 6s & 8s Tune',
    tunes: [
      { tuneOrder: 'i', tuneName: 'LENOX (Edson)', composer: 'Lewis Edson, 1782', fileName: 'tid0201aFE8B9gM6d.mp3' },
      { tuneOrder: 'ii', tuneName: 'HANOVER (Croft)', composer: 'attr. William Croft, 1708', fileName: 'tid0142gh9RlrrD2q.mp3' },
    ],
  },
};

function detectMeterKey(meter?: string): string | null {
  if (!meter || !meter.trim()) return null;
  const upper = meter.toUpperCase();
  if (/\b(D\.?\s*L\.?\s*M\.?|L\.?\s*M\.?)\b/.test(upper) || /8\.8\.8\.8/.test(upper)) return 'LM';
  if (/\b(D\.?\s*C\.?\s*M\.?|C\.?\s*M\.?)\b/.test(upper) || /8\.6\.8\.6/.test(upper)) return 'CM';
  if (/\b(D\.?\s*S\.?\s*M\.?|S\.?\s*M\.?)\b/.test(upper) || /6\.6\.8\.6/.test(upper)) return 'SM';
  if (/7\.6\.7\.6|7S\.?\s*6S/.test(upper)) return '7676';
  if (/8\.7\.8\.7|8S\.?\s*7S/.test(upper)) return '8787';
  if (/10\.10\.10\.10|\b10S\b/.test(upper)) return '10S';
  if (/7\.7\.7\.7|\b7S\b/.test(upper)) return '7S';
  if (/6\.6\.6\.6\.8\.8|6S\.?\s*8S|6\.8S/.test(upper)) return '6S8S';
  return null;
}

/**
 * Base CDN endpoint for streaming hymn audio.
 * Cloudflare R2 bucket: https://pub-b4f0c6d4ce79432b9b0d7d5417700a4b.r2.dev
 */
export const TUNE_CDN_BASE_URL = 'https://pub-b4f0c6d4ce79432b9b0d7d5417700a4b.r2.dev';

/**
 * Retrieves tune metadata for a given hymn ID if available.
 * Falls back to a curated compatible-meter church tune already hosted on R2
 * when `meter` matches a standard poetic meter.
 */
export function getHymnTune(
  hymnId: number,
  meter?: string,
  hymnNumber?: string,
  title?: string
): HymnTuneInfo | null {
  const direct = hymnTunesData[String(hymnId)] || (hymnTunesData as any)[hymnId];
  if (direct) return direct;

  const meterKey = detectMeterKey(meter);
  if (!meterKey) return null;

  const preset = COMPATIBLE_METER_TUNES[meterKey];
  if (!preset || preset.tunes.length === 0) return null;

  const primary = preset.tunes[0];
  return {
    hymnId,
    hymnNumber: hymnNumber || '',
    title: title || '',
    tuneName: primary.tuneName,
    composer: primary.composer,
    allTunes: preset.tunes,
    selectedFileName: primary.fileName,
    isMeterFallback: true,
    meterFallbackLabel: preset.label,
  };
}

/**
 * Generates the streaming audio URL for a given tune file and instrument.
 * Works seamlessly with both Cloudflare R2 (https://<bucket>/organ/<file>.mp3)
 * and the upstream cherubseraph.org fallback (https://.../organ/mp3/<file>.mp3).
 */
export function getAudioStreamUrl(fileName: string, instrument: 'organ' | 'piano' = 'organ'): string {
  const cleanName = fileName.replace(/\.ogg$/i, '.mp3');
  if (TUNE_CDN_BASE_URL.includes('cherubseraph.org')) {
    return `${TUNE_CDN_BASE_URL}/${instrument}/mp3/${cleanName}`;
  }
  return `${TUNE_CDN_BASE_URL}/${instrument}/${cleanName}`;
}

/**
 * Checks whether a tune file is already downloaded and cached locally on the device.
 * Returns the local file:// URI if present, or null if not yet cached.
 */
export function getLocalTuneUri(fileName: string, instrument: 'organ' | 'piano' = 'organ'): string | null {
  if (Platform.OS === 'web') return null;
  try {
    const cleanName = fileName.replace(/\.ogg$/i, '.mp3');
    const localFile = new File(Paths.document, 'tunes', instrument, cleanName);
    if (localFile.exists) {
      return localFile.uri;
    }
  } catch (err) {
    // If filesystem check fails, fallback to streaming
  }
  return null;
}

// In-flight download promises deduplication map to prevent concurrent download collisions
const inFlightDownloads = new Map<string, Promise<string>>();

/**
 * Downloads and caches a hymn tune permanently to local storage (Paths.document/tunes/<instrument>/<fileName>).
 * Subsequent visits will load directly from the local file without touching the network.
 */
export async function downloadAndCacheTune(
  fileName: string,
  instrument: 'organ' | 'piano' = 'organ'
): Promise<string> {
  const cacheKey = `${instrument}_${fileName}`;
  const existing = inFlightDownloads.get(cacheKey);
  if (existing) {
    return existing;
  }

  const downloadTask = (async () => {
    const remoteUrl = getAudioStreamUrl(fileName, instrument);
    if (Platform.OS === 'web') return remoteUrl;

    try {
      const cleanName = fileName.replace(/\.ogg$/i, '.mp3');
      const dir = new Directory(Paths.document, 'tunes', instrument);
      if (!dir.exists) {
        dir.create({ intermediates: true, idempotent: true });
      }
      const localFile = new File(dir, cleanName);
      if (localFile.exists) {
        return localFile.uri;
      }

      await File.downloadFileAsync(remoteUrl, localFile, { idempotent: true });
      return localFile.uri;
    } catch (err) {
      console.warn(`Failed to cache tune ${fileName} locally:`, err);
      return remoteUrl;
    } finally {
      inFlightDownloads.delete(cacheKey);
    }
  })();

  inFlightDownloads.set(cacheKey, downloadTask);
  return downloadTask;
}

export interface TuneDownloadProgress {
  completed: number;
  total: number;
  currentTuneName: string;
  isFinished: boolean;
  errorCount: number;
}

/**
 * Returns all unique tune files across the bundled 385 C&S hymns.
 */
export function getAllUniqueTuneFiles(): { fileName: string; tuneName: string; hymnNumber: string }[] {
  const fileMap = new Map<string, { fileName: string; tuneName: string; hymnNumber: string }>();
  for (const item of Object.values(hymnTunesData)) {
    if (item.selectedFileName) {
      fileMap.set(item.selectedFileName, {
        fileName: item.selectedFileName,
        tuneName: item.tuneName || 'Hymn Tune',
        hymnNumber: item.hymnNumber,
      });
    }
    if (item.allTunes) {
      for (const t of item.allTunes) {
        if (t.fileName && !fileMap.has(t.fileName)) {
          fileMap.set(t.fileName, {
            fileName: t.fileName,
            tuneName: t.tuneName || item.tuneName || 'Hymn Tune',
            hymnNumber: item.hymnNumber,
          });
        }
      }
    }
  }
  return Array.from(fileMap.values());
}

/**
 * Counts how many unique tune files are already downloaded and cached locally.
 */
export function getOfflineTuneCount(instrument: 'organ' | 'piano' = 'organ'): number {
  if (Platform.OS === 'web') return 0;
  const tunes = getAllUniqueTuneFiles();
  let count = 0;
  for (const t of tunes) {
    if (getBundledTuneAsset(t.fileName) !== null || getLocalTuneUri(t.fileName, instrument)) {
      count++;
    }
  }
  return count;
}

/**
 * Bulk downloads all available hymn tunes with real-time progress callbacks.
 */
export async function downloadAllTunes(
  instrument: 'organ' | 'piano' = 'organ',
  onProgress?: (progress: TuneDownloadProgress) => void,
  shouldCancel?: () => boolean
): Promise<void> {
  const tunes = getAllUniqueTuneFiles();
  const total = tunes.length;
  let completed = 0;
  let errorCount = 0;

  for (let i = 0; i < tunes.length; i++) {
    if (shouldCancel && shouldCancel()) {
      break;
    }

    const t = tunes[i];
    onProgress?.({
      completed,
      total,
      currentTuneName: `${t.hymnNumber} (${t.tuneName})`,
      isFinished: false,
      errorCount,
    });

    try {
      if (getBundledTuneAsset(t.fileName) === null) {
        await downloadAndCacheTune(t.fileName, instrument);
      }
      completed++;
    } catch {
      errorCount++;
    }
  }

  onProgress?.({
    completed,
    total,
    currentTuneName: 'Done',
    isFinished: true,
    errorCount,
  });
}

/**
 * Clears the offline audio cache for the selected instrument or all instruments.
 */
export async function clearOfflineTunes(instrument?: 'organ' | 'piano'): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const targets = instrument ? [instrument] : (['organ', 'piano'] as const);
    for (const inst of targets) {
      const dir = new Directory(Paths.document, 'tunes', inst);
      if (dir.exists) {
        dir.delete();
      }
    }
  } catch (err) {
    console.warn('Failed to clear tunes directory:', err);
  }
}
