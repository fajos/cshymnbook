import React, { useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, Hymn } from '../types/hymn';
import { ThemeColors } from '../constants/theme';
import { getHymnsByCategory } from '../services/hymnService';
import { HymnCardRow } from '../components/HymnCard';
import { Header } from '../components/Header';
import { usePreservedScroll } from '../hooks/usePreservedScroll';

interface CategoryDetailScreenProps {
  category: Category;
  theme: ThemeColors;
  favorites: number[];
  isActive?: boolean;
  onBack: () => void;
  onSelectHymn: (hymnId: number) => void;
  onToggleFavorite: (hymnId: number) => void;
}

export const CategoryDetailScreen: React.FC<CategoryDetailScreenProps> = React.memo(({
  category,
  theme,
  favorites,
  isActive = true,
  onBack,
  onSelectHymn,
  onToggleFavorite,
}) => {
  const {
    flatListRef,
    showScrollTop,
    handleScroll,
    handleScrollBeginDrag,
    scrollToTop,
  } = usePreservedScroll<Hymn>({ isActive, scrollTopThreshold: 300 });

  const categoryHymns = useMemo(() => getHymnsByCategory(category.id), [category.id]);
  const favoritesSet = useMemo(() => new Set(favorites), [favorites]);

  const keyExtractor = useCallback((item: Hymn) => item.id.toString(), []);

  const renderHymnItem = useCallback(
    ({ item }: { item: Hymn }) => (
      <HymnCardRow
        hymn={item}
        theme={theme}
        isFavorite={favoritesSet.has(item.id)}
        onSelectHymn={onSelectHymn}
        onToggleFavorite={onToggleFavorite}
      />
    ),
    [theme, favoritesSet, onSelectHymn, onToggleFavorite]
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Header
        title={category.name}
        subtitle={`${category.range} • ${categoryHymns.length} Hymns`}
        theme={theme}
        showBack
        onBack={onBack}
        safeAreaTop
      />

      {/* Banner */}
      <View style={[styles.banner, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.badge, { backgroundColor: theme.primary + '15' }]}>
          <Text style={[styles.badgeText, { color: theme.primary }]}>
            {category.number}
          </Text>
        </View>
        <View style={styles.bannerContent}>
          <Text style={[styles.bannerTitle, { color: theme.text }]}>
            {category.name}
          </Text>
          <Text style={[styles.bannerRange, { color: theme.accentGold }]}>
            Range: {category.range}
          </Text>
        </View>
      </View>

      {/* Hymns List */}
      <FlatList
        ref={flatListRef}
        data={categoryHymns}
        extraData={favoritesSet}
        keyExtractor={keyExtractor}
        renderItem={renderHymnItem}
        onScroll={handleScroll}
        onScrollBeginDrag={handleScrollBeginDrag}
        scrollEventThrottle={16}
        contentContainerStyle={styles.listContent}
        initialNumToRender={15}
        removeClippedSubviews={false}
      />

      {/* Floating Back to Top Button */}
      {showScrollTop && (
        <TouchableOpacity
          style={[
            styles.scrollTopButton,
            { backgroundColor: theme.primary },
          ]}
          onPress={scrollToTop}
          activeOpacity={0.85}
          delayPressIn={100}
          accessibilityLabel="Back to top"
        >
          <Ionicons name="arrow-up" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  badgeText: {
    fontSize: 18,
    fontWeight: '800',
  },
  bannerContent: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 4,
  },
  bannerRange: {
    fontSize: 13,
    fontWeight: '600',
  },
  listContent: {
    paddingBottom: 40,
  },
  scrollTopButton: {
    position: 'absolute',
    right: 18,
    bottom: 28,
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    zIndex: 99,
  },
});
