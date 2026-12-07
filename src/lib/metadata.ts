// Token metadata + image resolution for RantauPad.
//
// A launch can carry two URI strings:
//  1. creatorMetadataURI(curve) on the V4 factory — the creator-owned pointer
//     that Creator Tools can update after launch, and
//  2. the metadataURI baked into the LaunchCreated event.
// Resolution tries (1) first, then (2). Each URI may be https, ipfs://, or a
// data:application/json document. The JSON's `image` field may itself be
// https or ipfs://. Anything that fails falls back to a generated avatar.
import { RANTAU, loadCreatorMetadataURI, type Launch } from './ammora';

export interface TokenMetadataJson {
  name?: string;
  symbol?: string;
  description?: string;
  image?: string;
}

const IPFS_GATEWAY = 'https://ipfs.io/ipfs/';
const imageCache = new Map<string, Promise<string | undefined>>();

export function normalizeUri(uri: string): string {
  const u = uri.trim();
  if (u.startsWith('ipfs://')) {
    const path = u.slice('ipfs://'.length).replace(/^ipfs\//, '');
    return `${IPFS_GATEWAY}${path}`;
  }
  return u;
}

function isDirectImageUri(uri: string): boolean {
  const u = uri.trim();
  if (u.startsWith('data:image/')) return true;
  const clean = normalizeUri(u).split(/[?#]/)[0].toLowerCase();
  return ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif'].some((ext) => clean.endsWith(ext));
}

function decodeDataUri(uri: string): string {
  const comma = uri.indexOf(',');
  if (comma < 0) throw new Error('Malformed data URI');
  const head = uri.slice(0, comma);
  const body = uri.slice(comma + 1);
  if (head.includes(';base64')) {
    const binary = atob(body.replace(/\s/g, ''));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  return decodeURIComponent(body);
}

async function fetchJson(uri: string): Promise<unknown> {
  const url = normalizeUri(uri);
  if (url.startsWith('data:')) return JSON.parse(decodeDataUri(url));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json,text/plain,*/*' } });
    if (!res.ok) throw new Error(`Metadata fetch failed (${res.status})`);
    const text = await res.text();
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

function imageFromMetadata(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const image = (value as TokenMetadataJson).image as unknown;
  if (typeof image === 'string' && image.trim()) return normalizeUri(image);
  if (image && typeof image === 'object') {
    const candidate = (image as { url?: unknown; href?: unknown }).url ?? (image as { href?: unknown }).href;
    if (typeof candidate === 'string' && candidate.trim()) return normalizeUri(candidate);
  }
  return undefined;
}

async function imageFromUri(uri: string): Promise<string | undefined> {
  const u = uri.trim();
  if (!u) return undefined;
  if (isDirectImageUri(u)) return normalizeUri(u);
  const doc = await fetchJson(u);
  return imageFromMetadata(doc);
}

async function resolveLaunchImageUncached(launch: Launch): Promise<string | undefined> {
  let creatorUri = '';
  try { creatorUri = await loadCreatorMetadataURI(launch.curve); } catch { creatorUri = ''; }
  for (const candidate of [creatorUri, launch.metadataURI]) {
    if (!candidate?.trim()) continue;
    try {
      const image = await imageFromUri(candidate);
      if (image) return image;
    } catch { /* try the next pointer, then the fallback */ }
  }
  // RantauPad's own proof token: its logo + metadata are hosted by this site,
  // so the card can show the real artwork even before the creator sets the
  // on-chain creatorMetadataURI pointer to the same files.
  if (launch.token.toLowerCase() === RANTAU.token.toLowerCase()) {
    return `${import.meta.env.BASE_URL}${RANTAU.imagePath}`;
  }
  return undefined;
}

/**
 * Fetch a metadata JSON document (https / ipfs:// / data:application/json)
 * and normalize its `image` field to a directly loadable URL. Used by the
 * NFT market for collection metadata; returns undefined on any failure.
 */
export async function fetchMetadataJson(uri: string): Promise<TokenMetadataJson | undefined> {
  if (!uri?.trim()) return undefined;
  try {
    const doc = await fetchJson(uri);
    if (!doc || typeof doc !== 'object') return undefined;
    const d = doc as TokenMetadataJson;
    return {
      name: typeof d.name === 'string' ? d.name : undefined,
      symbol: typeof d.symbol === 'string' ? d.symbol : undefined,
      description: typeof d.description === 'string' ? d.description : undefined,
      image: imageFromMetadata(doc),
    };
  } catch {
    return undefined;
  }
}

/** Resolve a launch's token image, cached per token address. */
export function resolveLaunchImage(launch: Launch): Promise<string | undefined> {
  const key = launch.token.toLowerCase();
  const hit = imageCache.get(key);
  if (hit) return hit;
  const pending = resolveLaunchImageUncached(launch);
  imageCache.set(key, pending);
  return pending;
}

/** Build the data:application/json metadata URI used by Create Token's data mode. */
export function buildDataMetadataUri(meta: Required<Pick<TokenMetadataJson, 'name' | 'symbol'>> & TokenMetadataJson): string {
  const json = JSON.stringify({
    name: meta.name,
    symbol: meta.symbol,
    description: meta.description ?? '',
    image: meta.image ?? '',
  });
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:application/json;base64,${btoa(binary)}`;
}

export function looksLikeUri(value: string): boolean {
  const u = value.trim();
  return u.startsWith('https://') || u.startsWith('http://') || u.startsWith('ipfs://') || u.startsWith('data:');
}

/** Deterministic generated-avatar palette + initials for tokens with no image. */
export function avatarFor(address: string, name?: string, symbol?: string): { initials: string; background: string } {
  let hash = 2166136261;
  const lower = address.toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    hash ^= lower.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hueA = Math.abs(hash) % 360;
  const hueB = (hueA + 48 + (Math.abs(hash >> 8) % 70)) % 360;
  const raw = (symbol?.trim() || name?.trim() || address.slice(2, 4)).replace(/[^a-z0-9]/gi, '');
  const initials = raw.slice(0, 2).toUpperCase() || '??';
  return {
    initials,
    background: `linear-gradient(135deg, hsl(${hueA} 68% 34%), hsl(${hueB} 72% 22%))`,
  };
}
