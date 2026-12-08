import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemeColors } from '../constants/theme';
import { getHymnOfTheDay } from '../services/dailyHymnService';

interface DailyHymnCardProps {
  theme: ThemeColors;
  onPressHymn: (hymnId: number) => void;
}

export const DailyHymnCard: React.FC<DailyHymnCardProps> = React.memo(({ theme, onPressHymn }) => {
  const [collapsed, setCollapsed] = useState(false);
  const daily = getHymnOfTheDay();

  if (!daily || !daily.hymn) return null;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.primaryDark,
          borderColor: theme.accentGold + '99',
        },
      ]}
    >
      {/* Top Liturgical Gold Accent Strip */}
      <View style={[styles.goldAccentBar, { backgroundColor: theme.accentGold }]} />

      <View style={styles.cardInner}>
        {/* Top Banner Row */}
        <View style={styles.topRow}>
          <View style={styles.titleRow}>
            <View style={[styles.sunChip, { backgroundColor: theme.accentGold + '2A' }]}>
              <Ionicons name="sunny" size={14} color="#FCD34D" />
            </View>
            <Text style={styles.badgeLabel}>HYMN OF THE DAY</Text>
            <Text style={styles.dateText} numberOfLines={1}>
              • {daily.dateString}
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => setCollapsed(!collapsed)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.collapseBtn}
          >
            <Ionicons
              name={collapsed ? 'chevron-down' : 'chevron-up'}
              size={16}
              color="rgba(255, 255, 255, 0.85)"
            />
          </TouchableOpacity>
        </View>

        {!collapsed && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => onPressHymn(daily.hymn.id)}
            style={styles.contentBox}
          >
            <View style={styles.hymnHeaderRow}>
              <View style={styles.numberBadge}>
                <Text style={styles.numberText}>
                  {daily.hymn.hymn_number}
                </Text>
              </View>

              <View style={[styles.themePill, { backgroundColor: theme.accentGold + '26' }]}>
                <Text style={styles.themePillText} numberOfLines={1}>
                  {daily.themeTitle}
                </Text>
              </View>
            </View>

            <Text style={styles.hymnTitle} numberOfLines={2}>
              {daily.hymn.title}
            </Text>

            {daily.hymn.english_title ? (
              <Text style={styles.englishTitle} numberOfLines={1}>
                {daily.hymn.english_title}
              </Text>
            ) : null}

            {daily.verseExcerpt ? (
              <View style={[styles.excerptBox, { borderLeftColor: theme.accentGold }]}>
                <Text style={styles.verseExcerpt} numberOfLines={2}>
                  "{daily.verseExcerpt}"
                </Text>
              </View>
            ) : null}

            <View style={styles.actionFooter}>
              <View style={[styles.actionButton, { backgroundColor: theme.accentGold }]}>
                <Text style={styles.actionText}>Read & Sing Hymn</Text>
                <Ionicons name="arrow-forward" size={14} color="#111827" />
              </View>
            </View>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 8,
    borderRadius: 16,
    borderWidth: 1.5,
    overflow: 'hidden',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  goldAccentBar: {
    height: 3.5,
    width: '100%',
  },
  cardInner: {
    padding: 15,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    paddingRight: 8,
  },
  sunChip: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#FCD34D',
  },
  dateText: {
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.72)',
    flexShrink: 1,
  },
  collapseBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentBox: {
    marginTop: 12,
  },
  hymnHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  numberBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  numberText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  themePill: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 7,
    maxWidth: 210,
  },
  themePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FDE68A',
  },
  hymnTitle: {
    fontSize: 17.5,
    fontWeight: '800',
    lineHeight: 23,
    color: '#FFFFFF',
    marginBottom: 3,
  },
  englishTitle: {
    fontSize: 13,
    fontWeight: '600',
    fontStyle: 'italic',
    color: '#FDE68A',
    marginBottom: 8,
  },
  excerptBox: {
    borderLeftWidth: 2.5,
    paddingLeft: 10,
    marginTop: 2,
    marginBottom: 12,
  },
  verseExcerpt: {
    fontSize: 13,
    lineHeight: 19,
    fontStyle: 'italic',
    color: 'rgba(255, 255, 255, 0.86)',
  },
  actionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 20,
  },
  actionText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#111827',
  },
});
