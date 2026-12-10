import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Share,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioPlayer, useAudioPlayerStatus, AudioModule } from 'expo-audio';
import { AddToSetlistModal } from '../components/AddToSetlistModal';
import { HymnNoteModal } from '../components/HymnNoteModal';
import { HymnMetronomeModal } from '../components/HymnMetronomeModal';
import { DownloadAllTunesModal } from '../components/DownloadAllTunesModal';
import { parseMeterString, getVerifiedHymnSolfa } from '../services/musicService';
import { getEnglishHymn } from '../constants/englishHymns';
import { getHymnStory } from '../constants/hymnStories';
import { storageService } from '../services/storageService';
import { Hymn, ThemeMode, Setlist, Stanza, HymnNote, HymnStory } from '../types/hymn';
import { ThemeColors } from '../constants/theme';
import {
  getHymnById,
  getSurroundingHymns,
  cleanChorusText,
  cleanStanzaText,
  cleanAmenText,
} from '../services/hymnService';
import {
  getHymnTune,
  getBundledTuneAsset,
  getAudioStreamUrl,
  getLocalTuneUri,
  downloadAndCacheTune,
  HymnTuneInfo,
} from '../services/tuneService';

interface HymnDetailScreenProps {
  hymnId: number;
  theme: ThemeColors;
  themeMode: ThemeMode;
  fontSize: number;
  isFavorite: boolean;
  setlists: Setlist[];
  onBack: () => void;
  onSelectHymn: (hymnId: number) => void;
  onToggleFavorite: (hymnId: number) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeFontSize: (newSize: number) => void;
  onAddToSetlist: (setlistId: string, hymnId: number) => Promise<void>;
  onCreateAndAddSetlist: (name: string, description?: string, hymnId?: number) => Promise<void>;
}

const IOS_STORE_URL = 'https://apps.apple.com/app/id6829350908';
const ANDROID_STORE_URL = 'https://play.google.com/store/apps/details?id=com.fajostech.cshymnbook';

const getStoreShareFooter = (isCopy: boolean = false) => {
  if (Platform.OS === 'ios') {
    // On iOS, having 'https://' inside the share message causes UIActivityViewController
    // and receiving share extensions (WhatsApp, Messages, etc.) to treat the payload as
    // an App Store URL attachment, which strips away the entire hymn lyrics text!
    // Using 'apps.apple.com/app/id6829350908' on iOS prevents the text from being dropped,
    // while remaining fully clickable as a link in WhatsApp, iMessage, and other chat apps.
    const storeLink = isCopy ? IOS_STORE_URL : 'apps.apple.com/app/id6829350908';
    return `— Shared from C&S Hymn Book\nDownload on App Store: ${storeLink}`;
  }
  if (Platform.OS === 'android') {
    return `— Shared from C&S Hymn Book\nDownload on Google Play: ${ANDROID_STORE_URL}`;
  }
  return `— Shared from C&S Hymn Book\nDownload on App Store: ${IOS_STORE_URL}\nDownload on Google Play: ${ANDROID_STORE_URL}`;
};

export const HymnDetailScreen: React.FC<HymnDetailScreenProps> = ({
  hymnId,
  theme,
  themeMode,
  fontSize,
  isFavorite,
  setlists,
  onBack,
  onSelectHymn,
  onToggleFavorite,
  onChangeTheme,
  onChangeFontSize,
  onAddToSetlist,
  onCreateAndAddSetlist,
}) => {
  const hymn = getHymnById(hymnId);
  const { prev, next } = getSurroundingHymns(hymnId);
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<any>(null);
  const [showFontControls, setShowFontControls] = useState(false);
  const [showSetlistModal, setShowSetlistModal] = useState(false);
  const [copiedStanza, setCopiedStanza] = useState<string | null>(null);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [hymnNote, setHymnNote] = useState<HymnNote | null>(null);
  const [showMetronomeModal, setShowMetronomeModal] = useState(false);
  const [showDownloadAllModal, setShowDownloadAllModal] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const hymnStory = React.useMemo(() => getHymnStory(hymnId), [hymnId]);
  const [showStory, setShowStory] = useState(false);

  // Load user's personal devotional note for this hymn
  useEffect(() => {
    storageService.getNoteForHymn(hymnId).then(setHymnNote);
  }, [hymnId]);

  // Hands-Free Auto-Scroll States & Refs
  const [isAutoScrollActive, setIsAutoScrollActive] = useState(false);
  const [isAutoScrollPlaying, setIsAutoScrollPlaying] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState<number>(1.0);
  const [bottomBarHeight, setBottomBarHeight] = useState(0);
  const autoScrollBottomOffset =
    bottomBarHeight > 0 ? bottomBarHeight + 12 : Math.max(insets.bottom, 10) + 74;

  const scrollYRef = useRef<number>(0);
  const contentHeightRef = useRef<number>(0);
  const layoutHeightRef = useRef<number>(0);
  const autoScrollTimerRef = useRef<any>(null);

  // Stop and reset auto-scroll and scroll to top when changing hymns
  useEffect(() => {
    setIsAutoScrollPlaying(false);
    setIsAutoScrollActive(false);
    setShowChoirMode(false);
    scrollYRef.current = 0;
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
  }, [hymnId]);

  // Audio Player State & Setup (Modern expo-audio for New Architecture & iOS)
  const hymnTune = React.useMemo(
    () => (hymn ? getHymnTune(hymn.id, hymn.meter, hymn.hymn_number, hymn.title) : null),
    [hymn?.id, hymn?.meter, hymn?.hymn_number, hymn?.title]
  );
  const [showAudioPlayer, setShowAudioPlayer] = useState(false);
  const [selectedInstrument, setSelectedInstrument] = useState<'organ' | 'piano'>('organ');
  const [selectedTuneIdx, setSelectedTuneIdx] = useState<number>(0);
  const [isLoopingAudio, setIsLoopingAudio] = useState(false);
  const [isPreparingAudio, setIsPreparingAudio] = useState(false);

  // Active tune file (defaults to index 0 which is the authentic C&S tune)
  const currentTuneFile = React.useMemo(() => {
    if (!hymnTune) return null;
    return hymnTune.allTunes && hymnTune.allTunes[selectedTuneIdx]
      ? hymnTune.allTunes[selectedTuneIdx].fileName
      : hymnTune.selectedFileName;
  }, [hymnTune, selectedTuneIdx]);

  const bundledTuneAsset = React.useMemo(
    () => (currentTuneFile ? getBundledTuneAsset(currentTuneFile) : null),
    [currentTuneFile]
  );

  // Synchronously check if locally cached on device storage or bundled in app
  const [isLocallySaved, setIsLocallySaved] = useState<boolean>(() => {
    if (!currentTuneFile) return false;
    return bundledTuneAsset !== null || !!getLocalTuneUri(currentTuneFile, selectedInstrument);
  });

  // Keep isLocallySaved in sync when hymn, tune file or instrument changes
  useEffect(() => {
    if (currentTuneFile) {
      setIsLocallySaved(
        bundledTuneAsset !== null || !!getLocalTuneUri(currentTuneFile, selectedInstrument)
      );
    } else {
      setIsLocallySaved(false);
    }
  }, [currentTuneFile, selectedInstrument, bundledTuneAsset]);

  // Active audio source (prioritizes bundled asset, then local file://, then Cloudflare R2)
  const activeAudioSource = React.useMemo(() => {
    if (!currentTuneFile) return null;
    if (bundledTuneAsset !== null) return bundledTuneAsset;
    const localUri = getLocalTuneUri(currentTuneFile, selectedInstrument);
    if (localUri) return { uri: localUri };
    return { uri: getAudioStreamUrl(currentTuneFile, selectedInstrument) };
  }, [currentTuneFile, selectedInstrument, isLocallySaved, bundledTuneAsset]);

  const player = useAudioPlayer(activeAudioSource, {
    updateInterval: 250,
  });
  const audioStatus = useAudioPlayerStatus(player);

  // Background pre-fetch: quietly download in background as soon as hymn is opened
  useEffect(() => {
    if (!currentTuneFile || isLocallySaved || bundledTuneAsset !== null) return;

    let isMounted = true;
    downloadAndCacheTune(currentTuneFile, selectedInstrument)
      .then((localPath) => {
        if (isMounted && localPath && localPath.startsWith('file://')) {
          // Update the UI offline indicator badge only without re-initializing the audio player
          setIsLocallySaved(true);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [currentTuneFile, selectedInstrument, isLocallySaved]);

  // Set audio mode for silent mode & background audio
  useEffect(() => {
    AudioModule.setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
    }).catch(() => {});
  }, []);

  // Sync looping state with player
  useEffect(() => {
    if (player) {
      player.loop = isLoopingAudio;
    }
  }, [player, isLoopingAudio]);

  // When track finishes playing, pause and auto-seek back to start for instant replay
  useEffect(() => {
    if (audioStatus.didJustFinish && player && !isLoopingAudio) {
      player.pause();
      player.seekTo(0).catch(() => {});
    }
  }, [audioStatus.didJustFinish, isLoopingAudio, player]);

  // Reset audio when switching hymns
  useEffect(() => {
    if (player && audioStatus.playing) {
      player.pause();
    }
    setShowAudioPlayer(false);
    setSelectedTuneIdx(0);
    setIsPreparingAudio(false);
  }, [hymnId]);

  const formatAudioTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const totalSec = Math.floor(seconds);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}:${sec < 10 ? '0' : ''}${sec}`;
  };

  // Only consider audio as actively buffering when preparing or when actively playing and awaiting buffer data
  const isAudioBuffering = isPreparingAudio || (audioStatus.isBuffering && audioStatus.playing);

  const handleTogglePlayTune = async () => {
    if (!hymnTune || !player) return;

    if (!showAudioPlayer) {
      setShowAudioPlayer(true);
    }

    if (audioStatus.playing) {
      player.pause();
      return;
    }

    // Check if the track has finished or is near the end, and rewind before playing
    const isAtEnd =
      audioStatus.didJustFinish ||
      (audioStatus.duration > 0 && audioStatus.currentTime >= audioStatus.duration - 0.5);

    if (isAtEnd) {
      try {
        await player.seekTo(0);
      } catch {}
    }

    // Ensure audio is cached locally for reliable offline & gapless playback
    if (!isLocallySaved && currentTuneFile) {
      try {
        setIsPreparingAudio(true);
        const localUri = await downloadAndCacheTune(currentTuneFile, selectedInstrument);
        setIsLocallySaved(true);
        player.replace({ uri: localUri });
        if (playbackSpeed !== 1.0) {
          player.playbackRate = playbackSpeed;
        }
        player.play();
        return;
      } catch (err) {
        console.warn('Failed to load tune:', err);
      } finally {
        setIsPreparingAudio(false);
      }
    }

    // If track was at end or needs fresh start, make sure local/bundled source is attached
    if (currentTuneFile && isAtEnd) {
      const replacement =
        bundledTuneAsset !== null
          ? bundledTuneAsset
          : (() => {
              const localUri = getLocalTuneUri(currentTuneFile, selectedInstrument);
              return localUri ? { uri: localUri } : null;
            })();
      if (replacement) {
        try {
          player.replace(replacement);
          if (playbackSpeed !== 1.0) {
            player.playbackRate = playbackSpeed;
          }
        } catch {}
      }
    }

    player.play();
  };

  const handleCycleSpeed = () => {
    const speeds = [0.75, 0.9, 1.0, 1.1, 1.25];
    const nextIdx = (speeds.indexOf(playbackSpeed) + 1) % speeds.length;
    const nextSpeed = speeds[nextIdx];
    setPlaybackSpeed(nextSpeed);
    if (player) {
      try {
        player.playbackRate = nextSpeed;
      } catch {}
    }
  };

  const handleChangeInstrument = async (inst: 'organ' | 'piano') => {
    if (selectedInstrument === inst) return;
    const wasPlaying = audioStatus.playing;
    setSelectedInstrument(inst);
    if (currentTuneFile && player) {
      if (bundledTuneAsset !== null) {
        return;
      }
      let local = getLocalTuneUri(currentTuneFile, inst);
      if (!local) {
        setIsPreparingAudio(true);
        try {
          local = await downloadAndCacheTune(currentTuneFile, inst);
        } finally {
          setIsPreparingAudio(false);
        }
      }
      setIsLocallySaved(true);
      player.replace({ uri: local });
      if (playbackSpeed !== 1.0) {
        player.playbackRate = playbackSpeed;
      }
      if (wasPlaying) {
        player.play();
      }
    }
  };

  const handleChangeTuneIdx = async (idx: number) => {
    if (selectedTuneIdx === idx) return;
    const wasPlaying = audioStatus.playing;
    setSelectedTuneIdx(idx);
    if (hymnTune?.allTunes && hymnTune.allTunes[idx] && player) {
      const newFile = hymnTune.allTunes[idx].fileName;
      const bundled = getBundledTuneAsset(newFile);
      if (bundled !== null) {
        setIsLocallySaved(true);
        player.replace(bundled);
        if (playbackSpeed !== 1.0) {
          player.playbackRate = playbackSpeed;
        }
        if (wasPlaying) {
          player.play();
        }
        return;
      }
      let local = getLocalTuneUri(newFile, selectedInstrument);
      if (!local) {
        setIsPreparingAudio(true);
        try {
          local = await downloadAndCacheTune(newFile, selectedInstrument);
        } finally {
          setIsPreparingAudio(false);
        }
      }
      setIsLocallySaved(true);
      player.replace({ uri: local });
      if (playbackSpeed !== 1.0) {
        player.playbackRate = playbackSpeed;
      }
      if (wasPlaying) {
        player.play();
      }
    }
  };

  const handleToggleLoop = () => {
    const next = !isLoopingAudio;
    setIsLoopingAudio(next);
    if (player) {
      player.loop = next;
    }
  };

  // Choir Mode & Musical Meter Analysis
  const [showChoirMode, setShowChoirMode] = useState(false);
  const meterInfo = React.useMemo(() => parseMeterString(hymn?.meter), [hymn?.meter]);
  const activeTuneName =
    hymnTune?.allTunes && hymnTune.allTunes[selectedTuneIdx]
      ? hymnTune.allTunes[selectedTuneIdx].tuneName
      : hymnTune?.tuneName;
  const verifiedSolfa = React.useMemo(
    () =>
      hymn
        ? getVerifiedHymnSolfa(
            hymn.id,
            activeTuneName,
            hymn.hymn_number,
            hymnTune?.isMeterFallback
          )
        : null,
    [hymn?.id, activeTuneName, hymn?.hymn_number, hymnTune?.isMeterFallback]
  );

  // Bilingual Language Mode ('yoruba' | 'english' | 'dual')
  const [languageMode, setLanguageMode] = useState<'yoruba' | 'english' | 'dual'>('yoruba');
  const englishHymn = React.useMemo(() => getEnglishHymn(hymnId), [hymnId]);

  // Auto-scroll animation loop
  useEffect(() => {
    if (isAutoScrollPlaying) {
      autoScrollTimerRef.current = setInterval(() => {
        const maxScroll = Math.max(0, contentHeightRef.current - layoutHeightRef.current);
        const step = 0.9 * scrollSpeed;
        const nextY = scrollYRef.current + step;
        if (nextY >= maxScroll) {
          setIsAutoScrollPlaying(false);
        } else {
          scrollYRef.current = nextY;
          scrollViewRef.current?.scrollTo({ y: nextY, animated: false });
        }
      }, 35);
    } else {
      if (autoScrollTimerRef.current) {
        clearInterval(autoScrollTimerRef.current);
        autoScrollTimerRef.current = null;
      }
    }
    return () => {
      if (autoScrollTimerRef.current) {
        clearInterval(autoScrollTimerRef.current);
        autoScrollTimerRef.current = null;
      }
    };
  }, [isAutoScrollPlaying, scrollSpeed]);

  if (!hymn) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <Text style={[styles.emptyText, { color: theme.text }]}>Hymn not found.</Text>
      </View>
    );
  }

  const getShareHeaderTitle = () => {
    if (languageMode === 'english' && englishHymn) {
      return `${hymn.hymn_number}: ${englishHymn.englishTitle}`;
    }
    if (languageMode === 'dual' && englishHymn) {
      return `${hymn.hymn_number}: ${hymn.title} (${englishHymn.englishTitle})`;
    }
    return `${hymn.hymn_number}: ${hymn.title}`;
  };

  const formatHistoryForShare = (story: HymnStory) => {
    const lines: string[] = [
      '📜 History & Origin of this Hymn',
      `By ${story.author}${story.year ? ` (${story.year})` : ''}`,
    ];
    if (story.scriptureReference) {
      lines.push(`📖 ${story.scriptureReference}`);
    }
    lines.push('', story.originStory);
    if (story.spiritualTakeaway) {
      lines.push('', `💡 Spiritual Takeaway:\n${story.spiritualTakeaway}`);
    }
    return lines.join('\n');
  };

  const formatStanzaBlock = (
    header: string | null,
    text: string,
    chorus: string | undefined,
    chorusLabel: 'Egbe' | 'Refrain'
  ) => {
    let block = `${header ? `${header}\n` : ''}${cleanStanzaText(text)}\n`;
    const c = cleanChorusText(chorus);
    if (c) {
      block += `\n${chorusLabel}:\n${c}\n`;
    }
    return block;
  };

  // Format hymn text for sharing / copying (aware of Yoruba, English, or Dual view)
  const getShareableText = (isCopy: boolean = false, includeHistory: boolean = true) => {
    const isEnglishOnly = languageMode === 'english' && Boolean(englishHymn);
    const isDual = languageMode === 'dual' && Boolean(englishHymn);

    let output = `${getShareHeaderTitle()}\nCategory: ${hymn.category_name}\n`;
    if (hymn.meter) output += `Tune/Meter: ${hymn.meter}\n`;
    if (isEnglishOnly) {
      if (englishHymn?.author) output += `Author: ${englishHymn.author}\n`;
      if (!includeHistory && hymnStory?.scriptureReference) {
        output += `Scripture: ${hymnStory.scriptureReference}\n`;
      }
    } else if (hymn.scripture) {
      output += `Scripture: ${hymn.scripture}\n`;
    }
    output += '\n';

    if (isEnglishOnly && englishHymn) {
      englishHymn.stanzas.forEach((s) => {
        output += `${formatStanzaBlock(s.number, s.text, s.chorus, 'Refrain')}\n`;
      });
    } else if (isDual && englishHymn) {
      hymn.stanzas.forEach((s, idx) => {
        output += formatStanzaBlock(`${s.number} [Yorùbá]`, s.text, s.chorus, 'Egbe');
        const eng = englishHymn.stanzas[idx];
        if (eng) {
          output += `\n${formatStanzaBlock('[English Translation]', eng.text, eng.chorus, 'Refrain')}`;
        }
        output += '\n';
      });
    } else {
      hymn.stanzas.forEach((s) => {
        output += `${formatStanzaBlock(s.number, s.text, s.chorus, 'Egbe')}\n`;
      });
    }

    if (hymn.amen) {
      if (isEnglishOnly) {
        output += 'Amen.\n';
      } else {
        const cleanedAmen = cleanAmenText(hymn.amen);
        if (cleanedAmen) output += `${cleanedAmen}\n`;
      }
    }

    if (includeHistory && hymnStory) {
      output += `\n${formatHistoryForShare(hymnStory)}\n`;
    }

    output += `\n${getStoreShareFooter(isCopy)}`;
    return output;
  };

  const handleShare = async () => {
    try {
      const text = getShareableText(false, true);
      await Share.share(
        Platform.OS === 'ios'
          ? { message: text }
          : { message: text, title: getShareHeaderTitle() }
      );
    } catch {}
  };

  const handleCopy = async () => {
    try {
      const text = getShareableText(true, false);
      await Clipboard.setStringAsync(text);
      Alert.alert('Copied', 'Hymn lyrics copied to clipboard!');
    } catch {}
  };

  // Format single stanza for sharing / copying
  const getStanzaShareableText = (stanza: Stanza, isCopy: boolean = false, stanzaIdx?: number) => {
    let output = `${getShareHeaderTitle()}\nVerse ${stanza.number}\n\n`;

    const engStanza = typeof stanzaIdx === 'number' && englishHymn ? englishHymn.stanzas[stanzaIdx] : undefined;

    if (languageMode === 'english' && engStanza) {
      output += formatStanzaBlock(null, engStanza.text, engStanza.chorus, 'Refrain');
    } else if (languageMode === 'dual' && engStanza) {
      output += formatStanzaBlock('[Yorùbá]', stanza.text, stanza.chorus, 'Egbe');
      output += `\n${formatStanzaBlock('[English Translation]', engStanza.text, engStanza.chorus, 'Refrain')}`;
    } else {
      output += formatStanzaBlock(null, stanza.text, stanza.chorus, 'Egbe');
    }

    output += `\n${getStoreShareFooter(isCopy)}`;
    return output;
  };

  const handleCopyStanza = async (stanza: Stanza, stanzaIdx?: number) => {
    try {
      const text = getStanzaShareableText(stanza, true, stanzaIdx);
      await Clipboard.setStringAsync(text);
      setCopiedStanza(stanza.number);
      setTimeout(() => {
        setCopiedStanza((curr) => (curr === stanza.number ? null : curr));
      }, 2000);
      if (Platform.OS !== 'web') {
        Alert.alert('Verse Copied', `Verse ${stanza.number} copied to clipboard!`);
      }
    } catch {}
  };

  const handleShareStanza = async (stanza: Stanza, stanzaIdx?: number) => {
    try {
      const text = getStanzaShareableText(stanza, false, stanzaIdx);
      await Share.share(
        Platform.OS === 'ios'
          ? { message: text }
          : { message: text, title: `${getShareHeaderTitle()} - Verse ${stanza.number}` }
      );
    } catch {}
  };

  const handleCycleTheme = () => {
    const cycle: ThemeMode[] = ['light', 'dark', 'sepia'];
    const nextIdx = (cycle.indexOf(themeMode) + 1) % cycle.length;
    onChangeTheme(cycle[nextIdx]);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Top Header */}
      <View
        style={[
          styles.headerWrapper,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            paddingTop: insets.top,
          },
        ]}
      >
        <View style={styles.headerContent}>
          <TouchableOpacity onPress={onBack} style={styles.headerBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="arrow-back" size={24} color={theme.text} />
          </TouchableOpacity>

          <View style={styles.headerTitleBox}>
            <Text style={[styles.headerHymnNum, { color: theme.primary }]}>
              {hymn.hymn_number}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {/* Favorite */}
            <TouchableOpacity onPress={() => onToggleFavorite(hymn.id)} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name={isFavorite ? 'heart' : 'heart-outline'} size={22} color={isFavorite ? '#EF4444' : theme.text} />
            </TouchableOpacity>

            {/* Personal Note */}
            <TouchableOpacity
              onPress={() => setShowNoteModal(true)}
              style={styles.headerBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons
                name={hymnNote ? 'journal' : 'journal-outline'}
                size={21}
                color={hymnNote ? theme.accentGold : theme.text}
              />
            </TouchableOpacity>

            {/* Add to Service Set */}
            <TouchableOpacity
              onPress={() => setShowSetlistModal(true)}
              style={styles.headerBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="albums-outline" size={22} color={theme.text} />
            </TouchableOpacity>

            {/* Font Controls Toggle */}
            <TouchableOpacity onPress={() => setShowFontControls(!showFontControls)} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="text-outline" size={22} color={showFontControls ? theme.primary : theme.text} />
            </TouchableOpacity>

            {/* Theme Toggle */}
            <TouchableOpacity onPress={handleCycleTheme} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons
                name={themeMode === 'dark' ? 'moon' : themeMode === 'sepia' ? 'book' : 'sunny'}
                size={22}
                color={theme.accentGold}
              />
            </TouchableOpacity>

            {/* Share */}
            <TouchableOpacity onPress={handleShare} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="share-social-outline" size={22} color={theme.text} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Expandable Font Size Bar */}
      {showFontControls && (
        <View style={[styles.fontControlBar, { backgroundColor: theme.surfaceElevated, borderBottomColor: theme.border }]}>
          <Text style={[styles.fontLabel, { color: theme.textSecondary }]}>Font Size: {fontSize}px</Text>
          <View style={styles.fontButtons}>
            <TouchableOpacity
              onPress={() => onChangeFontSize(Math.max(14, fontSize - 2))}
              style={[styles.fontSizeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Text style={[styles.fontSizeBtnText, { color: theme.text }]}>A-</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onChangeFontSize(18)}
              style={[styles.fontSizeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Text style={[styles.fontSizeResetText, { color: theme.textMuted }]}>Reset</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onChangeFontSize(Math.min(32, fontSize + 2))}
              style={[styles.fontSizeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Text style={[styles.fontSizeBtnText, { color: theme.text }]}>A+</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleCopy}
              style={[styles.fontSizeBtn, { backgroundColor: theme.primary + '20', borderColor: theme.primary }]}
            >
              <Ionicons name="copy-outline" size={16} color={theme.primary} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Hymn Body ScrollView */}
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          scrollYRef.current = e.nativeEvent.contentOffset.y;
        }}
        onContentSizeChange={(_, h) => {
          contentHeightRef.current = h;
        }}
        onLayout={(e) => {
          layoutHeightRef.current = e.nativeEvent.layout.height;
        }}
      >
        {/* Hymn Header Info Card */}
        <View style={[styles.infoCard, { backgroundColor: theme.surfaceCard, borderColor: theme.border }]}>
          <View style={styles.badgeRow}>
            <View style={[styles.badge, { backgroundColor: theme.primary + '15' }]}>
              <Text style={[styles.badgeText, { color: theme.primary }]}>
                {hymn.hymn_number}
              </Text>
            </View>

            <View style={[styles.catBadge, { backgroundColor: theme.borderLight }]}>
              <Text style={[styles.catText, { color: theme.textSecondary }]} numberOfLines={1}>
                {hymn.category_name}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {hymnStory ? (
                <TouchableOpacity
                  onPress={() => setShowStory((prev) => !prev)}
                  style={[
                    styles.addToSetChip,
                    {
                      borderColor: theme.primary,
                      backgroundColor: theme.primary + '18',
                    },
                  ]}
                >
                  <Ionicons name="book-outline" size={13} color={theme.primary} />
                  <Text style={[styles.addToSetChipText, { color: theme.primary }]}>
                    {showStory ? 'Hide History' : 'Hymn History'}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                onPress={() => setShowSetlistModal(true)}
                style={[styles.addToSetChip, { borderColor: theme.accentGold, backgroundColor: theme.accentGold + '15' }]}
              >
                <Ionicons name="bookmark-outline" size={13} color={theme.accentGold} />
                <Text style={[styles.addToSetChipText, { color: theme.accentGold }]}>Add to Set</Text>
              </TouchableOpacity>
            </View>
          </View>

          <Text style={[styles.hymnTitle, { color: theme.text }]}>
            {hymn.title}
          </Text>

          {englishHymn && (
            <Text style={[styles.englishHymnSubTitle, { color: theme.accentGold }]}>
              {englishHymn.englishTitle}
              {englishHymn.author ? ` • ${englishHymn.author}` : ''}
            </Text>
          )}

          {(hymn.meter || hymnTune || verifiedSolfa) ? (
            <View style={[styles.meterCard, { backgroundColor: theme.background }]}>
              <View style={styles.meterCardRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 6 }}>
                  <Ionicons name="musical-notes" size={15} color={theme.accentGold} />
                  <Text style={[styles.meterLabel, { color: theme.accentGold }]}>Tune / Meter:</Text>
                  <Text style={[styles.meterVal, { color: theme.textSecondary }]} numberOfLines={1}>
                    {hymn.meter || hymnTune?.tuneName || 'Liturgical Air'}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {hymnTune ? (
                    <TouchableOpacity
                      onPress={handleTogglePlayTune}
                      style={[
                        styles.choirModeChip,
                        {
                          backgroundColor: audioStatus.playing ? theme.accentGold : theme.surface,
                          borderColor: theme.accentGold,
                        },
                      ]}
                    >
                      {isAudioBuffering ? (
                        <ActivityIndicator size="small" color={audioStatus.playing ? '#000000' : theme.accentGold} />
                      ) : (
                        <Ionicons
                          name={audioStatus.playing ? 'pause' : 'play'}
                          size={12}
                          color={audioStatus.playing ? '#000000' : theme.accentGold}
                        />
                      )}
                      <Text
                        style={[
                          styles.choirModeChipText,
                          { color: audioStatus.playing ? '#000000' : theme.accentGold },
                        ]}
                      >
                        {isPreparingAudio ? 'Loading...' : audioStatus.playing ? 'Pause' : 'Play Tune'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {verifiedSolfa ? (
                    <TouchableOpacity
                      onPress={() => setShowChoirMode(!showChoirMode)}
                      style={[
                        styles.choirModeChip,
                        {
                          backgroundColor: showChoirMode ? theme.accentGold : theme.surface,
                          borderColor: theme.accentGold,
                        },
                      ]}
                    >
                      <Ionicons name="musical-notes" size={12} color={showChoirMode ? '#000000' : theme.accentGold} />
                      <Text
                        style={[
                          styles.choirModeChipText,
                          { color: showChoirMode ? '#000000' : theme.accentGold },
                        ]}
                      >
                        {showChoirMode ? 'Hide Sol-fa' : 'Choir Sol-fa'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              {/* In-App Audio Accompaniment Player */}
              {showAudioPlayer && hymnTune ? (
                <View style={[styles.audioPlayerCard, { borderColor: theme.border, backgroundColor: theme.surfaceCard }]}>
                  {/* Top Bar: Title & Instrument Selector */}
                  <View style={styles.audioPlayerHeader}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="musical-notes-outline" size={14} color={theme.accentGold} />
                        <Text style={[styles.audioPlayerTuneTitle, { color: theme.text }]} numberOfLines={1}>
                          {hymnTune.allTunes && hymnTune.allTunes[selectedTuneIdx]
                            ? hymnTune.allTunes[selectedTuneIdx].tuneName
                            : hymnTune.tuneName}
                        </Text>
                        {hymnTune.isMeterFallback ? (
                          <View
                            style={{
                              paddingHorizontal: 6,
                              paddingVertical: 1.5,
                              borderRadius: 4,
                              backgroundColor: theme.accentGold + '22',
                              borderWidth: 1,
                              borderColor: theme.accentGold + '60',
                            }}
                          >
                            <Text style={{ fontSize: 9, fontWeight: '700', color: theme.accentGold }}>
                              {hymnTune.meterFallbackLabel || 'Compatible Meter Tune'}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                        <Text style={[styles.audioPlayerComposer, { color: theme.textSecondary }]} numberOfLines={1}>
                          {hymnTune.allTunes && hymnTune.allTunes[selectedTuneIdx]
                            ? hymnTune.allTunes[selectedTuneIdx].composer
                            : hymnTune.composer}
                        </Text>
                        {isLocallySaved ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                            <Ionicons name="checkmark-circle" size={11} color="#4CAF50" />
                            <Text style={{ fontSize: 10, color: '#4CAF50', fontWeight: '700' }}>Saved Offline</Text>
                          </View>
                        ) : isPreparingAudio ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                            <ActivityIndicator size="small" color={theme.accentGold} />
                            <Text style={{ fontSize: 10, color: theme.textSecondary }}>Downloading...</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    {/* Instrument Selector Pill: Organ vs Piano */}
                    <View style={[styles.instrumentSelector, { backgroundColor: theme.background, borderColor: theme.border }]}>
                      <TouchableOpacity
                        onPress={() => handleChangeInstrument('organ')}
                        style={[
                          styles.instrumentBtn,
                          selectedInstrument === 'organ' && [styles.activeInstrumentBtn, { backgroundColor: theme.primary }],
                        ]}
                      >
                        <Text
                          style={[
                            styles.instrumentBtnText,
                            { color: selectedInstrument === 'organ' ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          Organ 🎹
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleChangeInstrument('piano')}
                        style={[
                          styles.instrumentBtn,
                          selectedInstrument === 'piano' && [styles.activeInstrumentBtn, { backgroundColor: theme.primary }],
                        ]}
                      >
                        <Text
                          style={[
                            styles.instrumentBtnText,
                            { color: selectedInstrument === 'piano' ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          Piano 🎹
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Multiple Tunes Selector Row (if hymn has alternate tune) */}
                  {hymnTune.allTunes && hymnTune.allTunes.length > 1 ? (
                    <View style={styles.multiTuneSelectorRow}>
                      <Text style={[styles.multiTuneLabel, { color: theme.textSecondary }]}>Select Tune:</Text>
                      {hymnTune.allTunes.map((t, idx) => (
                        <TouchableOpacity
                          key={idx}
                          onPress={() => handleChangeTuneIdx(idx)}
                          style={[
                            styles.tuneChoiceChip,
                            selectedTuneIdx === idx
                              ? [styles.activeTuneChoiceChip, { borderColor: theme.accentGold, backgroundColor: theme.accentGold + '20' }]
                              : { borderColor: theme.border, backgroundColor: theme.background },
                          ]}
                        >
                          <Text
                            style={[
                              styles.tuneChoiceText,
                              {
                                color: selectedTuneIdx === idx ? theme.accentGold : theme.textSecondary,
                                fontWeight: selectedTuneIdx === idx ? '700' : '500',
                              },
                            ]}
                          >
                            {idx === 0 ? '🎵 C&S: ' : `Alt ${idx}: `}{t.tuneName}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}

                  {/* Playback Controls & Progress Bar */}
                  <View style={styles.audioControlsRow}>
                    <TouchableOpacity
                      onPress={handleTogglePlayTune}
                      style={[styles.audioPlayBtn, { backgroundColor: theme.accentGold }]}
                      disabled={isPreparingAudio}
                    >
                      {isAudioBuffering ? (
                        <ActivityIndicator size="small" color="#000000" />
                      ) : (
                        <Ionicons
                          name={audioStatus.playing ? 'pause' : 'play'}
                          size={18}
                          color="#000000"
                          style={audioStatus.playing ? undefined : { marginLeft: 2 }}
                        />
                      )}
                    </TouchableOpacity>

                    {/* Progress Bar & Timestamps */}
                    <View style={styles.audioProgressContainer}>
                      <View style={[styles.audioProgressBarTrack, { backgroundColor: theme.borderLight }]}>
                        <View
                          style={[
                            styles.audioProgressBarFill,
                            {
                              backgroundColor: theme.accentGold,
                              width: `${audioStatus.duration > 0 ? Math.min(100, (audioStatus.currentTime / audioStatus.duration) * 100) : 0}%`,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.audioTimeRow}>
                        <Text style={[styles.audioTimeText, { color: theme.textSecondary }]}>
                          {formatAudioTime(audioStatus.currentTime)}
                        </Text>
                        <Text style={[styles.audioTimeText, { color: theme.textSecondary }]}>
                          {formatAudioTime(audioStatus.duration)}
                        </Text>
                      </View>
                    </View>

                    {/* Loop Toggle Button */}
                    <TouchableOpacity
                      onPress={handleToggleLoop}
                      style={[
                        styles.audioLoopBtn,
                        isLoopingAudio
                          ? { backgroundColor: theme.accentGold + '25', borderColor: theme.accentGold }
                          : { borderColor: theme.border, backgroundColor: theme.background },
                      ]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons
                        name="repeat"
                        size={16}
                        color={isLoopingAudio ? theme.accentGold : theme.textSecondary}
                      />
                    </TouchableOpacity>

                    {/* Playback Speed Cycle Button */}
                    <TouchableOpacity
                      onPress={handleCycleSpeed}
                      style={[
                        styles.audioLoopBtn,
                        playbackSpeed !== 1.0
                          ? { backgroundColor: theme.accentGold + '25', borderColor: theme.accentGold }
                          : { borderColor: theme.border, backgroundColor: theme.background },
                      ]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '800',
                          color: playbackSpeed !== 1.0 ? theme.accentGold : theme.textSecondary,
                        }}
                      >
                        {playbackSpeed}x
                      </Text>
                    </TouchableOpacity>

                    {/* Metronome Tool */}
                    <TouchableOpacity
                      onPress={() => setShowMetronomeModal(true)}
                      style={[styles.audioLoopBtn, { borderColor: theme.border, backgroundColor: theme.background }]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Interactive Metronome"
                    >
                      <Ionicons name="speedometer-outline" size={15} color={theme.textSecondary} />
                    </TouchableOpacity>

                    {/* Bulk Offline Audio Downloader */}
                    <TouchableOpacity
                      onPress={() => setShowDownloadAllModal(true)}
                      style={[styles.audioLoopBtn, { borderColor: theme.border, backgroundColor: theme.background }]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Download All Offline Audio"
                    >
                      <Ionicons name="cloud-download-outline" size={15} color={theme.textSecondary} />
                    </TouchableOpacity>

                    {/* Close / Collapse Player */}
                    <TouchableOpacity
                      onPress={() => {
                        if (player && audioStatus.playing) {
                          player.pause();
                        }
                        setShowAudioPlayer(false);
                      }}
                      style={[styles.audioCloseBtn, { borderColor: theme.border }]}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="close" size={16} color={theme.textSecondary} />
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {/* Verified Choir Mode Expandable Box */}
              {showChoirMode && verifiedSolfa ? (
                <View style={[styles.choirDetailsBox, { borderColor: theme.border, backgroundColor: theme.surfaceCard }]}>
                  <View style={styles.choirMetaRow}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={[styles.tuneTitleText, { color: theme.text }]}>
                        Tune: <Text style={{ color: theme.accentGold, fontWeight: '700' }}>{verifiedSolfa.tuneTitle}</Text>
                      </Text>
                      {verifiedSolfa.composerOrOrigin ? (
                        <Text style={[styles.composerText, { color: theme.textSecondary }]} numberOfLines={1}>
                          {verifiedSolfa.composerOrOrigin}
                        </Text>
                      ) : null}
                    </View>

                    <View
                      style={[
                        styles.scopeBadge,
                        {
                          backgroundColor:
                            verifiedSolfa.scope === 'incipit'
                              ? theme.primary + '18'
                              : theme.accentGold + '20',
                          borderColor:
                            verifiedSolfa.scope === 'incipit'
                              ? theme.primary + '40'
                              : theme.accentGold + '40',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.scopeBadgeText,
                          {
                            color:
                              verifiedSolfa.scope === 'incipit'
                                ? theme.primary
                                : theme.accentGold,
                          },
                        ]}
                      >
                        {verifiedSolfa.scopeLabel}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.solFaContainer}>
                    <View style={styles.keyTimeRow}>
                      <Text style={[styles.solFaKeyText, { color: theme.text }]}>
                        Key / Beat: <Text style={{ color: theme.accentGold, fontWeight: '700' }}>{verifiedSolfa.keySignature}</Text> • {verifiedSolfa.timeSignature}
                      </Text>
                      {verifiedSolfa.meterName ? (
                        <View style={[styles.meterTypeBadge, { backgroundColor: theme.borderLight }]}>
                          <Text style={[styles.meterTypeBadgeText, { color: theme.textSecondary }]}>
                            {verifiedSolfa.meterName}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={[styles.solFaScoreBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
                      <Text style={[styles.solFaScoreText, { color: theme.text }]}>
                        {verifiedSolfa.solfaNotation}
                      </Text>
                    </View>

                    {verifiedSolfa.notes || verifiedSolfa.tempoGuidance ? (
                      <Text style={[styles.solFaPatternNotes, { color: theme.textSecondary }]}>
                        💡 {verifiedSolfa.tempoGuidance ? `${verifiedSolfa.tempoGuidance}. ` : ''}{verifiedSolfa.notes || ''}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {hymn.scripture ? (
            <View style={[styles.scriptureCard, { backgroundColor: theme.scriptureBg }]}>
              <Text style={[styles.scriptureText, { color: theme.scriptureText }]}>
                “{hymn.scripture}”
              </Text>
            </View>
          ) : null}
        </View>

        {/* User's Personal Devotional Note */}
        {hymnNote && (
          <TouchableOpacity
            onPress={() => setShowNoteModal(true)}
            style={[styles.personalNoteCard, { backgroundColor: theme.surfaceCard, borderColor: theme.accentGold }]}
          >
            <View style={styles.personalNoteHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="journal" size={15} color={theme.accentGold} />
                <Text style={[styles.personalNoteTitle, { color: theme.accentGold }]}>
                  My Personal Note
                </Text>
              </View>
              <Text style={[styles.personalNoteEdit, { color: theme.primary }]}>Edit</Text>
            </View>
            <Text style={[styles.personalNoteText, { color: theme.text }]} numberOfLines={3}>
              {hymnNote.text}
            </Text>
            {hymnNote.tags && hymnNote.tags.length > 0 && (
              <View style={styles.personalNoteTagsRow}>
                {hymnNote.tags.map((t) => (
                  <View key={t} style={[styles.personalNoteTag, { backgroundColor: theme.borderLight }]}>
                    <Text style={[styles.personalNoteTagText, { color: theme.textSecondary }]}>#{t}</Text>
                  </View>
                ))}
              </View>
            )}
          </TouchableOpacity>
        )}

        {/* Story Behind the Hymn Card */}
        {hymnStory && (
          <View style={[styles.hymnStoryCard, { backgroundColor: theme.surfaceCard, borderColor: theme.border }]}>
            <TouchableOpacity
              onPress={() => setShowStory(!showStory)}
              style={styles.hymnStoryHeader}
              activeOpacity={0.7}
            >
              <View style={styles.hymnStoryTitleRow}>
                <View style={{ backgroundColor: theme.accentGold + '20', padding: 5, borderRadius: 8, marginRight: 4 }}>
                  <Text style={{ fontSize: 16 }}>📜</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={[styles.hymnStoryHeaderTitle, { color: theme.text }]}>
                      History & Origin of this Hymn
                    </Text>
                    <View
                      style={{
                        paddingHorizontal: 6,
                        paddingVertical: 1.5,
                        borderRadius: 4,
                        backgroundColor:
                          hymnStory.category === 'cs_heritage'
                            ? theme.accentGold
                            : theme.primary,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: '800',
                          color: hymnStory.category === 'cs_heritage' ? '#000000' : '#FFFFFF',
                        }}
                      >
                        {hymnStory.category === 'cs_heritage' ? 'C&S HERITAGE' : 'CLASSIC'}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.hymnStoryAuthor, { color: theme.textSecondary }]}>
                    By {hymnStory.author} {hymnStory.year ? `(${hymnStory.year})` : ''}
                  </Text>
                </View>
              </View>
              <Ionicons
                name={showStory ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={theme.accentGold}
              />
            </TouchableOpacity>

            {!showStory && (
              <TouchableOpacity
                onPress={() => setShowStory(true)}
                activeOpacity={0.8}
                style={{ paddingHorizontal: 14, paddingBottom: 12, paddingTop: 2 }}
              >
                <Text numberOfLines={2} style={[styles.hymnStoryText, { color: theme.textSecondary, marginBottom: 4 }]}>
                  {hymnStory.originStory}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.primary }}>
                  Read full history & spiritual takeaway ▾
                </Text>
              </TouchableOpacity>
            )}

            {showStory && (
              <View style={styles.hymnStoryBody}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      backgroundColor:
                        hymnStory.category === 'cs_heritage'
                          ? theme.accentGold + '20'
                          : theme.primary + '18',
                      borderWidth: 1,
                      borderColor:
                        hymnStory.category === 'cs_heritage'
                          ? theme.accentGold + '40'
                          : theme.primary + '35',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: '700',
                        color:
                          hymnStory.category === 'cs_heritage'
                            ? theme.accentGold
                            : theme.primary,
                      }}
                    >
                      {hymnStory.category === 'cs_heritage'
                        ? '👑 C&S Heritage Origin'
                        : '🌍 Classic Global Pillar'}
                    </Text>
                  </View>
                  {hymnStory.year ? (
                    <Text style={{ fontSize: 11, color: theme.textMuted, fontWeight: '600' }}>
                      Era: {hymnStory.year}
                    </Text>
                  ) : null}
                </View>

                {hymnStory.scriptureReference ? (
                  <Text style={[styles.hymnStoryScripture, { color: theme.accentGold }]}>
                    📖 {hymnStory.scriptureReference}
                  </Text>
                ) : null}

                <Text style={[styles.hymnStoryText, { color: theme.text }]}>
                  {hymnStory.originStory}
                </Text>

                {hymnStory.spiritualTakeaway ? (
                  <View style={[styles.hymnStoryTakeawayBox, { backgroundColor: theme.primary + '10', borderColor: theme.primary + '30' }]}>
                    <Text style={[styles.hymnStoryTakeawayLabel, { color: theme.primary }]}>
                      💡 Spiritual Takeaway
                    </Text>
                    <Text style={[styles.hymnStoryTakeawayText, { color: theme.textSecondary }]}>
                      {hymnStory.spiritualTakeaway}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        )}

        {/* Language Selector Bar (Yorùbá | English | Dual View) */}
        <View style={[styles.langBarContainer, { backgroundColor: theme.surfaceCard, borderColor: theme.border }]}>
          <View style={styles.langBarLeft}>
            <Ionicons name="language" size={15} color={theme.accentGold} />
            <Text style={[styles.langBarTitle, { color: theme.text }]}>Language:</Text>
          </View>
          <View style={[styles.langSegmentGroup, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <TouchableOpacity
              style={[
                styles.langSegmentBtn,
                languageMode === 'yoruba' && [styles.activeLangSegmentBtn, { backgroundColor: theme.primary }],
              ]}
              onPress={() => setLanguageMode('yoruba')}
            >
              <Text
                style={[
                  styles.langSegmentText,
                  { color: languageMode === 'yoruba' ? '#FFFFFF' : theme.textSecondary },
                ]}
              >
                Yorùbá
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.langSegmentBtn,
                languageMode === 'english' && [styles.activeLangSegmentBtn, { backgroundColor: theme.primary }],
              ]}
              onPress={() => setLanguageMode('english')}
            >
              <Text
                style={[
                  styles.langSegmentText,
                  { color: languageMode === 'english' ? '#FFFFFF' : theme.textSecondary },
                ]}
              >
                English {englishHymn ? '✓' : ''}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.langSegmentBtn,
                languageMode === 'dual' && [styles.activeLangSegmentBtn, { backgroundColor: theme.primary }],
              ]}
              onPress={() => setLanguageMode('dual')}
            >
              <Text
                style={[
                  styles.langSegmentText,
                  { color: languageMode === 'dual' ? '#FFFFFF' : theme.textSecondary },
                ]}
              >
                Dual View
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {languageMode === 'english' && !englishHymn && (
          <View style={[styles.noEnglishNotice, { backgroundColor: theme.primary + '12', borderColor: theme.primary + '30' }]}>
            <Ionicons name="information-circle-outline" size={18} color={theme.accentGold} />
            <Text style={[styles.noEnglishNoticeText, { color: theme.textSecondary }]}>
              English translation for this indigenous C&amp;S hymn is in preparation. Displaying original Yorùbá liturgical lyrics below.
            </Text>
          </View>
        )}

        {/* Stanzas */}
        <View style={styles.stanzasContainer}>
          {languageMode === 'english' && englishHymn ? (
            englishHymn.stanzas.map((stanza, idx) => (
              <View
                key={idx}
                style={[
                  styles.stanzaCard,
                  { backgroundColor: theme.surfaceCard, borderColor: theme.border },
                ]}
              >
                <View style={styles.stanzaHeader}>
                  <View style={[styles.stanzaBadge, { backgroundColor: theme.primary + '20' }]}>
                    <Text style={[styles.stanzaBadgeText, { color: theme.primary }]}>
                      {stanza.number}
                    </Text>
                  </View>

                  <View style={styles.stanzaActions}>
                    <TouchableOpacity
                      onPress={() =>
                        handleCopyStanza(
                          hymn.stanzas[idx] || { number: stanza.number, text: stanza.text, chorus: stanza.chorus || '' },
                          idx
                        )
                      }
                      style={[
                        styles.stanzaActionBtn,
                        {
                          backgroundColor: copiedStanza === stanza.number ? '#10B98118' : theme.surface,
                          borderColor: copiedStanza === stanza.number ? '#10B981' : theme.border,
                        },
                      ]}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      accessibilityLabel={`Copy verse ${stanza.number}`}
                    >
                      <Ionicons
                        name={copiedStanza === stanza.number ? 'checkmark' : 'copy-outline'}
                        size={12}
                        color={copiedStanza === stanza.number ? '#059669' : theme.textSecondary}
                      />
                      <Text
                        style={[
                          styles.stanzaActionText,
                          { color: copiedStanza === stanza.number ? '#059669' : theme.textSecondary },
                        ]}
                      >
                        {copiedStanza === stanza.number ? 'Copied' : 'Copy'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() =>
                        handleShareStanza(
                          hymn.stanzas[idx] || { number: stanza.number, text: stanza.text, chorus: stanza.chorus || '' },
                          idx
                        )
                      }
                      style={[styles.stanzaActionBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      accessibilityLabel={`Share verse ${stanza.number}`}
                    >
                      <Ionicons name="share-social-outline" size={12} color={theme.textSecondary} />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={[styles.stanzaText, { color: theme.text, fontSize, lineHeight: fontSize * 1.55 }]}>
                  {cleanStanzaText(stanza.text)}
                </Text>

                {cleanChorusText(stanza.chorus) ? (
                  <View style={[styles.chorusBox, { backgroundColor: theme.chorusBg, borderColor: theme.chorusBorder }]}>
                    <Text style={[styles.chorusHeader, { color: theme.accentGold }]}>Refrain:</Text>
                    <Text style={[styles.chorusText, { color: theme.text, fontSize: fontSize * 0.95, lineHeight: fontSize * 1.45 }]}>
                      {cleanChorusText(stanza.chorus)}
                    </Text>
                  </View>
                ) : null}
              </View>
            ))
          ) : (
            hymn.stanzas.map((stanza, idx) => {
              const engStanza = englishHymn?.stanzas[idx];
              return (
                <View
                  key={idx}
                  style={[
                    styles.stanzaCard,
                    { backgroundColor: theme.surfaceCard, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.stanzaHeader}>
                    <View style={[styles.stanzaBadge, { backgroundColor: theme.primary + '20' }]}>
                      <Text style={[styles.stanzaBadgeText, { color: theme.primary }]}>
                        {stanza.number}
                      </Text>
                    </View>

                    <View style={styles.stanzaActions}>
                      <TouchableOpacity
                        onPress={() => handleCopyStanza(stanza, idx)}
                        style={[
                          styles.stanzaActionBtn,
                          {
                            backgroundColor: copiedStanza === stanza.number ? '#10B98118' : theme.surface,
                            borderColor: copiedStanza === stanza.number ? '#10B981' : theme.border,
                          },
                        ]}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        accessibilityLabel={`Copy verse ${stanza.number}`}
                      >
                        <Ionicons
                          name={copiedStanza === stanza.number ? 'checkmark' : 'copy-outline'}
                          size={12}
                          color={copiedStanza === stanza.number ? '#059669' : theme.textSecondary}
                        />
                        <Text
                          style={[
                            styles.stanzaActionText,
                            { color: copiedStanza === stanza.number ? '#059669' : theme.textSecondary },
                          ]}
                        >
                          {copiedStanza === stanza.number ? 'Copied' : 'Copy'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleShareStanza(stanza, idx)}
                        style={[styles.stanzaActionBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
                        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        accessibilityLabel={`Share verse ${stanza.number}`}
                      >
                        <Ionicons name="share-social-outline" size={12} color={theme.textSecondary} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <Text style={[styles.stanzaText, { color: theme.text, fontSize, lineHeight: fontSize * 1.55 }]}>
                    {cleanStanzaText(stanza.text)}
                  </Text>

                  {/* Chorus if stanza has one */}
                  {cleanChorusText(stanza.chorus) ? (
                    <View style={[styles.chorusBox, { backgroundColor: theme.chorusBg, borderColor: theme.chorusBorder }]}>
                      <Text style={[styles.chorusHeader, { color: theme.accentGold }]}>Egbe:</Text>
                      <Text style={[styles.chorusText, { color: theme.text, fontSize: fontSize * 0.95, lineHeight: fontSize * 1.45 }]}>
                        {cleanChorusText(stanza.chorus)}
                      </Text>
                    </View>
                  ) : null}

                  {/* Dual Mode: Parallel English translation block */}
                  {languageMode === 'dual' && engStanza && (
                    <View style={[styles.dualEnglishBox, { backgroundColor: theme.primary + '10', borderColor: theme.accentGold }]}>
                      <View style={styles.dualHeader}>
                        <Ionicons name="globe-outline" size={12} color={theme.accentGold} />
                        <Text style={[styles.dualLabel, { color: theme.accentGold }]}>
                          English Translation
                        </Text>
                      </View>
                      <Text style={[styles.dualText, { color: theme.text, fontSize: fontSize * 0.92, lineHeight: fontSize * 1.48 }]}>
                        {cleanStanzaText(engStanza.text)}
                      </Text>
                      {cleanChorusText(engStanza.chorus) ? (
                        <View style={styles.dualChorusBox}>
                          <Text style={[styles.dualChorusLabel, { color: theme.accentGold }]}>Refrain:</Text>
                          <Text style={[styles.dualChorusText, { color: theme.textSecondary, fontSize: fontSize * 0.88, lineHeight: fontSize * 1.35 }]}>
                            {cleanChorusText(engStanza.chorus)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>

        {/* Amen Banner */}
        {cleanAmenText(hymn.amen) ? (
          <View style={[styles.amenBanner, { backgroundColor: theme.primary + '15', borderColor: theme.primary + '30' }]}>
            <Text style={[styles.amenText, { color: theme.primary }]}>
              {cleanAmenText(hymn.amen)}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom Prev / Next Bar */}
      <View
        onLayout={(e) => {
          const nextHeight = e.nativeEvent.layout.height;
          setBottomBarHeight((prev) => (prev !== nextHeight ? nextHeight : prev));
        }}
        style={[
          styles.bottomBar,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        {prev ? (
          <TouchableOpacity
            style={[styles.navButton, { borderColor: theme.border }]}
            onPress={() => {
              onSelectHymn(prev.id);
              scrollViewRef.current?.scrollTo({ y: 0, animated: false });
            }}
          >
            <Ionicons name="chevron-back" size={20} color={theme.primary} />
            <View style={styles.navTextCol}>
              <Text style={[styles.navSub, { color: theme.textMuted }]}>Preceding</Text>
              <Text style={[styles.navMain, { color: theme.text }]} numberOfLines={1}>
                {prev.hymn_number}
              </Text>
            </View>
          </TouchableOpacity>
        ) : (
          <View style={{ flex: 1 }} />
        )}

        {next ? (
          <TouchableOpacity
            style={[styles.navButton, styles.navNext, { borderColor: theme.border }]}
            onPress={() => {
              onSelectHymn(next.id);
              scrollViewRef.current?.scrollTo({ y: 0, animated: false });
            }}
          >
            <View style={[styles.navTextCol, { alignItems: 'flex-end' }]}>
              <Text style={[styles.navSub, { color: theme.textMuted }]}>Next</Text>
              <Text style={[styles.navMain, { color: theme.text }]} numberOfLines={1}>
                {next.hymn_number}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.primary} />
          </TouchableOpacity>
        ) : (
          <View style={{ flex: 1 }} />
        )}
      </View>

      {/* Floating Auto-Scroll Launch Pill (when toolbar is closed) */}
      {!isAutoScrollActive && (
        <TouchableOpacity
          style={[
            styles.floatingAutoScrollBtn,
            {
              backgroundColor: theme.primary,
              borderColor: theme.accentGold,
              bottom: autoScrollBottomOffset,
            },
          ]}
          onPress={() => {
            setIsAutoScrollActive(true);
            setIsAutoScrollPlaying(true);
          }}
          activeOpacity={0.85}
        >
          <Ionicons name="play" size={13} color="#FFFFFF" />
          <Text style={styles.floatingAutoScrollText}>Auto-Scroll</Text>
        </TouchableOpacity>
      )}

      {/* Floating Auto-Scroll Active Toolbar */}
      {isAutoScrollActive && (
        <View
          style={[
            styles.autoScrollPill,
            {
              backgroundColor: theme.surfaceCard,
              borderColor: theme.border,
              bottom: autoScrollBottomOffset,
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.autoScrollPlayBtn,
              { backgroundColor: isAutoScrollPlaying ? theme.accentGold : theme.primary },
            ]}
            onPress={() => setIsAutoScrollPlaying(!isAutoScrollPlaying)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name={isAutoScrollPlaying ? 'pause' : 'play'} size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.speedButtonGroup}>
            {[0.5, 1.0, 1.5, 2.0].map((s) => (
              <TouchableOpacity
                key={s}
                style={[
                  styles.speedBtn,
                  scrollSpeed === s && [
                    styles.activeSpeedBtn,
                    { backgroundColor: theme.primary + '20', borderColor: theme.accentGold },
                  ],
                ]}
                onPress={() => setScrollSpeed(s)}
              >
                <Text
                  style={[
                    styles.speedBtnText,
                    { color: scrollSpeed === s ? theme.accentGold : theme.textSecondary },
                  ]}
                >
                  {s}x
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={styles.autoScrollCloseBtn}
            onPress={() => {
              setIsAutoScrollPlaying(false);
              setIsAutoScrollActive(false);
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={20} color={theme.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* Add To Service Set Modal */}
      <AddToSetlistModal
        visible={showSetlistModal}
        hymnId={hymn.id}
        hymnNumber={hymn.hymn_number}
        hymnTitle={hymn.title}
        setlists={setlists}
        theme={theme}
        onClose={() => setShowSetlistModal(false)}
        onAddToSetlist={async (setlistId) => {
          await onAddToSetlist(setlistId, hymn.id);
          Alert.alert('Saved', `Added ${hymn.hymn_number} to Service Set!`);
        }}
        onCreateAndAdd={async (name, desc) => {
          await onCreateAndAddSetlist(name, desc, hymn.id);
          Alert.alert('Created & Added', `Service set "${name}" created with ${hymn.hymn_number}!`);
        }}
      />

      {/* Personal Devotional Note Modal */}
      <HymnNoteModal
        visible={showNoteModal}
        hymn={hymn}
        theme={theme}
        onClose={() => setShowNoteModal(false)}
        onNoteUpdated={setHymnNote}
      />

      {/* Hymn Metronome Modal */}
      <HymnMetronomeModal
        visible={showMetronomeModal}
        theme={theme}
        hymnTitle={`${hymn.hymn_number} • ${hymn.title}`}
        onClose={() => setShowMetronomeModal(false)}
      />

      {/* Bulk Offline Audio Downloader */}
      <DownloadAllTunesModal
        visible={showDownloadAllModal}
        theme={theme}
        onClose={() => setShowDownloadAllModal(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerWrapper: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    elevation: 2,
    zIndex: 10,
  },
  headerContent: {
    height: Platform.OS === 'ios' ? 56 : 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  headerBtn: {
    padding: 6,
    borderRadius: 20,
  },
  headerTitleBox: {
    flex: 1,
    alignItems: 'center',
  },
  headerHymnNum: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fontControlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fontLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  fontButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fontSizeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  fontSizeBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  fontSizeResetText: {
    fontSize: 12,
    fontWeight: '500',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  infoCard: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 14,
    fontWeight: '800',
  },
  catBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: 180,
  },
  catText: {
    fontSize: 12,
    fontWeight: '600',
  },
  addToSetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  addToSetChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  hymnTitle: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    letterSpacing: -0.3,
    marginBottom: 12,
  },
  meterCard: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
    width: '100%',
  },
  meterLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  meterVal: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  scriptureCard: {
    padding: 12,
    borderRadius: 12,
    marginTop: 2,
  },
  scriptureText: {
    fontSize: 13,
    fontWeight: '600',
    fontStyle: 'italic',
    lineHeight: 18,
  },
  stanzasContainer: {
    gap: 14,
  },
  stanzaCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
  },
  stanzaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  stanzaBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  stanzaBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  stanzaActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stanzaActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    gap: 4,
  },
  stanzaActionText: {
    fontSize: 11,
    fontWeight: '600',
  },
  stanzaText: {
    fontWeight: '500',
  },
  chorusBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 4,
  },
  chorusHeader: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4,
  },
  chorusText: {
    fontWeight: '500',
    fontStyle: 'italic',
  },
  amenBanner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 20,
    marginBottom: 10,
  },
  amenText: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 2,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  navButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  navNext: {
    justifyContent: 'flex-end',
  },
  navTextCol: {
    flex: 1,
  },
  navSub: {
    fontSize: 11,
    fontWeight: '500',
  },
  navMain: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 40,
    fontSize: 16,
  },
  floatingAutoScrollBtn: {
    position: 'absolute',
    bottom: 84,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 15,
    borderRadius: 24,
    borderWidth: 1,
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
    zIndex: 20,
  },
  floatingAutoScrollText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  autoScrollPill: {
    position: 'absolute',
    bottom: 84,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 30,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 25,
  },
  autoScrollPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  speedButtonGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  speedBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  activeSpeedBtn: {},
  speedBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  autoScrollCloseBtn: {
    padding: 6,
  },
  englishHymnSubTitle: {
    fontSize: 14,
    fontWeight: '600',
    fontStyle: 'italic',
    marginTop: 4,
    marginBottom: 6,
  },
  meterCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 8,
  },
  choirModeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  choirModeChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  choirDetailsBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    width: '100%',
  },
  audioPlayerCard: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    width: '100%',
    gap: 10,
  },
  audioPlayerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  audioPlayerTuneTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  audioPlayerComposer: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 1,
  },
  instrumentSelector: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    padding: 2,
  },
  instrumentBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  activeInstrumentBtn: {},
  instrumentBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  multiTuneSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  multiTuneLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  tuneChoiceChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  activeTuneChoiceChip: {},
  tuneChoiceText: {
    fontSize: 11,
  },
  audioControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  audioPlayBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioProgressContainer: {
    flex: 1,
    gap: 4,
  },
  audioProgressBarTrack: {
    height: 5,
    borderRadius: 2.5,
    width: '100%',
    overflow: 'hidden',
  },
  audioProgressBarFill: {
    height: '100%',
    borderRadius: 2.5,
  },
  audioTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  audioTimeText: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  audioLoopBtn: {
    padding: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioCloseBtn: {
    padding: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choirMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  tuneTitleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  composerText: {
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 1,
  },
  scopeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  scopeBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  keyTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 2,
  },
  meterTypeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  meterTypeBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  editionRefText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  solFaContainer: {
    gap: 6,
  },
  solFaKeyText: {
    fontSize: 12,
    fontWeight: '500',
  },
  solFaScoreBox: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginVertical: 4,
  },
  solFaScoreText: {
    fontSize: 12.5,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  solFaPatternNotes: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  langBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  langBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  langBarTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  langSegmentGroup: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  langSegmentBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  activeLangSegmentBtn: {},
  langSegmentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  noEnglishNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  noEnglishNoticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
  },
  dualEnglishBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  dualHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  dualLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  dualText: {
    fontWeight: '500',
  },
  dualChorusBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(212, 175, 55, 0.3)',
  },
  dualChorusLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  dualChorusText: {
    fontStyle: 'italic',
  },
  personalNoteCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  personalNoteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  personalNoteTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  personalNoteEdit: {
    fontSize: 12,
    fontWeight: '700',
  },
  personalNoteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  personalNoteTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  personalNoteTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  personalNoteTagText: {
    fontSize: 11,
    fontWeight: '600',
  },
  hymnStoryCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  hymnStoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
  },
  hymnStoryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 8,
  },
  hymnStoryHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  hymnStoryAuthor: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
    marginTop: 2,
  },
  hymnStoryBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150, 150, 150, 0.15)',
    paddingTop: 10,
  },
  hymnStoryScripture: {
    fontSize: 12,
    fontWeight: '600',
    fontStyle: 'italic',
    marginBottom: 8,
  },
  hymnStoryText: {
    fontSize: 13.5,
    lineHeight: 21,
    marginBottom: 10,
  },
  hymnStoryTakeawayBox: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  hymnStoryTakeawayLabel: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 2,
  },
  hymnStoryTakeawayText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
});
