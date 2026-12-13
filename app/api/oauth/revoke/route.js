import oauthController from "infra/oauthController.js";
import { getClientIp } from "infra/validation.js";
import oauth from "models/oauth.js";
import rateLimit from "models/rateLimit.js";

// RFC 7009.
export const dynamic = "force-dynamic";

export const POST = oauthController.handle(async (request) => {
    await rateLimit.consume(`oauth-token:ip:${getClientIp(request)}`, { limit: 120, windowSeconds: 15 * 60 });
    await oauth.revokeToken(await oauthController.readForm(request));
    return oauthController.json({});
});

export const OPTIONS = oauthController.preflight;
