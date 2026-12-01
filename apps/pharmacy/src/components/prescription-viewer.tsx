import { Image } from 'expo-image';
import { ChevronLeft, ChevronRight, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react-native';
import { Modal, Pressable, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const BUTTON_STEP = 1.5;

/**
 * Full-screen prescription viewer: pinch or double-tap to zoom, drag to move
 * around a zoomed page, and +/− buttons for a mouse or an emulator.
 *
 * Handwriting is the whole reason this exists: a thumbnail cannot be read, and
 * a pharmacist who cannot read the prescription cannot quote it.
 */
export function PrescriptionViewer({
  uris,
  index,
  onIndexChange,
  onClose,
}: {
  uris: readonly string[];
  /** Which page is open; `null` keeps the viewer closed. */
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const open = index !== null;
  const uri = open ? uris[index] : undefined;

  return (
    <Modal visible={open} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
        <View
          className="flex-row items-center justify-between gap-2 px-4 pb-2"
          style={{ paddingTop: insets.top + 8 }}>
          <Text className="text-white">
            Ordonnance{uris.length > 1 && index !== null ? ` — page ${index + 1}/${uris.length}` : ''}
          </Text>
          <ToolbarButton label="Fermer" icon={X} onPress={onClose} />
        </View>

        {/* Keyed by page so each page opens unzoomed. */}
        {uri ? <ZoomableImage key={uri} uri={uri} /> : null}

        {uris.length > 1 && index !== null ? (
          <View
            className="flex-row items-center justify-center gap-6 pt-2"
            style={{ paddingBottom: insets.bottom + 12 }}>
            <ToolbarButton
              label="Page précédente"
              icon={ChevronLeft}
              disabled={index === 0}
              onPress={() => onIndexChange(index - 1)}
            />
            <ToolbarButton
              label="Page suivante"
              icon={ChevronRight}
              disabled={index === uris.length - 1}
              onPress={() => onIndexChange(index + 1)}
            />
          </View>
        ) : (
          <View style={{ height: insets.bottom + 12 }} />
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomableImage({ uri }: { uri: string }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  const width = useSharedValue(0);
  const height = useSharedValue(0);

  /** Keeps the page edge from being dragged past the edge of the screen. */
  function clampTo(s: number) {
    'worklet';
    const maxX = (width.get() * (s - 1)) / 2;
    const maxY = (height.get() * (s - 1)) / 2;
    x.set(Math.min(maxX, Math.max(-maxX, x.get())));
    y.set(Math.min(maxY, Math.max(-maxY, y.get())));
  }

  function zoomTo(s: number) {
    'worklet';
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
    const maxX = (width.get() * (next - 1)) / 2;
    const maxY = (height.get() * (next - 1)) / 2;
    scale.set(withTiming(next));
    savedScale.set(next);
    x.set(withTiming(Math.min(maxX, Math.max(-maxX, x.get()))));
    y.set(withTiming(Math.min(maxY, Math.max(-maxY, y.get()))));
    savedX.set(Math.min(maxX, Math.max(-maxX, savedX.get())));
    savedY.set(Math.min(maxY, Math.max(-maxY, savedY.get())));
  }

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      scale.set(Math.min(MAX_SCALE, Math.max(MIN_SCALE * 0.8, savedScale.get() * e.scale)));
    },
    onDeactivate: () => {
      'worklet';
      const settled = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale.get()));
      scale.set(withTiming(settled));
      savedScale.set(settled);
      clampTo(settled);
      savedX.set(x.get());
      savedY.set(y.get());
    },
  });

  const pan = usePanGesture({
    // Two fingers belong to the pinch; one finger moves a zoomed page.
    maxPointers: 1,
    onUpdate: (e) => {
      'worklet';
      if (savedScale.get() <= 1) return;
      x.set(savedX.get() + e.translationX);
      y.set(savedY.get() + e.translationY);
      clampTo(scale.get());
    },
    onDeactivate: () => {
      'worklet';
      savedX.set(x.get());
      savedY.set(y.get());
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: () => {
      'worklet';
      if (savedScale.get() > 1) {
        scale.set(withTiming(1));
        savedScale.set(1);
        x.set(withTiming(0));
        y.set(withTiming(0));
        savedX.set(0);
        savedY.set(0);
      } else {
        zoomTo(DOUBLE_TAP_SCALE);
      }
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  return (
    <View className="flex-1">
      <GestureDetector gesture={gesture}>
        <View
          className="flex-1 overflow-hidden"
          onLayout={(e) => {
            width.set(e.nativeEvent.layout.width);
            height.set(e.nativeEvent.layout.height);
          }}>
          <Animated.View style={[{ flex: 1 }, animatedStyle]}>
            <Image
              source={{ uri }}
              style={{ flex: 1 }}
              contentFit="contain"
              accessibilityLabel="Ordonnance agrandie"
            />
          </Animated.View>
        </View>
      </GestureDetector>

      <View className="flex-row items-center justify-center gap-4 pt-3">
        <ToolbarButton label="Dézoomer" icon={ZoomOut} onPress={() => zoomTo(savedScale.get() / BUTTON_STEP)} />
        <ToolbarButton
          label="Taille d’origine"
          icon={RotateCcw}
          onPress={() => {
            zoomTo(1);
            x.set(withTiming(0));
            y.set(withTiming(0));
            savedX.set(0);
            savedY.set(0);
          }}
        />
        <ToolbarButton label="Zoomer" icon={ZoomIn} onPress={() => zoomTo(savedScale.get() * BUTTON_STEP)} />
      </View>
      <Text className="pt-2 text-center text-white/60" variant="small">
        Pincez ou touchez deux fois pour zoomer, glissez pour vous déplacer.
      </Text>
    </View>
  );
}

function ToolbarButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: typeof X;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      className={`h-12 w-12 items-center justify-center rounded-full bg-white/15 active:bg-white/25 ${disabled ? 'opacity-40' : ''}`}>
      <Icon as={icon} size={24} className="text-white" />
    </Pressable>
  );
}
