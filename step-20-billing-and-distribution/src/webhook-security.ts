const encoder = new TextEncoder();

function isBlockedIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return true;
  }

  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && (b === 168 || (b === 0 && c === 0) || (b === 0 && c === 2))) return true;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a === 255 && b === 255 && c === 255) return true;
  return false;
}

function isPublicIpv6(address: string): boolean {
  const value = address.toLowerCase().replace(/^\[|\]$/g, "");
  // Public global unicast is 2000::/3. Reject mapped, ULA, link-local,
  // loopback, documentation and transition prefixes conservatively.
  if (!(value.startsWith("2") || value.startsWith("3"))) return false;
  if (
    value.startsWith("2001:db8") ||
    value.startsWith("2001:0") ||
    value.startsWith("2002:") ||
    value.startsWith("3fff:")
  ) {
    return false;
  }
  return true;
}

export function isPublicIpAddress(address: string): boolean {
  const value = address.trim().replace(/^\[|\]$/g, "");
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) {
    return !isBlockedIpv4(value);
  }
  if (value.includes(":")) return isPublicIpv6(value);
  return false;
}

export function isValidWebhookSecret(secret: string): boolean {
  if (!secret.startsWith("whsec_")) return false;
  const encoded = secret.slice(6);
  try {
    const raw = atob(encoded);
    return raw.length >= 24 && raw.length <= 64;
  } catch {
    return false;
  }
}

function rejectLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test") ||
    host.endsWith(".invalid") ||
    host.endsWith(".example") ||
    host === "metadata.google.internal" ||
    host === "instance-data"
  );
}

async function resolvePublicHostname(hostname: string): Promise<void> {
  const answers: string[] = [];
  for (const type of ["A", "AAAA"] as const) {
    const endpoint =
      "https://cloudflare-dns.com/dns-query?name=" +
      encodeURIComponent(hostname) +
      "&type=" +
      type;
    const response = await fetch(endpoint, {
      headers: { accept: "application/dns-json" },
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok || (response.status >= 300 && response.status < 400)) {
      throw new Error("Webhook hostname DNS validation failed.");
    }
    const data = (await response.json()) as {
      Status?: number;
      Answer?: Array<{ type?: number; data?: string }>;
    };
    if (data.Status !== 0 && data.Status !== 3) {
      throw new Error("Webhook hostname DNS validation failed.");
    }
    for (const answer of data.Answer ?? []) {
      if ((type === "A" && answer.type === 1) || (type === "AAAA" && answer.type === 28)) {
        if (answer.data) answers.push(answer.data);
      }
    }
  }
  if (answers.length === 0 || answers.some((answer) => !isPublicIpAddress(answer))) {
    throw new Error("Webhook hostname must resolve only to public IP addresses.");
  }
}

export async function validatePublicHttpsWebhookUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Webhook URL must be a valid absolute HTTPS URL.");
  }

  if (
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    url.hash !== "" ||
    (url.port !== "" && url.port !== "443")
  ) {
    throw new Error("Webhook URL must use HTTPS on port 443 and contain no credentials or fragment.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (rejectLocalHostname(hostname)) {
    throw new Error("Webhook URL cannot target a local or internal hostname.");
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.includes(":")) {
    if (!isPublicIpAddress(hostname)) {
      throw new Error("Webhook URL cannot target a private, loopback or reserved IP address.");
    }
  } else {
    await resolvePublicHostname(hostname);
  }

  return url;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function hmac(secret: string, value: string): Promise<string> {
  const decoded = atob(secret.slice(6));
  const keyBytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return base64(new Uint8Array(signature));
}

export async function webhookMessageId(
  subscriptionId: string,
  eventId: string,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(subscriptionId + ":" + eventId),
  );
  return "msg_" + Array.from(new Uint8Array(digest))
    .slice(0, 20)
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

export type WebhookAttemptResult =
  | { kind: "delivered" }
  | { kind: "permanent"; reason: string }
  | { kind: "retry"; reason: string };

export async function postSignedWebhook(input: {
  subscriptionId: string;
  url: string;
  secret: string;
  body: Record<string, unknown>;
}): Promise<WebhookAttemptResult> {
  try {
    const url = await validatePublicHttpsWebhookUrl(input.url);
    const body = JSON.stringify(input.body);
    const messageId = await webhookMessageId(
      input.subscriptionId,
      String(input.body.eventId ?? ""),
    );
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await hmac(
      input.secret,
      messageId + "." + timestamp + "." + body,
    );
    const response = await fetch(url.toString(), {
      method: "POST",
      redirect: "manual",
      headers: {
        "content-type": "application/json",
        "webhook-id": messageId,
        "webhook-timestamp": timestamp,
        "webhook-signature": "v1," + signature,
        "X-MCP-Subscription-Id": input.subscriptionId,
      },
      body,
      signal: AbortSignal.timeout(5000),
    });

    if (response.status >= 200 && response.status < 300) {
      return { kind: "delivered" };
    }
    if (response.status === 410 || response.status === 413) {
      return { kind: "permanent", reason: "receiver_rejected_delivery_" + response.status };
    }
    if (response.status >= 300 && response.status < 400) {
      return { kind: "permanent", reason: "webhook_redirect_rejected" };
    }
    return { kind: "retry", reason: "webhook_http_" + response.status };
  } catch (error) {
    return {
      kind: "retry",
      reason: error instanceof Error ? error.message.slice(0, 200) : "webhook_network_error",
    };
  }
}
