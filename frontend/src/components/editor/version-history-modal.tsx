// Version history modal. Lists prior snapshots for the current
// document, filtered by the writer's tier retention window:
//
//   Blueprint — 30 days
//   Author    — 60 days
//   Studio    — 90 days
//   Carpet    — 120 days
//
// Snapshots older than the window are hidden behind a lock chip
// that routes to the paywall. Restore copies the picked snapshot
// back onto the doc (server first snapshots the current state so
// a wrong restore is reversible).

import Feather from "@react-native-vector-icons/feather";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { api, type DocumentVersionSummary } from "@/src/lib/api";
import { type Tier } from "@/src/lib/iap";
import { colors } from "@/src/theme";
import { AppFlatList as FlatList } from "@/src/components/app-flat-list";

// Retention window per tier (days).
export const VERSION_RETENTION_DAYS: Record<Tier, number> = {
  blueprint: 30,
  author: 60,
  studio: 90,
  carpet: 120,
};

interface Props {
  visible: boolean;
  onClose: () => void;
  documentId: string;
  effectiveTier: Tier;
  onLockedTap?: () => void;
  onRestored?: () => void;
  /** Saves waiting edits first, so they can be restored too. */
  beforeRestore?: () => Promise<boolean>;
}

function humanTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const secs = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  const days = Math.floor(secs / 86400);
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: days > 300 ? "numeric" : undefined,
  });
}

export function VersionHistoryModal({
  visible,
  onClose,
  documentId,
  effectiveTier,
  onLockedTap,
  onRestored,
  beforeRestore,
}: Props) {
  const qc = useQueryClient();
  const retentionDays = VERSION_RETENTION_DAYS[effectiveTier];
  const retentionMs = retentionDays * 24 * 60 * 60 * 1000;

  const { data, isLoading } = useQuery({
    queryKey: ["document-versions", documentId],
    queryFn: () => api.listVersions(documentId),
    enabled: visible,
  });

  const { visible: visibleVersions, lockedCount } = useMemo(() => {
    const now = Date.now();
    const cutoff = now - retentionMs;
    const list = data ?? [];
    const vis: DocumentVersionSummary[] = [];
    let locked = 0;
    for (const v of list) {
      const t = new Date(v.created_at).getTime();
      if (t >= cutoff) vis.push(v);
      else locked += 1;
    }
    return { visible: vis, lockedCount: locked };
  }, [data, retentionMs]);

  const restore = useMutation({
    mutationFn: async (versionId: string) => {
      if (beforeRestore && !(await beforeRestore())) {
        throw new Error("Your latest changes could not be saved, so nothing was restored.");
      }
      return api.restoreVersion(documentId, versionId);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["document", documentId] });
      await qc.invalidateQueries({ queryKey: ["documents"] });
      await qc.invalidateQueries({ queryKey: ["document-versions", documentId] });
      onRestored?.();
      onClose();
    },
    onError: (e: any) => {
      Alert.alert("Restore failed", e?.message ?? "Please try again.");
    },
  });

  const confirmRestore = (v: DocumentVersionSummary) => {
    Alert.alert(
      "Restore this version?",
      `The current draft will be snapshotted first, then replaced with the ${humanTime(v.created_at)} version.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          style: "destructive",
          onPress: () => restore.mutate(v.id),
        },
      ],
    );
  };

  return (
    <Modal
      transparent
      visible={visible}
      animationType={Platform.OS === "ios" ? "slide" : "fade"}
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>VERSION HISTORY</Text>
              <Text style={styles.title}>
                {retentionDays}-day retention · your tier
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={12}>
              <Feather name="x" size={20} color={colors.onSurface} />
            </TouchableOpacity>
          </View>

          <Text style={styles.copy}>
            Every save creates a snapshot (min 60s apart). Restore reverts
            the doc; a fresh snapshot of the current state is saved first.
          </Text>

          {isLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.brandPrimary} />
            </View>
          ) : visibleVersions.length === 0 ? (
            <View style={styles.emptyBox}>
              <Feather name="clock" size={22} color={colors.muted} />
              <Text style={styles.emptyText}>
                No snapshots yet. Keep writing — the first will land after
                you make an edit and pause.
              </Text>
            </View>
          ) : (
            <FlatList
              data={visibleVersions}
              keyExtractor={(v) => v.id}
              style={{ maxHeight: 420 }}
              renderItem={({ item }) => (
                <View style={styles.row} testID={`version-row-${item.id}`}>
                  <View style={styles.rowIcon}>
                    <Feather
                      name="git-commit"
                      size={14}
                      color={colors.brandPrimary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {item.title || "Untitled"} · {humanTime(item.created_at)}
                    </Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {item.word_count} word{item.word_count === 1 ? "" : "s"}
                      {item.content_preview
                        ? ` · ${item.content_preview.slice(0, 60)}`
                        : ""}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => confirmRestore(item)}
                    style={styles.restoreBtn}
                    testID={`version-restore-${item.id}`}
                    disabled={restore.isPending}
                  >
                    <Feather
                      name="rotate-ccw"
                      size={12}
                      color={colors.onBrandPrimary}
                    />
                    <Text style={styles.restoreBtnText}>Restore</Text>
                  </TouchableOpacity>
                </View>
              )}
            />
          )}

          {lockedCount > 0 ? (
            <TouchableOpacity
              style={styles.lockedBanner}
              onPress={onLockedTap}
              testID="version-locked-banner"
            >
              <Feather name="lock" size={13} color={colors.brandPrimary} />
              <Text style={styles.lockedText}>
                {lockedCount} older snapshot{lockedCount === 1 ? "" : "s"}
                {" "}beyond your {retentionDays}-day window. Upgrade to see more history.
              </Text>
              <Feather
                name="chevron-right"
                size={14}
                color={colors.brandPrimary}
              />
            </TouchableOpacity>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 30,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 1.4,
    fontWeight: "800",
    marginBottom: 3,
  },
  title: {
    color: colors.onSurface,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  copy: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 12,
  },
  loading: { paddingVertical: 40, alignItems: "center" },
  emptyBox: {
    paddingVertical: 30,
    alignItems: "center",
    gap: 10,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 13,
    textAlign: "center",
    paddingHorizontal: 20,
    lineHeight: 19,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.divider,
  },
  rowIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: {
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
  rowMeta: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  restoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  restoreBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  lockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  lockedText: {
    flex: 1,
    color: colors.onBrandTertiary,
    fontSize: 11,
    lineHeight: 15,
  },
});
