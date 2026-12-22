// Keeps writers who haven't bought a version out of the app.
//
// MEE has no free version and no trial. Until a version is bought (or
// restored), only the screens needed to buy it are reachable: Start,
// Versions, the EULA, About, the guide and the font licences. Any
// other route, including a deep link such as mee://editor/..., sends
// the writer back to Start, whose Start button opens Versions.

import { router, useSegments } from "expo-router";
import { useEffect } from "react";

import { useLicense } from "@/src/lib/license";

const OPEN_ROUTES = new Set(["", "index", "start", "versions", "eula", "about", "docs", "licenses"]);

export function LicenseGuard() {
  const lic = useLicense();
  const segments = useSegments() as string[];
  const first = segments[0] ?? "";

  useEffect(() => {
    if (lic.loading || lic.hasLicense) return;
    if (OPEN_ROUTES.has(first)) return;
    router.replace("/start");
  }, [lic.loading, lic.hasLicense, first]);

  return null;
}
