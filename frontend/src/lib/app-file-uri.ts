import * as FileSystem from "expo-file-system/legacy";

/**
 * A saved file:// address, corrected for today's app folder.
 *
 * iOS moves the app to a new folder on every update, so an address
 * stored before the update points nowhere even though the file came
 * along. `folder` is the file's own folder under documentDirectory.
 */
export function currentFileUri(saved: string, folder: string): string {
  const at = saved.lastIndexOf(`/${folder}/`);
  if (at === -1 || !saved.startsWith("file:") || !FileSystem.documentDirectory) return saved;
  return FileSystem.documentDirectory + saved.slice(at + 1);
}
