/**
 * What a friend pastes into a Join box, in the app or on the website, turned into the address to load the game from. Only two
 * kinds are accepted: a Cloudflare quick tunnel over https, and a computer on the local network.
 */
const TUNNEL = '.trycloudflare.com';

/** The part of a tunnel address that changes, which is all a friend needs: four or so words. */
export function codeOf(url: string): string {
  return new URL(url).hostname.replace(TUNNEL, '');
}

function isLocal(host: string): boolean {
  if (host === 'localhost') return true;
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

/** The address to load, ending in a slash, or null if this is not an invite. */
export function inviteAddress(pasted: string): string | null {
  const text = pasted.trim();
  // A whole chat message may be pasted: the link is picked out of it.
  const link = /https:\/\/([a-z0-9]+(?:-[a-z0-9]+)+)\.trycloudflare\.com(?![a-z0-9.@:-])/i.exec(text);
  if (link) return `https://${link[1].toLowerCase()}${TUNNEL}/`;
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/i.test(text) && text.length <= 63) return `https://${text.toLowerCase()}${TUNNEL}/`;
  const local = /^(?:http:\/\/)?((?:\d{1,3}\.){3}\d{1,3}|localhost)(?::(\d{1,5}))?\/?(?:\?[^\s]*)?$/i.exec(text);
  if (!local || !isLocal(local[1].toLowerCase())) return null;
  const port = Number(local[2] ?? 8080);
  return port > 0 && port < 65536 ? `http://${local[1].toLowerCase()}:${port}/` : null;
}
