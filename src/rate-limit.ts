type RateLimitEnvironment = Pick<
	Env,
	'CLIENT_RATE_LIMITER' | 'GLOBAL_RATE_LIMITER'
>;

type RateLimitResult =
	| { allowed: true }
	| {
			allowed: false;
			status: number;
			code: string;
			message: string;
	  };

const clientIdPattern = /^[A-Za-z0-9_-]{16,128}$/;

export async function checkChatRateLimit(
	request: Request,
	env: RateLimitEnvironment,
): Promise<RateLimitResult> {
	const clientId = request.headers.get('X-SSS-Client-ID')?.trim();

	if (!clientId || !clientIdPattern.test(clientId)) {
		return {
			allowed: false,
			status: 400,
			code: 'INVALID_CLIENT_ID',
			message: 'A valid client identifier is required.',
		};
	}

	const globalResult = await env.GLOBAL_RATE_LIMITER.limit({
		key: 'sss-ai-global',
	});

	if (!globalResult.success) {
		return {
			allowed: false,
			status: 429,
			code: 'SERVICE_RATE_LIMITED',
			message: 'AI service is temporarily busy. Please try again later.',
		};
	}

	const clientResult = await env.CLIENT_RATE_LIMITER.limit({
		key: clientId,
	});

	if (!clientResult.success) {
		return {
			allowed: false,
			status: 429,
			code: 'CLIENT_RATE_LIMITED',
			message: 'Too many requests. Please wait before trying again.',
		};
	}

	return { allowed: true };
}