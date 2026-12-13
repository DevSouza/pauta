import oauthController, { OAuthRequestError } from "infra/oauthController.js";
import { getClientIp } from "infra/validation.js";
import oauth from "models/oauth.js";
import rateLimit from "models/rateLimit.js";

export const dynamic = "force-dynamic";

export const POST = oauthController.handle(async (request) => {
    await rateLimit.consume(`oauth-token:ip:${getClientIp(request)}`, { limit: 120, windowSeconds: 15 * 60 });
    const params = await oauthController.readForm(request);

    if (params.grant_type === "authorization_code") return oauthController.json(await oauth.exchangeCode(params));
    if (params.grant_type === "refresh_token") return oauthController.json(await oauth.refresh(params));
    throw new OAuthRequestError("unsupported_grant_type", "Use authorization_code or refresh_token");
});

export const OPTIONS = oauthController.preflight;
