/** Cifrado local: PBKDF2-SHA-256 + AES-GCM de 256 bits (Web Crypto). */
export interface Sealed { app: 'hc-uci'; v: 1; iter: number; salt: string; iv: string; data: string }
export interface Key { key: CryptoKey; salt: Uint8Array; iter: number }

const ITER = 600_000;
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(password: string, salt = crypto.getRandomValues(new Uint8Array(16)), iter = ITER): Promise<Key> {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { key, salt, iter };
}

export async function seal(k: Key, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.key, new TextEncoder().encode(JSON.stringify(value)));
  return { app: 'hc-uci', v: 1, iter: k.iter, salt: b64(k.salt), iv: b64(iv), data: b64(new Uint8Array(data)) };
}

/** Lanza un error si la contraseña no corresponde o el archivo fue alterado. */
export async function open<T>(s: Sealed, password: string): Promise<{ value: T; key: Key }> {
  const key = await deriveKey(password, un64(s.salt), s.iter);
  const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(s.iv) }, key.key, un64(s.data));
  return { value: JSON.parse(new TextDecoder().decode(buf)) as T, key };
}

export const isSealed = (x: unknown): x is Sealed => {
  const s = x as Sealed;
  return !!s && s.app === 'hc-uci' && s.v === 1 && typeof s.data === 'string' && typeof s.salt === 'string' && typeof s.iv === 'string' && s.iter >= 100_000 && s.iter <= 10_000_000;
};
