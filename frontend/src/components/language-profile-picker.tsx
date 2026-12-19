// Language Profile Picker — modal reached from the Start screen's
// speaking-head chip. Shows the eight LIVE language profiles as a
// vertical list, each row labeled in its own language (e.g. "Profil
// Français", "中文档案"). Tapping a row activates that profile and
// flips the whole app's UI locale in lock-step via
// useActiveLanguageProfile().
//
// Blank / reserved profiles are deliberately omitted — writers
// shouldn't be offered a slot that hasn't shipped yet. The
// dedicated /languages screen still lists them for transparency.

import Feather from "@react-native-vector-icons/feather";
import { router } from "expo-router";
import { memo, useMemo } from "react";
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import {
  LANGUAGE_PROFILES,
  useActiveLanguageProfile,
} from "@/src/lib/language-profiles";
import { TIER_INFO } from "@/src/lib/iap";
import { useLicense } from "@/src/lib/license";
import { tierVersion } from "@/src/lib/tier";
import { colors } from "@/src/theme";

interface LanguageProfilePickerProps {
  visible: boolean;
  onClose: () => void;
}

// "Profile" word written in each of the eight supported languages.
// Kept alongside the picker (not in the i18n catalogs) because this
// one label has to stay in its OWN language regardless of what the
// app-wide locale currently is — that's the whole point of showing
// the picker: a writer who accidentally activated a locale they
// can't read must still recognize their mother tongue in the list.
const PROFILE_LABEL: Record<string, string> = {
  en: "English Profile",
  es: "Perfil en Español",
  fr: "Profil Français",
  de: "Deutsches Profil",
  pt: "Perfil Português",
  ru: "Русский профиль",
  hi: "हिन्दी प्रोफ़ाइल",
  zh: "中文档案",
};

function LanguageProfilePickerBase({
  visible,
  onClose,
}: LanguageProfilePickerProps) {
  const { activeId, setActive, isUnlocked } = useActiveLanguageProfile();
  const lic = useLicense();

  // Only live profiles (blank/reserved slots are hidden here).
  const rows = useMemo(
    () => LANGUAGE_PROFILES.filter((p) => p.status === "live"),
    [],
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        {/* Inner Pressable swallows taps so the sheet itself
            doesn't dismiss. */}
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>Language profile</Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={12}
              testID="language-picker-close"
            >
              <Feather name="x" size={20} color={colors.onSurface} />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Tap a profile to switch the app language. Each row reads in its
            own language. Locked languages open with the version shown.
          </Text>

          <View style={styles.list}>
            {rows.map((p) => {
              const isActive = p.id === activeId || (!activeId && p.id === "en");
              const locked = !isUnlocked(p.id);
              const tierName = TIER_INFO[p.slatedTier].name;
              return (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.row, isActive && styles.rowActive, locked && styles.rowLocked]}
                  onPress={async () => {
                    if (locked) {
                      // Languages open with their version: send the
                      // writer to Versions rather than switching.
                      Alert.alert(
                        `${p.name} comes with ${tierName}`,
                        `${p.name} opens with ${tierName} (${tierVersion(p.slatedTier)}). Pick that version or higher to use it.`,
                        [
                          { text: "Not now", style: "cancel" },
                          {
                            text: "See versions",
                            onPress: () => {
                              onClose();
                              router.push(
                                `/versions?firstRun=${lic.hasLicense ? "0" : "1"}` as any,
                              );
                            },
                          },
                        ],
                      );
                      return;
                    }
                    await setActive(p.id);
                    onClose();
                  }}
                  testID={`language-picker-row-${p.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={PROFILE_LABEL[p.id] ?? p.name}
                >
                  <Text style={styles.glyph}>{p.glyph}</Text>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.rowLabel,
                        isActive && styles.rowLabelActive,
                      ]}
                      numberOfLines={1}
                    >
                      {PROFILE_LABEL[p.id] ?? p.endonym}
                    </Text>
                    {p.endonym &&
                    !PROFILE_LABEL[p.id]?.includes(p.endonym) ? (
                      <Text style={styles.rowSubLabel} numberOfLines={1}>
                        {p.name}
                      </Text>
                    ) : null}
                  </View>
                  {locked ? (
                    <View style={styles.lockChip}>
                      <Feather name="lock" size={11} color={colors.muted} />
                      <Text style={styles.lockChipText}>{tierName}</Text>
                    </View>
                  ) : isActive ? (
                    <Feather
                      name="check"
                      size={16}
                      color={colors.brandPrimary}
                    />
                  ) : (
                    <Feather
                      name="chevron-right"
                      size={16}
                      color={colors.muted}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export const LanguageProfilePicker = memo(LanguageProfilePickerBase);

const styles = StyleSheet.create({
  rowLocked: {
    opacity: 0.6,
  },
  lockChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  lockChipText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 18,
    maxWidth: 420,
    alignSelf: "center",
    width: "100%",
    // Shadow (iOS) / elevation (Android) handled by the system
    // defaults for Modal content.
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  title: {
    color: colors.onSurface,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 14,
  },
  list: {
    gap: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: "rgba(214, 93, 40, 0.06)", // faint brand wash
  },
  glyph: {
    fontSize: 22,
  },
  rowLabel: {
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  rowLabelActive: {
    color: colors.brandPrimary,
  },
  rowSubLabel: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
    letterSpacing: 0.3,
  },
});
