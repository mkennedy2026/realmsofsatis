/** Where the pictures are. */
declare const __STAMPED__: Record<string, string> | undefined;

/** A build names each file after its contents, so that browsers never show an old picture (see tools/stamp.ts). Elsewhere they keep their own names. */
const NAMES = typeof __STAMPED__ === 'undefined' ? {} : __STAMPED__;

export const ASSETS = 'assets/';
/** The name in ASSETS of a file from public/assets. */
export const assetName = (file: string): string => NAMES[file] ?? file;
/** The same for a style sheet, which would look for it from where it is itself. */
export const assetUrl = (file: string): string => `url("${new URL(ASSETS + assetName(file), document.baseURI).href}")`;
