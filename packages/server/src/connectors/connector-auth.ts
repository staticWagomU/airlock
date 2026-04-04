export interface GoogleOAuth2Credentials {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;
  tokenEndpoint?: string; // defaults to https://oauth2.googleapis.com/token
}

export interface SlackCredentials {
  botToken: string; // xoxb-...
}

export interface LineWorksCredentials {
  clientId: string;
  clientSecret: string;
  serviceAccountId: string;
  privateKey: string; // PEM format for JWT signing
  tokenEndpoint?: string; // defaults to https://auth.worksmobile.com/oauth2/v2.0/token
}

export type ConnectorCredentials =
  | { kind: "google"; credentials: GoogleOAuth2Credentials }
  | { kind: "slack"; credentials: SlackCredentials }
  | { kind: "line_works"; credentials: LineWorksCredentials };

export interface ConnectorCredentialStore {
  get(accountId: string): ConnectorCredentials | undefined;
}

// Simple env-based credential store
export class EnvConnectorCredentialStore implements ConnectorCredentialStore {
  private readonly credentials = new Map<string, ConnectorCredentials>();

  register(accountId: string, credentials: ConnectorCredentials): void {
    this.credentials.set(accountId, credentials);
  }

  get(accountId: string): ConnectorCredentials | undefined {
    return this.credentials.get(accountId);
  }
}

// Helper to build credentials from environment variables
export function buildCredentialsFromEnv(): EnvConnectorCredentialStore {
  const store = new EnvConnectorCredentialStore();

  // Google (Gmail + Calendar) — work
  const googleClientId = process.env.SYMPHONY_GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.SYMPHONY_GOOGLE_CLIENT_SECRET;
  const googleAccessToken = process.env.SYMPHONY_GOOGLE_ACCESS_TOKEN;
  const googleRefreshToken = process.env.SYMPHONY_GOOGLE_REFRESH_TOKEN;

  if (googleClientId && googleClientSecret && googleRefreshToken) {
    const googleCreds: GoogleOAuth2Credentials = {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      accessToken: googleAccessToken ?? "",
      refreshToken: googleRefreshToken,
    };
    store.register("work-email-primary", {
      kind: "google",
      credentials: googleCreds,
    });
    store.register("work-calendar-primary", {
      kind: "google",
      credentials: googleCreds,
    });

    // Google — private (falls back to work credentials if not configured)
    const privateClientId = process.env.SYMPHONY_GOOGLE_PRIVATE_CLIENT_ID;
    const privateClientSecret = process.env.SYMPHONY_GOOGLE_PRIVATE_CLIENT_SECRET;
    const privateRefreshToken = process.env.SYMPHONY_GOOGLE_PRIVATE_REFRESH_TOKEN;
    const privateAccessToken = process.env.SYMPHONY_GOOGLE_PRIVATE_ACCESS_TOKEN;

    const privateCreds: GoogleOAuth2Credentials =
      privateClientId && privateClientSecret && privateRefreshToken
        ? {
            clientId: privateClientId,
            clientSecret: privateClientSecret,
            accessToken: privateAccessToken ?? "",
            refreshToken: privateRefreshToken,
          }
        : googleCreds;

    store.register("private-email-primary", {
      kind: "google",
      credentials: privateCreds,
    });
    store.register("private-calendar-primary", {
      kind: "google",
      credentials: privateCreds,
    });
  }

  // Slack
  const slackBotToken = process.env.SYMPHONY_SLACK_BOT_TOKEN;
  if (slackBotToken) {
    store.register("work-slack-primary", {
      kind: "slack",
      credentials: { botToken: slackBotToken },
    });
    store.register("private-slack-primary", {
      kind: "slack",
      credentials: { botToken: slackBotToken },
    });
  }

  // LINE WORKS
  const lwClientId = process.env.SYMPHONY_LINE_WORKS_CLIENT_ID;
  const lwClientSecret = process.env.SYMPHONY_LINE_WORKS_CLIENT_SECRET;
  const lwServiceAccountId = process.env.SYMPHONY_LINE_WORKS_SERVICE_ACCOUNT_ID;
  const lwPrivateKey = process.env.SYMPHONY_LINE_WORKS_PRIVATE_KEY;
  if (lwClientId && lwClientSecret && lwServiceAccountId && lwPrivateKey) {
    store.register("work-line-works-primary", {
      kind: "line_works",
      credentials: {
        clientId: lwClientId,
        clientSecret: lwClientSecret,
        serviceAccountId: lwServiceAccountId,
        privateKey: lwPrivateKey,
      },
    });
  }

  return store;
}
