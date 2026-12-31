import { classifyDeployment, type DeploymentPosture } from "./deployment-mode";
import { getStorageStatus } from "./storage";

function operatorForcedDemo(): boolean {
  if (typeof process === "undefined") return false;
  // Dynamic key so the bundler cannot inline a build-time value.
  const name = ["INTELLIRAG", "PUBLIC", "DEMO"].join("_");
  const raw = process.env?.[name]?.trim().toLowerCase();
  return raw === "1" || raw === "true";
}

/** Posture for the running process. Database reachability is checked by /api/health only. */
export function currentPosture(databaseReachable?: boolean): DeploymentPosture {
  return classifyDeployment({
    storage: getStorageStatus(),
    databaseReachable,
    forceDemo: operatorForcedDemo(),
  });
}

/**
 * May this process keep what a visitor typed? On the shared demo everybody is served by the same few workers, and
 * a kept question used to come back as a suggestion, a recent trace or a cached answer for the next person. There,
 * nothing is kept. On your own machine, or with your own database, it's yours.
 */
export const keepsWhatVisitorsType = (): boolean => currentPosture().mode === "product";
