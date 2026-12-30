/** Where the pictures are. */
import type { ClassId } from '../sim/types';

/** Only classes with approved, separately baked heads use the new presentation. */
export const HERO_MODEL_CLASSES: readonly ClassId[] = ['knight', 'mage', 'warlock', 'paladin', 'archer'];

declare const __STAMPED__: Record<string, string> | undefined;

/** A build names each file after its contents, so that browsers never show an old picture (see tools/stamp.ts). Elsewhere they keep their own names. */
const NAMES = typeof __STAMPED__ === 'undefined' ? {} : __STAMPED__;

export const ASSETS = 'assets/';
/** The name in ASSETS of a file from public/assets. */
export const assetName = (file: string): string => NAMES[file] ?? file;
export const assetHref = (file: string): string => new URL(ASSETS + assetName(file), document.baseURI).href;
/** The same for a style sheet, which would look for it from where it is itself. */
export const assetUrl = (file: string): string => `url("${assetHref(file)}")`;
