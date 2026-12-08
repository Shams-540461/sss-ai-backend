declare module "cloudflare:test" {
	interface ProvidedEnv extends Env {
		FIREBASE_JWKS_URI: string;
		FIREBASE_ISSUER: string;
		FIREBASE_AUDIENCE: string;
		INSTAGRAM_OWNER_UID: string;
		TEST_OWNER_UID: string;
		TEST_FIREBASE_PRIVATE_KEY_PEM: string;
		TEST_FIREBASE_PUBLIC_KEY_PEM: string;
		TOKEN_ENCRYPTION_KEY: string;
		DB: D1Database;
		CLIENT_RATE_LIMITER: any;
		GLOBAL_RATE_LIMITER: any;
		OAUTH_STATE_KV: any;
		INSTAGRAM_MEDIA: any;
	}
}
