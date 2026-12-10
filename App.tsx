import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Platform,
  BackHandler,
  Keyboard,
  AppState,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Category, ThemeMode, Setlist } from './src/types/hymn';
import { THEMES } from './src/constants/theme';
import { storageService } from './src/services/storageService';
import { Header } from './src/components/Header';
import { HymnListScreen } from './src/screens/HymnListScreen';
import { CategoryListScreen } from './src/screens/CategoryListScreen';
import { CategoryDetailScreen } from './src/screens/CategoryDetailScreen';
import { HymnDetailScreen } from './src/screens/HymnDetailScreen';
import { FavoritesScreen } from './src/screens/FavoritesScreen';
import { SpecialLiturgyScreen } from './src/screens/SpecialLiturgyScreen';
import { HymnHistoriesScreen } from './src/screens/HymnHistoriesScreen';
import { getAllHymnStories } from './src/constants/hymnStories';
import { hymns, categories } from './src/services/hymnService';
import { AboutModal } from './src/components/AboutModal';
import { OnboardingModal } from './src/components/OnboardingModal';
import { ForceUpdateModal } from './src/components/ForceUpdateModal';
import { versionService, VersionCheckResult } from './src/services/versionService';
import { updateService } from './src/services/updateService';

// Keep native splash screen visible until preferences load and any ready OTA update applies
SplashScreen.preventAutoHideAsync().catch(() => {});

type Tab = 'hymns' | 'categories' | 'histories' | 'liturgy' | 'favorites';

export default function App() {
  const totalHymnStories = getAllHymnStories().length;
  const [activeTab, setActiveTab] = useState<Tab>('hymns');
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [fontSize, setFontSize] = useState<number>(18);
  const [favorites, setFavorites] = useState<number[]>([]);
  const [setlists, setSetlists] = useState<Setlist[]>([]);

  // Navigation stack states
  const [selectedHymnId, setSelectedHymnId] = useState<number | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Minimum App Version / Force Update state
  const [versionCheck, setVersionCheck] = useState<VersionCheckResult | null>(null);
  const [dismissedSoftUpdate, setDismissedSoftUpdate] = useState(false);

  // Track background-downloaded Expo OTA updates so they apply cleanly without force-closing
  const { isUpdatePending, downloadedUpdate, currentlyRunning } = Updates.useUpdates();
  const hasUnappliedUpdate = Boolean(
    isUpdatePending &&
      downloadedUpdate &&
      (downloadedUpdate.type === Updates.UpdateInfoType.ROLLBACK
        ? !currentlyRunning.isEmbeddedLaunch
        : Boolean(
            downloadedUpdate.updateId &&
              downloadedUpdate.updateId !== currentlyRunning.updateId
          ))
  );
  const [dismissedOtaBanner, setDismissedOtaBanner] = useState(false);
  const hasUnappliedUpdateRef = useRef(hasUnappliedUpdate);
  const appStateRef = useRef(AppState.currentState);
  hasUnappliedUpdateRef.current = hasUnappliedUpdate;

  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasBackground = appStateRef.current === 'background';
      appStateRef.current = nextState;
      if (wasBackground && nextState === 'active' && hasUnappliedUpdateRef.current) {
        Updates.reloadAsync().catch(() => {});
      }
    });
    return () => subscription.remove();
  }, []);

  // Check remote minimum app version on launch
  useEffect(() => {
    (async () => {
      try {
        const res = await versionService.checkVersion();
        if (res.checked && (res.isHardUpdateRequired || res.isSoftUpdateAvailable)) {
          setVersionCheck(res);
        }
      } catch {}
    })();
  }, []);

  // Load saved preferences and apply any ready OTA update before dismissing splash
  useEffect(() => {
    let splashHidden = false;
    const hideSplashOnce = () => {
      if (splashHidden) return;
      splashHidden = true;
      SplashScreen.hideAsync().catch(() => {});
    };

    const maxSplashTimer = setTimeout(hideSplashOnce, 11000);

    (async () => {
      try {
        const prefsPromise = (async () => {
          const [savedTheme, savedSize, savedFavs, savedSets, onboardingDone] =
            await Promise.all([
              storageService.getTheme(),
              storageService.getFontSize(),
              storageService.getFavorites(),
              storageService.getSetlists(),
              storageService.hasCompletedOnboarding(),
            ]);

          setThemeMode(savedTheme);
          setFontSize(savedSize);
          setFavorites(savedFavs);
          setSetlists(savedSets);
          if (!onboardingDone) {
            setShowOnboarding(true);
          }
        })();

        await Promise.allSettled([
          prefsPromise,
          updateService.applyUpdateOnLaunch(),
        ]);
      } finally {
        clearTimeout(maxSplashTimer);
        hideSplashOnce();
      }
    })();

    return () => {
      clearTimeout(maxSplashTimer);
    };
  }, []);

  const handleCompleteOnboarding = useCallback(async () => {
    setShowOnboarding(false);
    await storageService.setOnboardingCompleted();
  }, []);

  // Hardware back button support on Android
  useEffect(() => {
    const onHardwareBack = () => {
      if (versionCheck?.isHardUpdateRequired) {
        return true;
      }
      if (showOnboarding) {
        handleCompleteOnboarding();
        return true;
      }
      if (showAboutModal) {
        setShowAboutModal(false);
        return true;
      }
      if (selectedHymnId !== null) {
        setSelectedHymnId(null);
        return true;
      }
      if (selectedCategory !== null) {
        setSelectedCategory(null);
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
    return () => subscription.remove();
  }, [showOnboarding, handleCompleteOnboarding, showAboutModal, selectedHymnId, selectedCategory]);

  const theme = THEMES[themeMode];

  const handleToggleFavorite = useCallback(async (hymnId: number) => {
    const isNowFav = await storageService.toggleFavorite(hymnId);
    setFavorites((prev) =>
      isNowFav ? [...prev, hymnId] : prev.filter((id) => id !== hymnId)
    );
  }, []);

  const handleChangeTheme = async (newTheme: ThemeMode) => {
    setThemeMode(newTheme);
    await storageService.setTheme(newTheme);
  };

  const handleChangeFontSize = async (newSize: number) => {
    setFontSize(newSize);
    await storageService.setFontSize(newSize);
  };

  const handleSelectHymn = useCallback(async (hymnId: number) => {
    Keyboard.dismiss();
    setSelectedHymnId(hymnId);
    await storageService.addRecent(hymnId);
  }, []);

  // Setlist operations
  const handleCreateSetlist = async (name: string, description?: string) => {
    const created = await storageService.createSetlist(name, description);
    setSetlists((prev) => [created, ...prev]);
  };

  const handleDeleteSetlist = async (id: string) => {
    await storageService.deleteSetlist(id);
    setSetlists((prev) => prev.filter((s) => s.id !== id));
  };

  const handleAddHymnToSet = async (setlistId: string, hymnId: number) => {
    await storageService.addHymnToSetlist(setlistId, hymnId);
    const updated = await storageService.getSetlists();
    setSetlists(updated);
  };

  const handleRemoveHymnFromSet = async (setlistId: string, hymnId: number) => {
    await storageService.removeHymnFromSetlist(setlistId, hymnId);
    const updated = await storageService.getSetlists();
    setSetlists(updated);
  };

  const handleCreateAndAddSetlist = async (name: string, description?: string, hymnId?: number) => {
    const created = await storageService.createSetlist(name, description);
    if (hymnId) {
      await storageService.addHymnToSetlist(created.id, hymnId);
    }
    const updated = await storageService.getSetlists();
    setSetlists(updated);
  };

  const handleCreateSetlistWithHymns = async (
    name: string,
    description?: string,
    hymnIds: number[] = []
  ) => {
    await storageService.createSetlistWithHymns(name, description, hymnIds);
    const updated = await storageService.getSetlists();
    setSetlists(updated);
  };

  // Header Title for tab view
  const getHeaderTitle = () => {
    switch (activeTab) {
      case 'hymns':
        return 'C&S Hymn Book';
      case 'categories':
        return 'Hymn Categories';
      case 'histories':
        return 'Hymn Histories';
      case 'liturgy':
        return 'Special Liturgy';
      case 'favorites':
        return 'Favorites & Sets';
    }
  };

  const getHeaderSubtitle = () => {
    switch (activeTab) {
      case 'hymns':
        return `Orin Mimo K&S (${hymns.length} Hymns)`;
      case 'categories':
        return `${categories.length} Liturgical Sections`;
      case 'histories':
        return `${totalHymnStories} Stories & Seraphic Heritage`;
      case 'liturgy':
        return 'Akunleko, Isoji, Psalms & Creeds';
      case 'favorites':
        return `${favorites.length} Saved • ${setlists.length} Sets`;
    }
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.surface }]}>
        <StatusBar style={theme.statusBar} />

        {/* Top App Header */}
        <Header
          title={getHeaderTitle()}
          subtitle={getHeaderSubtitle()}
          theme={theme}
          rightActions={[
            {
              icon:
                themeMode === 'dark'
                  ? 'moon'
                  : themeMode === 'sepia'
                  ? 'book'
                  : 'sunny',
              onPress: () => {
                const cycle: ThemeMode[] = ['light', 'dark', 'sepia'];
                const nextIdx = (cycle.indexOf(themeMode) + 1) % cycle.length;
                handleChangeTheme(cycle[nextIdx]);
              },
              color: theme.accentGold,
            },
            {
              icon: 'information-circle-outline',
              onPress: () => setShowAboutModal(true),
              color: theme.accentGold,
            },
          ]}
        />

        {/* Screen Content - Fixed layout boundaries so child FlatLists never resize or lose scroll state */}
        <View style={styles.body}>
          {/* Floating OTA Update Ready Banner (appears only when a newer unapplied update finishes downloading) */}
          {hasUnappliedUpdate && !dismissedOtaBanner && !__DEV__ && Platform.OS !== 'web' && (
            <View
              style={[
                styles.otaBanner,
                {
                  backgroundColor: theme.primaryDark,
                  borderColor: theme.accentGold,
                },
              ]}
            >
              <TouchableOpacity
                style={styles.otaBannerMain}
                activeOpacity={0.85}
                onPress={() => {
                  Updates.reloadAsync().catch(() => {});
                }}
              >
                <Ionicons name="sparkles" size={16} color="#FCD34D" />
                <Text style={styles.otaBannerText} numberOfLines={1}>
                  New hymn update ready — tap to apply
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setDismissedOtaBanner(true)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.otaBannerClose}
              >
                <Ionicons name="close" size={16} color="rgba(255, 255, 255, 0.8)" />
              </TouchableOpacity>
            </View>
          )}

          {/* Tab 1: Hymns */}
          <View
            pointerEvents={activeTab === 'hymns' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'hymns' ? styles.visible : styles.hidden,
            ]}
          >
            <HymnListScreen
              theme={theme}
              favorites={favorites}
              isActive={activeTab === 'hymns' && selectedHymnId === null && selectedCategory === null}
              onSelectHymn={handleSelectHymn}
              onToggleFavorite={handleToggleFavorite}
            />
          </View>

          {/* Tab 2: Categories */}
          <View
            pointerEvents={activeTab === 'categories' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'categories' ? styles.visible : styles.hidden,
            ]}
          >
            <CategoryListScreen
              theme={theme}
              onSelectCategory={(cat) => setSelectedCategory(cat)}
            />
          </View>

          {/* Tab 3: Hymn Histories */}
          <View
            pointerEvents={activeTab === 'histories' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'histories' ? styles.visible : styles.hidden,
            ]}
          >
            <HymnHistoriesScreen
              theme={theme}
              favorites={favorites}
              onSelectHymn={handleSelectHymn}
              onToggleFavorite={handleToggleFavorite}
            />
          </View>

          {/* Tab 4: Liturgy */}
          <View
            pointerEvents={activeTab === 'liturgy' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'liturgy' ? styles.visible : styles.hidden,
            ]}
          >
            <SpecialLiturgyScreen
              theme={theme}
              favorites={favorites}
              onSelectHymn={handleSelectHymn}
              onToggleFavorite={handleToggleFavorite}
            />
          </View>

          {/* Tab 5: Favorites & Setlists */}
          <View
            pointerEvents={activeTab === 'favorites' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'favorites' ? styles.visible : styles.hidden,
            ]}
          >
            <FavoritesScreen
              theme={theme}
              favorites={favorites}
              setlists={setlists}
              onSelectHymn={handleSelectHymn}
              onToggleFavorite={handleToggleFavorite}
              onCreateSetlist={handleCreateSetlist}
              onDeleteSetlist={handleDeleteSetlist}
              onAddHymnToSet={handleAddHymnToSet}
              onRemoveHymnFromSet={handleRemoveHymnFromSet}
              onCreateSetlistWithHymns={handleCreateSetlistWithHymns}
            />
          </View>
        </View>

        {/* Bottom Tab Navigation Bar */}
        <View style={[styles.bottomTabs, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => setActiveTab('hymns')}
          >
            <Ionicons
              name={activeTab === 'hymns' ? 'book' : 'book-outline'}
              size={21}
              color={activeTab === 'hymns' ? theme.primary : theme.textMuted}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'hymns' ? theme.primary : theme.textMuted },
              ]}
            >
              Hymns
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => setActiveTab('categories')}
          >
            <Ionicons
              name={activeTab === 'categories' ? 'grid' : 'grid-outline'}
              size={21}
              color={activeTab === 'categories' ? theme.primary : theme.textMuted}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'categories' ? theme.primary : theme.textMuted },
              ]}
            >
              Categories
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => setActiveTab('histories')}
          >
            <View style={{ position: 'relative' }}>
              <Ionicons
                name={activeTab === 'histories' ? 'library' : 'library-outline'}
                size={21}
                color={activeTab === 'histories' ? theme.primary : theme.textMuted}
              />
              <View
                style={{
                  position: 'absolute',
                  top: -3,
                  right: -9,
                  backgroundColor: theme.accentGold,
                  paddingHorizontal: 3.5,
                  paddingVertical: 1,
                  borderRadius: 4,
                }}
              >
                <Text style={{ fontSize: 7.5, fontWeight: '900', color: '#000000' }}>{totalHymnStories}</Text>
              </View>
            </View>
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'histories' ? theme.primary : theme.textMuted },
              ]}
            >
              Histories
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => setActiveTab('liturgy')}
          >
            <Ionicons
              name={activeTab === 'liturgy' ? 'flame' : 'flame-outline'}
              size={21}
              color={activeTab === 'liturgy' ? theme.primary : theme.textMuted}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'liturgy' ? theme.primary : theme.textMuted },
              ]}
            >
              Liturgy
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => setActiveTab('favorites')}
          >
            <Ionicons
              name={activeTab === 'favorites' ? 'heart' : 'heart-outline'}
              size={21}
              color={activeTab === 'favorites' ? theme.primary : theme.textMuted}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'favorites' ? theme.primary : theme.textMuted },
              ]}
            >
              Saved
            </Text>
          </TouchableOpacity>
        </View>

        {/* Category Detail Screen (Full-Screen Overlay over tabs) */}
        {selectedCategory !== null && (
          <View style={[StyleSheet.absoluteFill, { zIndex: 90, elevation: 90, backgroundColor: theme.background }]}>
            <CategoryDetailScreen
              category={selectedCategory}
              theme={theme}
              favorites={favorites}
              isActive={selectedHymnId === null}
              onBack={() => setSelectedCategory(null)}
              onSelectHymn={handleSelectHymn}
              onToggleFavorite={handleToggleFavorite}
            />
          </View>
        )}

        {/* Hymn Detail Screen (Full-Screen Overlay over everything) */}
        {selectedHymnId !== null && (
          <View style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: 100, backgroundColor: theme.background }]}>
            <HymnDetailScreen
              hymnId={selectedHymnId}
              theme={theme}
              themeMode={themeMode}
              fontSize={fontSize}
              isFavorite={favorites.includes(selectedHymnId)}
              setlists={setlists}
              onBack={() => setSelectedHymnId(null)}
              onSelectHymn={handleSelectHymn}
              onToggleFavorite={handleToggleFavorite}
              onChangeTheme={handleChangeTheme}
              onChangeFontSize={handleChangeFontSize}
              onAddToSetlist={handleAddHymnToSet}
              onCreateAndAddSetlist={handleCreateAndAddSetlist}
            />
          </View>
        )}

        {/* In-App About, Privacy Policy & Terms Modal */}
        <AboutModal
          visible={showAboutModal}
          theme={theme}
          onClose={() => setShowAboutModal(false)}
          onOpenOnboarding={() => {
            setShowAboutModal(false);
            setShowOnboarding(true);
          }}
        />

        {/* First-Launch / Replayable Onboarding Tour */}
        <OnboardingModal
          visible={showOnboarding}
          theme={theme}
          onComplete={handleCompleteOnboarding}
        />

        {/* Minimum App Version / Force Update Blocking Modal */}
        {versionCheck && (
          <ForceUpdateModal
            visible={
              versionCheck.isHardUpdateRequired ||
              (!dismissedSoftUpdate && versionCheck.isSoftUpdateAvailable)
            }
            theme={theme}
            currentVersion={versionCheck.currentVersion}
            minimumVersion={versionCheck.minimumVersion}
            title={versionCheck.title}
            message={versionCheck.message}
            storeUrl={versionCheck.storeUrl}
            isHardUpdate={versionCheck.isHardUpdateRequired}
            onDismissSoftUpdate={() => setDismissedSoftUpdate(true)}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  body: {
    flex: 1,
    position: 'relative',
  },
  tabContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  visible: {
    opacity: 1,
    zIndex: 1,
  },
  hidden: {
    opacity: 0,
    zIndex: -1,
  },
  bottomTabs: {
    flexDirection: 'row',
    height: Platform.OS === 'ios' ? 70 : 60,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: Platform.OS === 'ios' ? 16 : 4,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  otaBanner: {
    position: 'absolute',
    top: 10,
    left: 16,
    right: 16,
    zIndex: 110,
    elevation: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
  },
  otaBannerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 8,
  },
  otaBannerText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  otaBannerClose: {
    padding: 2,
  },
});
