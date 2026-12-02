import { useRef, useState, useCallback, useEffect } from 'react';
import {
  FlatList,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';

interface UsePreservedScrollOptions {
  isActive?: boolean;
  scrollTopThreshold?: number;
}

/**
 * Preserves FlatList scroll offset across overlay navigation, tab switches,
 * and spurious single-frame resets to 0 on Android/Fabric.
 */
export function usePreservedScroll<T>({
  isActive = true,
  scrollTopThreshold = 350,
}: UsePreservedScrollOptions) {
  const flatListRef = useRef<FlatList<T>>(null);
  const savedOffsetRef = useRef<number>(0);
  const liveOffsetRef = useRef<number>(0);
  const isProgrammaticScrollTopRef = useRef<boolean>(false);
  const isActiveRef = useRef<boolean>(isActive);
  const wasActiveRef = useRef<boolean>(isActive);
  const [showScrollTop, setShowScrollTop] = useState(false);

  isActiveRef.current = isActive;

  useEffect(() => {
    const justBecameActive = !wasActiveRef.current && isActive;
    wasActiveRef.current = isActive;

    if (!justBecameActive || savedOffsetRef.current <= 20) {
      return;
    }

    const targetOffset = savedOffsetRef.current;
    let cancelled = false;

    const restore = () => {
      if (cancelled || !isActiveRef.current || isProgrammaticScrollTopRef.current) {
        return;
      }
      flatListRef.current?.scrollToOffset({
        offset: targetOffset,
        animated: false,
      });
      const shouldShow = targetOffset > scrollTopThreshold;
      setShowScrollTop((prev) => (prev !== shouldShow ? shouldShow : prev));
    };

    const rafId = requestAnimationFrame(restore);
    const timeoutId = setTimeout(restore, 60);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
    };
  }, [isActive, scrollTopThreshold]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetY = Math.max(0, event.nativeEvent.contentOffset.y);
      liveOffsetRef.current = offsetY;

      if (isProgrammaticScrollTopRef.current) {
        if (offsetY <= 20) {
          isProgrammaticScrollTopRef.current = false;
        }
        return;
      }

      if (!isActiveRef.current) {
        return;
      }

      // Guard against unexpected single-frame snaps to 0 while scrolled down
      if (offsetY === 0 && savedOffsetRef.current > 300) {
        const targetOffset = savedOffsetRef.current;
        requestAnimationFrame(() => {
          if (
            isActiveRef.current &&
            !isProgrammaticScrollTopRef.current &&
            liveOffsetRef.current < 20 &&
            targetOffset > 300
          ) {
            flatListRef.current?.scrollToOffset({
              offset: targetOffset,
              animated: false,
            });
          }
        });
        return;
      }

      savedOffsetRef.current = offsetY;
      const shouldShow = offsetY > scrollTopThreshold;
      setShowScrollTop((prev) => (prev !== shouldShow ? shouldShow : prev));
    },
    [scrollTopThreshold]
  );

  const resetToTop = useCallback((animated: boolean) => {
    isProgrammaticScrollTopRef.current = animated;
    savedOffsetRef.current = 0;
    liveOffsetRef.current = 0;
    flatListRef.current?.scrollToOffset({ offset: 0, animated });
    setShowScrollTop(false);
    if (animated) {
      setTimeout(() => {
        isProgrammaticScrollTopRef.current = false;
      }, 400);
    }
  }, []);

  const handleScrollBeginDrag = useCallback(() => {
    isProgrammaticScrollTopRef.current = false;
  }, []);

  const scrollToTop = useCallback(() => {
    resetToTop(true);
  }, [resetToTop]);

  return {
    flatListRef,
    showScrollTop,
    handleScroll,
    handleScrollBeginDrag,
    scrollToTop,
    resetToTop,
  };
}
