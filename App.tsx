import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Platform,
  BackHandler,
  Keyboard,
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
import { HYMN_STORIES } from './src/constants/hymnStories';
import { hymns, categories } from './src/services/hymnService';
import { AboutModal } from './src/components/AboutModal';
import { OnboardingModal } from './src/components/OnboardingModal';
import { ForceUpdateModal } from './src/components/ForceUpdateModal';
import { versionService, VersionCheckResult } from './src/services/versionService';

// Keep native splash screen visible only briefly while local preferences load
SplashScreen.preventAutoHideAsync().catch(() => {});

const TOTAL_HYMN_STORIES = Object.keys(HYMN_STORIES).length;

type Tab = 'hymns' | 'categories' | 'histories' | 'liturgy' | 'favorites';

interface ErrorBoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Something went wrong</Text>
          <Text style={styles.errorSubtitle}>
            Please tap below to reload C&amp;S Hymn Book.
          </Text>
          <TouchableOpacity
            style={styles.errorButton}
            onPress={() => this.setState({ hasError: false })}
          >
            <Text style={styles.errorButtonText}>Reload App</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const [activeTab, setActiveTab] = useState<Tab>('hymns');
  const [visitedTabs, setVisitedTabs] = useState<Record<Tab, boolean>>({
    hymns: true,
    categories: false,
    histories: false,
    liturgy: false,
    favorites: false,
  });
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

  // Track background-downloaded Expo OTA updates so the user can apply them safely with one tap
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

  const handleSelectTab = useCallback((tab: Tab) => {
    setActiveTab(tab);
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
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

  // Load saved preferences quickly and dismiss splash immediately (never block splash on network)
  useEffect(() => {
    let splashHidden = false;
    const hideSplashOnce = () => {
      if (splashHidden) return;
      splashHidden = true;
      SplashScreen.hideAsync().catch(() => {});
    };

    const maxSplashTimer = setTimeout(hideSplashOnce, 1500);

    (async () => {
      try {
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
      } catch {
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
        return `${TOTAL_HYMN_STORIES} Stories & Seraphic Heritage`;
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

        {/* Screen Content - Fixed child layout so ReactViewGroup never mutates sibling indices */}
        <View style={styles.body} collapsable={false}>
          {/* Tab 1: Hymns */}
          <View
            collapsable={false}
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

          {/* Tab 2: Categories (lazy-mounted on first visit to keep cold start fast) */}
          <View
            collapsable={false}
            pointerEvents={activeTab === 'categories' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'categories' ? styles.visible : styles.hidden,
            ]}
          >
            {visitedTabs.categories ? (
              <CategoryListScreen
                theme={theme}
                onSelectCategory={(cat) => setSelectedCategory(cat)}
              />
            ) : null}
          </View>

          {/* Tab 3: Hymn Histories (lazy-mounted on first visit) */}
          <View
            collapsable={false}
            pointerEvents={activeTab === 'histories' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'histories' ? styles.visible : styles.hidden,
            ]}
          >
            {visitedTabs.histories ? (
              <HymnHistoriesScreen
                theme={theme}
                favorites={favorites}
                onSelectHymn={handleSelectHymn}
                onToggleFavorite={handleToggleFavorite}
              />
            ) : null}
          </View>

          {/* Tab 4: Liturgy (lazy-mounted on first visit) */}
          <View
            collapsable={false}
            pointerEvents={activeTab === 'liturgy' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'liturgy' ? styles.visible : styles.hidden,
            ]}
          >
            {visitedTabs.liturgy ? (
              <SpecialLiturgyScreen
                theme={theme}
                favorites={favorites}
                onSelectHymn={handleSelectHymn}
                onToggleFavorite={handleToggleFavorite}
              />
            ) : null}
          </View>

          {/* Tab 5: Favorites & Setlists (lazy-mounted on first visit) */}
          <View
            collapsable={false}
            pointerEvents={activeTab === 'favorites' ? 'auto' : 'none'}
            style={[
              styles.tabContainer,
              activeTab === 'favorites' ? styles.visible : styles.hidden,
            ]}
          >
            {visitedTabs.favorites ? (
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
            ) : null}
          </View>

          {/* Persistent overlay host at end of body so sibling indices never shift on Android */}
          <View style={styles.otaBannerHost} pointerEvents="box-none" collapsable={false}>
            {hasUnappliedUpdate && !dismissedOtaBanner && !__DEV__ && Platform.OS !== 'web' ? (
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
            ) : null}
          </View>
        </View>

        {/* Bottom Tab Navigation Bar */}
        <View style={[styles.bottomTabs, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
          <TouchableOpacity
            style={styles.tabItem}
            onPress={() => handleSelectTab('hymns')}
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
            onPress={() => handleSelectTab('categories')}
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
            onPress={() => handleSelectTab('histories')}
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
                <Text style={{ fontSize: 7.5, fontWeight: '900', color: '#000000' }}>{TOTAL_HYMN_STORIES}</Text>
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
            onPress={() => handleSelectTab('liturgy')}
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
            onPress={() => handleSelectTab('favorites')}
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

        {/* Category Detail Screen (Persistent overlay host so SafeAreaView child indices never shift) */}
        <View
          style={[StyleSheet.absoluteFill, { zIndex: 90, elevation: selectedCategory !== null ? 90 : 0 }]}
          pointerEvents={selectedCategory !== null ? 'auto' : 'none'}
          collapsable={false}
        >
          {selectedCategory !== null ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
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
          ) : null}
        </View>

        {/* Hymn Detail Screen (Persistent overlay host over everything) */}
        <View
          style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: selectedHymnId !== null ? 100 : 0 }]}
          pointerEvents={selectedHymnId !== null ? 'auto' : 'none'}
          collapsable={false}
        >
          {selectedHymnId !== null ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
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
          ) : null}
        </View>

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

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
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
  otaBannerHost: {
    position: 'absolute',
    top: 10,
    left: 16,
    right: 16,
    zIndex: 110,
    elevation: 10,
  },
  otaBanner: {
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
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#0F172A',
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorSubtitle: {
    fontSize: 14,
    color: '#CBD5E1',
    marginBottom: 20,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorButton: {
    backgroundColor: '#D4AF37',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 10,
  },
  errorButtonText: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '700',
  },
});
