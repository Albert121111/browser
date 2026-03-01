import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';

export type BackupPayload = {
  version: 1;
  exportedAt: number;
  includeHistory: boolean;
  bookmarks: Array<{ url: string; title: string; createdAt: number }>;
  settings: unknown;
  history?: Array<{ url: string; title: string; timestamp: number }>;
};

export type EncryptedBackupFile = {
  version: 1;
  kdf: { algorithm: 'pbkdf2-sha256'; iterations: number; saltB64: string };
  cipher: { algorithm: 'aes-256-gcm'; ivB64: string; tagB64: string };
  ciphertextB64: string;
};

const PBKDF2_ITERATIONS = 200_000;

const deriveKey = (password: string, salt: Buffer): Buffer => pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256');

export const encryptBackupPayload = (payload: BackupPayload, password: string): EncryptedBackupFile => {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(password, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    version: 1,
    kdf: { algorithm: 'pbkdf2-sha256', iterations: PBKDF2_ITERATIONS, saltB64: salt.toString('base64') },
    cipher: { algorithm: 'aes-256-gcm', ivB64: iv.toString('base64'), tagB64: tag.toString('base64') },
    ciphertextB64: encrypted.toString('base64')
  };
};

export const decryptBackupPayload = (backup: EncryptedBackupFile, password: string): BackupPayload => {
  if (backup.version !== 1 || backup.kdf.algorithm !== 'pbkdf2-sha256' || backup.cipher.algorithm !== 'aes-256-gcm') {
    throw new Error('Unsupported backup format');
  }

  const salt = Buffer.from(backup.kdf.saltB64, 'base64');
  const iv = Buffer.from(backup.cipher.ivB64, 'base64');
  const tag = Buffer.from(backup.cipher.tagB64, 'base64');
  const ciphertext = Buffer.from(backup.ciphertextB64, 'base64');

  const key = pbkdf2Sync(password, salt, backup.kdf.iterations, 32, 'sha256');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  const parsed = JSON.parse(decrypted) as BackupPayload;

  if (parsed.version !== 1 || typeof parsed.exportedAt !== 'number' || !Array.isArray(parsed.bookmarks)) {
    throw new Error('Invalid backup payload');
  }

  return parsed;
};
