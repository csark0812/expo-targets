import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import normalizeColor from '@react-native/normalize-colors';

import * as FileUtils from './file';

/**
 * iOS asset utilities for creating colorsets, imagesets, etc.
 */

/**
 * Color components for iOS colorset.
 */
interface ColorComponents {
  red: string;
  green: string;
  blue: string;
  alpha: string;
}

/**
 * Normalize a color string to RGBA components for iOS.
 *
 * `@react-native/normalize-colors` returns an unsigned 0xRRGGBBAA int.
 * (Older docs said 0xAARRGGBB — that layout produced transparent TextPrimary /
 * AccentColor and blank WidgetKit tiles on iOS 17+.)
 */
export function normalizeColorToComponents(color: string): ColorComponents {
  const normalized = normalizeColor(color);
  if (normalized === null || normalized === undefined) {
    throw new Error(`Invalid color: ${color}`);
  }
  const n = normalized >>> 0;
  const r = ((n >>> 24) & 0xff) / 255;
  const g = ((n >>> 16) & 0xff) / 255;
  const b = ((n >>> 8) & 0xff) / 255;
  const a = (n & 0xff) / 255;
  return {
    red: r.toFixed(3),
    green: g.toFixed(3),
    blue: b.toFixed(3),
    alpha: a.toFixed(3),
  };
}

/**
 * Create a colorset in Assets.xcassets.
 */
export function createColorset({
  colorsetPath,
  color,
  darkColor,
}: {
  colorsetPath: string;
  color: string;
  darkColor?: string;
}): void {
  FileUtils.ensureDirectoryExists(colorsetPath);

  const colors: any[] = [
    {
      color: {
        'color-space': 'srgb',
        components: normalizeColorToComponents(color),
      },
      idiom: 'universal',
    },
  ];

  if (darkColor) {
    colors.push({
      appearances: [{ appearance: 'luminosity', value: 'dark' }],
      color: {
        'color-space': 'srgb',
        components: normalizeColorToComponents(darkColor),
      },
      idiom: 'universal',
    });
  }

  const contentsJson = {
    colors,
    info: { author: 'xcode', version: 1 },
  };

  FileUtils.writeFileSafe(
    path.join(colorsetPath, 'Contents.json'),
    JSON.stringify(contentsJson, null, 2)
  );
}

/**
 * Create a symbolset (custom SF Symbol) whose SVG is already in place.
 */
export function createSymbolset({
  symbolsetPath,
  filename,
}: {
  symbolsetPath: string;
  filename: string;
}): void {
  const contentsJson = {
    info: { author: 'xcode', version: 1 },
    symbols: [{ filename, idiom: 'universal' }],
  };
  FileUtils.writeFileSafe(
    path.join(symbolsetPath, 'Contents.json'),
    JSON.stringify(contentsJson, null, 2)
  );
}

/**
 * Create an imageset in Assets.xcassets.
 *
 * Pass `files` for named scale slots. `imageFilename` still fills only the 1x
 * slot (empty 2x/3x placeholders) for callers that do not copy pixels yet.
 */
export function createImageset({
  imagesetPath,
  imageFilename,
  files,
  template,
  preservesVector,
}: {
  imagesetPath: string;
  imageFilename?: string;
  files?: { scale: '1x' | '2x' | '3x'; filename: string }[];
  template?: boolean;
  preservesVector?: boolean;
}): void {
  FileUtils.ensureDirectoryExists(imagesetPath);

  const filenameByScale = new Map<string, string>();
  if (files) {
    for (const file of files) {
      filenameByScale.set(file.scale, file.filename);
    }
  } else if (imageFilename) {
    filenameByScale.set('1x', imageFilename);
  }

  const images = (['1x', '2x', '3x'] as const).map((scale) => {
    const entry: { idiom: string; scale: string; filename?: string } = {
      idiom: 'universal',
      scale,
    };
    const filename = filenameByScale.get(scale);
    if (filename) {
      entry.filename = filename;
    }
    return entry;
  });

  const contentsJson: {
    images: typeof images;
    info: { author: string; version: number };
    properties?: Record<string, string | boolean>;
  } = {
    images,
    info: { author: 'xcode', version: 1 },
  };

  if (template || preservesVector) {
    contentsJson.properties = {};
    if (template) {
      contentsJson.properties['template-rendering-intent'] = 'template';
    }
    if (preservesVector) {
      contentsJson.properties['preserves-vector-representation'] = true;
    }
  }

  FileUtils.writeFileSafe(
    path.join(imagesetPath, 'Contents.json'),
    JSON.stringify(contentsJson, null, 2)
  );
}

/**
 * Create the root Contents.json for Assets.xcassets.
 */
export function createAssetsXcassetsRoot(assetsPath: string): void {
  FileUtils.ensureDirectoryExists(assetsPath);

  const contentsJson = {
    info: { author: 'xcode', version: 1 },
  };

  FileUtils.writeFileSafe(
    path.join(assetsPath, 'Contents.json'),
    JSON.stringify(contentsJson, null, 2)
  );
}

/**
 * Create an individual sticker in a sticker pack.
 */
export function createSticker({
  stickerPath,
  filename,
}: {
  stickerPath: string;
  filename: string;
}): void {
  FileUtils.ensureDirectoryExists(stickerPath);

  const contentsJson = {
    info: { author: 'xcode', version: 1 },
    properties: {
      filename,
    },
  };

  FileUtils.writeFileSafe(
    path.join(stickerPath, 'Contents.json'),
    JSON.stringify(contentsJson, null, 2)
  );
}

/**
 * Create a sticker pack in Assets.xcassets.
 */
export function createStickerPack({
  stickerPackPath,
  name: _name,
  assets,
}: {
  stickerPackPath: string;
  name: string;
  assets: string[];
}): void {
  FileUtils.ensureDirectoryExists(stickerPackPath);

  const stickers = assets.map((asset) => {
    const baseName = path.basename(asset, path.extname(asset));
    return {
      filename: `${baseName}.sticker`,
    };
  });

  const contentsJson = {
    properties: {
      'grid-size': 'regular',
    },
    stickers,
    info: { author: 'xcode', version: 1 },
  };

  FileUtils.writeFileSafe(
    path.join(stickerPackPath, 'Contents.json'),
    JSON.stringify(contentsJson, null, 2)
  );
}

/**
 * Icon size configuration for iMessage App Icons.
 */
interface IconSize {
  filename: string;
  width: number;
  height: number;
  size: string;
  idiom: string;
  scale: string;
  platform?: string;
}

/** Source pixel size via one `sips -g` call. */
function readImageSize(
  sourceIconPath: string
): { width: number; height: number } | null {
  try {
    const out = execFileSync(
      'sips',
      ['-g', 'pixelWidth', '-g', 'pixelHeight', sourceIconPath],
      { encoding: 'utf-8' }
    );
    const width = out.match(/pixelWidth: (\d+)/)?.[1];
    const height = out.match(/pixelHeight: (\d+)/)?.[1];
    return width && height
      ? { width: Number(width), height: Number(height) }
      : null;
  } catch {
    return null;
  }
}

/** Centered crop of `source` with the aspect ratio of `width`×`height`. */
function centerCrop(
  source: { width: number; height: number },
  width: number,
  height: number
): { width: number; height: number; x: number; y: number } {
  const targetRatio = width / height;
  const cropWidth =
    source.width / source.height > targetRatio
      ? Math.round(source.height * targetRatio)
      : source.width;
  const cropHeight =
    source.width / source.height > targetRatio
      ? source.height
      : Math.round(source.width / targetRatio);
  return {
    width: cropWidth,
    height: cropHeight,
    x: Math.round((source.width - cropWidth) / 2),
    y: Math.round((source.height - cropHeight) / 2),
  };
}

function isUpToDate(outputPath: string, sourcePath: string): boolean {
  try {
    return fs.statSync(outputPath).mtimeMs >= fs.statSync(sourcePath).mtimeMs;
  } catch {
    return false;
  }
}

/**
 * Generate a single icon size with sips: center-crop to the target aspect
 * ratio, then resize. Skips outputs already newer than the source, so a
 * prebuild with an unchanged icon spawns no processes.
 */
function generateIcon({
  sourceIconPath,
  sourceSize,
  outputPath,
  width,
  height,
}: {
  sourceIconPath: string;
  sourceSize: { width: number; height: number };
  outputPath: string;
  width: number;
  height: number;
}): boolean {
  if (isUpToDate(outputPath, sourceIconPath)) {
    return true;
  }
  const tempPath = `${outputPath}.temp.png`;
  const crop = centerCrop(sourceSize, width, height);
  try {
    execFileSync(
      'sips',
      [
        '-c',
        String(crop.height),
        String(crop.width),
        '--cropOffset',
        String(crop.y),
        String(crop.x),
        sourceIconPath,
        '--out',
        tempPath,
      ],
      { stdio: 'ignore' }
    );
    execFileSync(
      'sips',
      ['-z', String(height), String(width), tempPath, '--out', outputPath],
      { stdio: 'ignore' }
    );
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(tempPath, { force: true });
  }
}

/**
 * All required icon sizes for iMessage sticker packs.
 */
const IMESSAGE_ICON_SIZES: IconSize[] = [
  {
    filename: 'icon-iphone-29x29@2x.png',
    width: 58,
    height: 58,
    size: '29x29',
    idiom: 'iphone',
    scale: '2x',
  },
  {
    filename: 'icon-iphone-29x29@3x.png',
    width: 87,
    height: 87,
    size: '29x29',
    idiom: 'iphone',
    scale: '3x',
  },
  {
    filename: 'icon-iphone-60x45@2x.png',
    width: 120,
    height: 90,
    size: '60x45',
    idiom: 'iphone',
    scale: '2x',
  },
  {
    filename: 'icon-iphone-60x45@3x.png',
    width: 180,
    height: 135,
    size: '60x45',
    idiom: 'iphone',
    scale: '3x',
  },
  {
    filename: 'icon-ipad-29x29@2x.png',
    width: 58,
    height: 58,
    size: '29x29',
    idiom: 'ipad',
    scale: '2x',
  },
  {
    filename: 'icon-ipad-67x50@2x.png',
    width: 134,
    height: 100,
    size: '67x50',
    idiom: 'ipad',
    scale: '2x',
  },
  {
    filename: 'icon-ipad-74x55@2x.png',
    width: 148,
    height: 110,
    size: '74x55',
    idiom: 'ipad',
    scale: '2x',
  },
  {
    filename: 'icon-ios-marketing-1024x1024.png',
    width: 1024,
    height: 1024,
    size: '1024x1024',
    idiom: 'ios-marketing',
    scale: '1x',
  },
  {
    filename: 'icon-ios-27x20@2x.png',
    width: 54,
    height: 40,
    size: '27x20',
    idiom: 'universal',
    scale: '2x',
    platform: 'ios',
  },
  {
    filename: 'icon-ios-27x20@3x.png',
    width: 81,
    height: 60,
    size: '27x20',
    idiom: 'universal',
    scale: '3x',
    platform: 'ios',
  },
  {
    filename: 'icon-ios-32x24@2x.png',
    width: 64,
    height: 48,
    size: '32x24',
    idiom: 'universal',
    scale: '2x',
    platform: 'ios',
  },
  {
    filename: 'icon-ios-32x24@3x.png',
    width: 96,
    height: 72,
    size: '32x24',
    idiom: 'universal',
    scale: '3x',
    platform: 'ios',
  },
  {
    filename: 'icon-ios-1024x768.png',
    width: 1024,
    height: 768,
    size: '1024x768',
    idiom: 'ios-marketing',
    scale: '1x',
    platform: 'ios',
  },
];

/**
 * Create iMessage App Icon set in Assets.xcassets.
 * Generates all 13 required icon sizes with proper cropping to maintain aspect ratio.
 */
export function createIMessageAppIcon({
  iconsetPath,
  sourceIconPath,
}: {
  iconsetPath: string;
  sourceIconPath?: string;
}): void {
  FileUtils.ensureDirectoryExists(iconsetPath);

  // Create Contents.json with all icon references
  const images = IMESSAGE_ICON_SIZES.map((iconSize) => {
    const entry: any = {
      size: iconSize.size,
      idiom: iconSize.idiom,
      filename: iconSize.filename,
      scale: iconSize.scale,
    };

    if (iconSize.platform) {
      entry.platform = iconSize.platform;
    }

    return entry;
  });

  FileUtils.writeFileSafe(
    path.join(iconsetPath, 'Contents.json'),
    JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2)
  );

  if (!(sourceIconPath && FileUtils.isFile(sourceIconPath))) {
    return;
  }

  // Generate all icon sizes from source (dimensions read once).
  const sourceSize = readImageSize(sourceIconPath);
  const failed = sourceSize
    ? IMESSAGE_ICON_SIZES.filter(
        (iconSize) =>
          !generateIcon({
            sourceIconPath,
            sourceSize,
            outputPath: path.join(iconsetPath, iconSize.filename),
            width: iconSize.width,
            height: iconSize.height,
          })
      )
    : IMESSAGE_ICON_SIZES;
  if (failed.length > 0) {
    console.warn(
      `⚠ [expo-targets] Could not generate ${failed.length} iMessage icon size(s) from ${sourceIconPath} (sips is macOS-only).`
    );
  }
}
