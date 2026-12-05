import { describe, expect, test } from "bun:test";
import type { AccessibilityNode, DeviceSession } from "./driver";
import { screenPointForProbeHit, tapProbeHit } from "./suite";

const container: AccessibilityNode = {
  type: "Other",
  identifier: "ShareSheet.RemoteContainerView",
  frame: { x: 9, y: 501.67, width: 384, height: 363.33 },
};
// iOS 27: the remote subtree's root sits at (0,0) with the container's size.
const remoteRoot: AccessibilityNode = {
  type: "Other",
  frame: { x: 0, y: 0, width: 384, height: 363.33 },
};
const etShareCell: AccessibilityNode = {
  type: "Cell",
  label: "ET Share",
  frame: { x: 107.33, y: 107.67, width: 82, height: 120.33 },
};

function fakeDevice(
  tree: AccessibilityNode[],
  platform: "ios" | "android" = "ios",
): DeviceSession & { acts: unknown[] } {
  const acts: unknown[] = [];
  return {
    platform,
    acts,
    accessibilityTree: async () => tree,
    capturePointEvidence: async (point: unknown, _node: unknown, kind: unknown) => {
      acts.push({ evidence: point, kind });
      return undefined;
    },
    tap: async (point: unknown) => {
      acts.push({ press: point });
    },
  } as unknown as DeviceSession & { acts: unknown[] };
}

describe("remote share-sheet probe hits", () => {
  test("offsets an iOS 27 local-space hit by the container origin", async () => {
    const device = fakeDevice([container, remoteRoot, etShareCell]);
    const point = await screenPointForProbeHit(device, {
      probeX: 138,
      probeY: 111,
      node: etShareCell,
    });
    expect(point).toEqual({ x: 147, y: 613 });
  });

  test("leaves screen-space hits alone when no local-space root exists (iOS 26)", async () => {
    const screenCell = {
      ...etShareCell,
      frame: { x: 116, y: 609, width: 82, height: 120 },
    };
    const device = fakeDevice([container, screenCell]);
    const point = await screenPointForProbeHit(device, {
      probeX: 157,
      probeY: 657,
      node: screenCell,
    });
    expect(point).toEqual({ x: 157, y: 657 });
  });

  test("leaves Android hits alone", async () => {
    const device = fakeDevice([container, remoteRoot, etShareCell], "android");
    const point = await screenPointForProbeHit(device, {
      probeX: 138,
      probeY: 111,
      node: etShareCell,
    });
    expect(point).toEqual({ x: 138, y: 111 });
  });

  test("records press evidence at the translated point right before the tap", async () => {
    const device = fakeDevice([container, remoteRoot, etShareCell]);
    await tapProbeHit(
      device,
      { probeX: 138, probeY: 111, node: etShareCell },
      { remoteSheet: true },
    );
    expect(device.acts).toEqual([
      { evidence: { x: 147, y: 613 }, kind: "press" },
      { press: { x: 147, y: 613 } },
    ]);
  });
});
