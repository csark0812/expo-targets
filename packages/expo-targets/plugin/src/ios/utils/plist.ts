import plist from '@expo/plist';
import type { ExtensionType } from '../../config';
import { shouldUseAppGroups as domainShouldUseAppGroups } from '../../domain/appGroups';
import * as FileUtils from './file';

/**
 * Plist file manipulation utilities.
 * Provides high-level helpers for working with plist files.
 */

/**
 * Write a plist file from an object.
 */
export function writePlist(filePath: string, data: Record<string, any>): void {
  const plistContent = plist.build(data);
  FileUtils.writeFileSafe(filePath, plistContent);
}

/**
 * Check if a target type should use App Groups by default.
 * Delegates to the domain layer so the answer has a single source of truth.
 */
export function shouldUseAppGroups(type: ExtensionType): boolean {
  return domainShouldUseAppGroups(type);
}
