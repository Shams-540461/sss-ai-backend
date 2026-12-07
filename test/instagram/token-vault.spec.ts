import { describe, expect, it } from 'vitest';
import { encryptToken, decryptToken, serializeEncryptedToken, parseEncryptedToken, isTokenNearExpiry } from '../../src/instagram/token-vault';

describe('Token Vault', () => {
	const MASTER_SECRET = 'test-master-secret-key-32-bytes!!';
	const PLAINTEXT_TOKEN = 'IGAA_LONG_LIVED_ACCESS_TOKEN_1234567890';

	it('encrypts and decrypts a token correctly', async () => {
		const encrypted = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		const decrypted = await decryptToken(encrypted, MASTER_SECRET);
		expect(decrypted).toBe(PLAINTEXT_TOKEN);
	});

	it('produces different ciphertext each time (due to random IV/salt)', async () => {
		const encrypted1 = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		const encrypted2 = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		expect(encrypted1.ciphertext).not.toBe(encrypted2.ciphertext);
		expect(encrypted1.iv).not.toBe(encrypted2.iv);
		expect(encrypted1.salt).not.toBe(encrypted2.salt);
	});

	it('serializes and parses encrypted token', async () => {
		const encrypted = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		const json = serializeEncryptedToken(encrypted);
		const parsed = parseEncryptedToken(json);
		expect(parsed.iv).toBe(encrypted.iv);
		expect(parsed.salt).toBe(encrypted.salt);
		expect(parsed.ciphertext).toBe(encrypted.ciphertext);
		expect(parsed.tag).toBe(encrypted.tag);
		expect(parsed.version).toBe(1);
	});

	it('fails to decrypt with wrong master secret', async () => {
		const encrypted = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		await expect(decryptToken(encrypted, 'wrong-secret-key')).rejects.toThrow('Decryption failed');
	});

	it('fails to decrypt with tampered ciphertext', async () => {
		const encrypted = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		const tampered = { ...encrypted, ciphertext: 'dGFtcGVyZWQ=' }; // 'tampered' in base64
		await expect(decryptToken(tampered, MASTER_SECRET)).rejects.toThrow('Decryption failed');
	});

	it('fails to decrypt with tampered tag', async () => {
		const encrypted = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		const tampered = { ...encrypted, tag: 'dGFtcGVyZWQ=' };
		await expect(decryptToken(tampered, MASTER_SECRET)).rejects.toThrow('Decryption failed');
	});

	it('fails with unsupported version', async () => {
		const encrypted = await encryptToken(PLAINTEXT_TOKEN, MASTER_SECRET);
		const futureVersion = { ...encrypted, version: 2 };
		await expect(decryptToken(futureVersion, MASTER_SECRET)).rejects.toThrow('Unsupported encryption version');
	});

	it('rejects empty plaintext or master secret', async () => {
		await expect(encryptToken('', MASTER_SECRET)).rejects.toThrow('Plaintext and master secret are required');
		await expect(encryptToken(PLAINTEXT_TOKEN, '')).rejects.toThrow('Plaintext and master secret are required');
	});

	it('checks token near expiry correctly', () => {
		const now = Date.now();
		const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

		// Expired
		expect(isTokenNearExpiry(now - 1000)).toBe(true);
		// Expiring in 15 days (within 30-day buffer)
		expect(isTokenNearExpiry(now + 15 * 24 * 60 * 60 * 1000)).toBe(true);
		// Expiring in 45 days (outside 30-day buffer)
		expect(isTokenNearExpiry(now + 45 * 24 * 60 * 60 * 1000)).toBe(false);
		// Custom buffer
		expect(isTokenNearExpiry(now + 45 * 24 * 60 * 60 * 1000, 60 * 24 * 60 * 60 * 1000)).toBe(true);
	});
});