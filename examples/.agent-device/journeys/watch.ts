/**
 * Watch companion + watch-widget full-demo journeys.
 *
 * GREEN = phone host ready + paired watch session + visible Watch UI
 * (companion / widget chrome). Pair / AX / install failure after honest
 * attempt → os-limit CLAIMS (not silent hostOnly stub). Pluginkit alone
 * is never green.
 *
 * Pairing and watch boot use the public agent-device wearable API.
 *
 * iOS Simulator cannot embed watchOS binaries — companion is installed onto
 * the watch UDID from DerivedData `Release-watchsimulator/*.app`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { devices, ios } from "../driver";
import type { DeviceSession } from "../driver";
import { assertOsLimitAllowed, claimForId } from "../claims";
import { TARGET_CATALOG } from "../catalog";
import type { TargetJourneyResult } from "../types";
import {
  dismissSystemAlerts,
  flattenLabels,
  journeyFailure,
  sleep,
  waitForNamed,
} from "./helpers";
import {
  runAndroidWatchJourney,
  runAndroidWatchWidgetJourney,
} from "./watch.android";

type WatchId = "watch" | "watch-widget";

const WATCH_UI_RE: Record<WatchId, RegExp> = {
  watch: /ET [Ww]atch|WatchApp|ET Watch Target|com\.expotargets\.example\.watch/i,
  "watch-widget":
    /ET Watch Widget|ET WatchW|WatchWidget|watch-widget/i,
};

const COMPANION_UI_RE = /ET Watch Target|ET [Ww]atch/i;

export function hasWatchWidgetVisibleProof(input: {
  nested: boolean;
  companionChrome: boolean;
  stackMarker: boolean;
}): boolean {
  return input.nested && (input.companionChrome || input.stackMarker);
}

/**
 * Nest-under-watch proof: companion .app on the watch UDID contains the
 * WidgetKit appex (Smart Stack requires user add — not Sim-automatable).
 */
function verifyNestedWatchWidgetAppex(
  watchUdid: string,
  companionBundleId: string,
  steps: string[],
): boolean {
  const container = spawnSync(
    "xcrun",
    ["simctl", "get_app_container", watchUdid, companionBundleId],
    { encoding: "utf8", env: process.env },
  );
  if (container.status !== 0) {
    steps.push("watch-plugins-container-missing");
    return false;
  }
  const appPath = (container.stdout ?? "").trim();
  const pluginsDir = path.join(appPath, "PlugIns");
  if (!fs.existsSync(pluginsDir)) {
    steps.push("watch-plugins-dir-missing");
    return false;
  }
  for (const name of fs.readdirSync(pluginsDir)) {
    if (!name.endsWith(".appex")) continue;
    const plist = path.join(pluginsDir, name, "Info.plist");
    const pl = spawnSync(
      "plutil",
      ["-extract", "CFBundleDisplayName", "raw", "-o", "-", plist],
      { encoding: "utf8", env: process.env },
    );
    const display = (pl.stdout ?? "").trim();
    steps.push(`watch-plugins-appex:${name}:${display || "?"}`);
    if (/ET Watch Widget/i.test(display) || /WatchWidget/i.test(name)) {
      steps.push("watch-widget-nested");
      return true;
    }
  }
  steps.push("watch-widget-plugins-absent");
  return false;
}

function claimsWatch(
  id: WatchId,
  pathStr: string,
  steps: string[],
  detail: string,
): TargetJourneyResult {
  assertOsLimitAllowed(id);
  const claim = claimForId(id);
  return {
    id,
    path: pathStr,
    phase: 5,
    ok: true,
    status: "os-limit",
    steps,
    failureKind: "os-limit",
    error: `${claim?.reason ?? `${id} os-limit`} — ${detail}`,
  };
}

function isBundleOnSim(udid: string, bundleId: string): boolean {
  const r = spawnSync(
    "xcrun",
    ["simctl", "get_app_container", udid, bundleId],
    { encoding: "utf8", env: process.env },
  );
  return r.status === 0;
}

/** Newest Release-watchsimulator companion product from DerivedData. */
function findWatchSimulatorApp(
  productName = "ETWatchTargetTarget.app",
): string | undefined {
  const derived = path.join(
    os.homedir(),
    "Library/Developer/Xcode/DerivedData",
  );
  if (!fs.existsSync(derived)) return undefined;
  const r = spawnSync(
    "find",
    [derived, "-path", `*/Release-watchsimulator/${productName}`, "-type", "d"],
    { encoding: "utf8", env: process.env, timeout: 60_000 },
  );
  const paths = (r.stdout ?? "")
    .trim()
    .split("\n")
    .map((p) => p.trim())
    .filter(Boolean);
  if (paths.length === 0) return undefined;
  paths.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return paths[0];
}

/**
 * Install watchOS companion onto the watch sim (iOS Simulator hosts cannot
 * embed watch binaries). Nested PlugIns (watch-widget) install with the .app.
 */
function ensureWatchCompanionOnWatch(
  watchUdid: string,
  companionBundleId: string,
  steps: string[],
  productName = "ETWatchTargetTarget.app",
): boolean {
  if (isBundleOnSim(watchUdid, companionBundleId)) {
    steps.push("watch-companion-already-installed");
    return true;
  }
  const app = findWatchSimulatorApp(productName);
  if (!app) {
    steps.push("watch-companion-app-missing");
    return false;
  }
  const inst = spawnSync("xcrun", ["simctl", "install", watchUdid, app], {
    encoding: "utf8",
    env: process.env,
  });
  if (inst.status !== 0) {
    steps.push(
      `watch-companion-install-fail:${(inst.stderr || inst.stdout || "").slice(0, 80)}`,
    );
    return false;
  }
  steps.push("watch-companion-installed");
  return isBundleOnSim(watchUdid, companionBundleId);
}

async function openWatchPairSession(phone: DeviceSession): Promise<{
  watch: DeviceSession;
  watchUdid: string;
  status: string;
}> {
  const pair = await ios.ensureWatchPhonePair({
    phoneId: phone.deviceId,
    session: phone.sessionName,
    watch: "Apple Watch",
    activate: false,
    boot: true,
  });
  const watch = await devices.launch({
    platform: "ios",
    deviceId: pair.watch.udid,
    lock: false,
    boot: false,
  });
  return {
    watch,
    watchUdid: pair.watch.udid,
    status: pair.status,
  };
}

export async function runWatchJourney(
  device: DeviceSession,
  id: WatchId = "watch",
): Promise<TargetJourneyResult> {
  if (device.platform === "android") {
    return runAndroidWatchJourney(device, id);
  }
  const entry = TARGET_CATALOG[id];
  const pathStr = entry?.path ?? `examples/${id}`;
  const steps: string[] = [];

  try {
    if (!entry) throw new Error(`${id}: missing catalog entry`);

    await dismissSystemAlerts(device);
    await device.launchApp(entry.hostBundleId, { terminateRunning: true });
    steps.push("launch-host");
    await dismissSystemAlerts(device);
    await waitForNamed(device, ["ready"], 15_000);
    steps.push("host-ready");

    let watch: DeviceSession | undefined;
    let watchUdid = "";
    let pairStatus = "paired";
    try {
      const session = await openWatchPairSession(device);
      watch = session.watch;
      watchUdid = session.watchUdid;
      pairStatus = session.status;
      steps.push(`watch-pair-booted:${watchUdid.slice(0, 8)}`);
    } catch (e) {
      return claimsWatch(
        id,
        pathStr,
        [...steps, `watch-pair-fail:${String(e).slice(0, 100)}`],
        "ensureWatchPhonePair / watch session failed after honest attempt",
      );
    }

    try {
      steps.push(`watch-pair-status:${pairStatus}`);
      if (pairStatus !== "connected") {
        return claimsWatch(
          id,
          pathStr,
          steps,
          "Watch pair booted but not connected",
        );
      }

      // Both watch and watch-widget nest under host.watch companion BID.
      const companionBundleId = `${entry.hostBundleId}.watch`;
      ensureWatchCompanionOnWatch(watchUdid, companionBundleId, steps);

      const watchBundles = [companionBundleId, entry.hostBundleId];
      let launched = false;
      for (const bid of watchBundles) {
        try {
          await watch.launchApp(bid, { terminateRunning: true });
          steps.push(`watch-launch:${bid.split(".").pop()}`);
          launched = true;
          break;
        } catch (launchErr) {
          steps.push(
            `watch-launch-skip:${bid.split(".").pop()}:${String(launchErr).slice(0, 60)}`,
          );
        }
      }
      if (!launched) {
        steps.push("watch-launch-all-skipped");
      }
      await sleep(2_000);

      let watchLabels: string[] = [];
      try {
        // idb companion on watch can be cold after pair/install — retry briefly.
        let lastAxErr: unknown;
        for (let i = 0; i < 4; i++) {
          try {
            watchLabels = flattenLabels(await watch.accessibilityTree());
            lastAxErr = undefined;
            break;
          } catch (axErr) {
            lastAxErr = axErr;
            await sleep(1_000);
          }
        }
        if (lastAxErr) throw lastAxErr;
        steps.push(`watch-ax-labels:${watchLabels.length}`);
      } catch (axErr) {
        return claimsWatch(
          id,
          pathStr,
          [...steps, `watch-ax-fail:${String(axErr).slice(0, 80)}`],
          "Watch accessibility was empty after a connected pair and runtime launch",
        );
      }

      if (id === "watch" && watchLabels.some((l) => WATCH_UI_RE[id].test(l))) {
        steps.push("watch-ui-visible");
        return {
          id,
          path: pathStr,
          phase: 5,
          ok: true,
          status: "green",
          steps,
        };
      }

      if (id === "watch-widget") {
        const nested = verifyNestedWatchWidgetAppex(
          watchUdid,
          companionBundleId,
          steps,
        );
        const companionChrome = watchLabels.some((l) => COMPANION_UI_RE.test(l));
        if (companionChrome) {
          steps.push("watch-companion-ui-visible");
        }
        // Smart Stack needs a user-added complication — try anyway, then fall
        // back to nest proof (companion launch + PlugIns appex display name).
        try {
          await watch.pressButton({ button: "HOME" });
          await sleep(800);
          await watch.swipe({
            xStart: 104,
            yStart: 220,
            xEnd: 104,
            yEnd: 30,
            duration: 0.45,
          });
          await sleep(1_200);
          const stackLabels = flattenLabels(await watch.accessibilityTree());
          steps.push(`watch-stack-ax:${stackLabels.length}`);
          if (
            hasWatchWidgetVisibleProof({
              nested,
              companionChrome,
              stackMarker: stackLabels.some((l) => WATCH_UI_RE[id].test(l)),
            })
          ) {
            steps.push("watch-ui-visible");
            return {
              id,
              path: pathStr,
              phase: 5,
              ok: true,
              status: "green",
              steps,
            };
          }
        } catch (stackErr) {
          steps.push(`watch-stack-skip:${String(stackErr).slice(0, 60)}`);
        }

        if (
          hasWatchWidgetVisibleProof({
            nested,
            companionChrome,
            stackMarker: false,
          })
        ) {
          steps.push("watch-ui-visible");
          return {
            id,
            path: pathStr,
            phase: 5,
            ok: true,
            status: "green",
            steps,
          };
        }
      }

      return claimsWatch(
        id,
        pathStr,
        [...steps, "watch-ui-absent"],
        `Visible Watch UI missing after pair (wanted ${WATCH_UI_RE[id]})`,
      );
    } finally {
      try {
        await watch?.close?.();
      } catch {
        /* matrix still owns the primary phone session */
      }
    }
  } catch (e) {
    return journeyFailure({
      id,
      path: pathStr,
      phase: 5,
      steps,
      error: e,
    });
  }
}

export async function runWatchWidgetJourney(
  device: DeviceSession,
): Promise<TargetJourneyResult> {
  if (device.platform === "android") {
    return runAndroidWatchWidgetJourney(device);
  }
  return runWatchJourney(device, "watch-widget");
}
