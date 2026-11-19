const enc = new TextEncoder();
const bytes = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const base64 = value => { let s = ''; for (const b of value) s += String.fromCharCode(b); return btoa(s); };
async function key(secret) {
  if (!secret || bytes(secret).length !== 32) throw new Error('Backup key unavailable');
  return crypto.subtle.importKey('raw', bytes(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function encryptBackup(data, secret, site) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = { schema: 1, site, createdAt: new Date().toISOString() };
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(JSON.stringify(header)) }, await key(secret), enc.encode(JSON.stringify(data)));
  return { ...header, iv: base64(iv), ciphertext: base64(new Uint8Array(ciphertext)) };
}
export async function decryptBackup(envelope, secret, site) {
  if (envelope?.schema !== 1 || envelope.site !== site || typeof envelope.ciphertext !== 'string' || envelope.ciphertext.length > 3000000) throw new Error('Backup site/schema mismatch');
  const { schema, createdAt } = envelope;
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(envelope.iv), additionalData: enc.encode(JSON.stringify({ schema, site, createdAt })) }, await key(secret), bytes(envelope.ciphertext));
  return JSON.parse(new TextDecoder().decode(plaintext));
}
