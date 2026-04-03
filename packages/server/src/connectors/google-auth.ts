import type { GoogleOAuth2Credentials } from "./connector-auth.js";
import { ConnectorFetchError } from "./connector-retry.js";

export async function refreshGoogleAccessToken(
  credentials: GoogleOAuth2Credentials,
): Promise<string> {
  const tokenEndpoint =
    credentials.tokenEndpoint ?? "https://oauth2.googleapis.com/token";

  const body = new URLSearchParams({
    client_id: credentials.clientId,
    client_secret: credentials.clientSecret,
    refresh_token: credentials.refreshToken,
    grant_type: "refresh_token",
  });

  const response = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new ConnectorFetchError(
      `Google token refresh failed: ${response.status} ${text}`,
      response.status,
      false,
    );
  }

  const data = (await response.json()) as { access_token: string };
  return data.access_token;
}

// Helper to get a valid access token, refreshing if needed
export async function getGoogleAccessToken(
  credentials: GoogleOAuth2Credentials,
): Promise<string> {
  if (credentials.accessToken) {
    return credentials.accessToken;
  }
  return refreshGoogleAccessToken(credentials);
}
