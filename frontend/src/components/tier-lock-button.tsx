// Stands in for a control the writer's version doesn't include. Says
// which version has it and opens the versions page.

import Feather from "@react-native-vector-icons/feather";
import { router } from "expo-router";
import { Text, TouchableOpacity } from "react-native";

import { FEATURE_TIER, type FeatureKey } from "@/src/lib/entitlements";
import { TIER_INFO } from "@/src/lib/iap";
import { makeStyles, useTheme } from "@/src/theme";

export function openVersions() {
  router.push("/versions?firstRun=0" as any);
}

export function TierLockButton({
  feature,
  onPress = openVersions,
}: {
  feature: FeatureKey;
  onPress?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const name = TIER_INFO[FEATURE_TIER[feature]].name;
  return (
    <TouchableOpacity
      style={styles.btn}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Comes with ${name}. See versions`}
      testID={`tier-lock-${feature}`}
    >
      <Feather name="lock" size={13} color={colors.brandPrimary} />
      <Text style={styles.text}>Comes with {name}</Text>
    </TouchableOpacity>
  );
}

const useStyles = makeStyles((colors) => ({
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surface,
  },
  text: {
    color: colors.brandPrimary,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
}));
