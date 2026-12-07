import { Result } from "effect";

const TIMER_WAIT_TOOLS = new Set(["wait", "sleep"]);

const MAX_CALLBACK_URL_LEN = 2048;

const LOCAL_DEV_HOSTS = new Set(["localhost", "127.0.0.1"]);

const PRIVATE_IPV4 = /^(?:10\.|127\.|169\.254\.|192\.168\.|0\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

const PRIVATE_IPV6 = /^(?:\[)?(?:fe80:|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|::1\b|::ffff:127\.|::ffff:10\.|::ffff:169\.254\.|::ffff:192\.168\.)/i;

export const isTimerWaitCall = (name: string): boolean => TIMER_WAIT_TOOLS.has(name);

export const buildAskIdempotencyKey = (programId: string, step: number, tool: string): string => `amber:${programId}:step:${step}:${tool}`;

export const validateCallbackUrl = (raw: string): Result.Result<string, string> => {
	const trimmed = raw.trim();

	if (trimmed.length === 0 || trimmed.length > MAX_CALLBACK_URL_LEN) {
		return Result.fail("callbackUrl must be 1 to 2048 characters");
	}

	let parsed: URL;

	try {
		parsed = new URL(trimmed);
	} catch {
		return Result.fail("callbackUrl must be a valid URL");
	}

	if (parsed.username !== "" || parsed.password !== "") {
		return Result.fail("callbackUrl must not include credentials");
	}

	const host = parsed.hostname.toLowerCase();

	if (parsed.protocol === "http:") {
		if (!LOCAL_DEV_HOSTS.has(host)) {
			return Result.fail("callbackUrl must use https (http allowed only for localhost/127.0.0.1)");
		}

		return Result.succeed(parsed.toString());
	}

	if (parsed.protocol !== "https:") {
		return Result.fail("callbackUrl must use https");
	}

	if (
		LOCAL_DEV_HOSTS.has(host)
		|| PRIVATE_IPV4.test(host)
		|| PRIVATE_IPV6.test(host)
		|| host.endsWith(".local")
		|| host.endsWith(".internal")
	) {
		return Result.fail("callbackUrl must target a public host");
	}

	return Result.succeed(parsed.toString());
};
