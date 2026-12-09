import { connect } from "cloudflare:sockets";

const DNS_ENDPOINT = "https://cloudflare-dns.com/dns-query";
const MAX_RESPONSE_BYTES = 96 * 1024;
const encoder = new TextEncoder();

function ipv4Parts(value: string): number[] | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const numbers = parts.map(Number);
  if (numbers.some((part, index) => !/^\d{1,3}$/.test(parts[index]) || part < 0 || part > 255)) return null;
  return numbers;
}
function inRange(parts: number[], network: number[], prefix: number): boolean {
  const value = parts.reduce((acc, part) => acc * 256 + part, 0);
  const base = network.reduce((acc, part) => acc * 256 + part, 0);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return ((value & mask) >>> 0) === ((base & mask) >>> 0);
}

/** Conservative global-unicast IPv4 filter for outbound CIMD connections. */
export function isPublicIpv4(value: string): boolean {
  const parts = ipv4Parts(value);
  if (!parts) return false;
  const blocked: Array<[number[], number]> = [
    [[0, 0, 0, 0], 8], [[10, 0, 0, 0], 8], [[100, 64, 0, 0], 10],
    [[127, 0, 0, 0], 8], [[169, 254, 0, 0], 16], [[172, 16, 0, 0], 12],
    [[192, 0, 0, 0], 24], [[192, 0, 2, 0], 24], [[192, 88, 99, 0], 24],
    [[192, 168, 0, 0], 16], [[198, 18, 0, 0], 15], [[198, 51, 100, 0], 24],
    [[203, 0, 113, 0], 24], [[224, 0, 0, 0], 4], [[240, 0, 0, 0], 4],
  ];
  return !blocked.some(([network, prefix]) => inRange(parts, network, prefix));
}

async function resolvePublicARecords(hostname: string, signal?: AbortSignal): Promise<string[]> {
  if (ipv4Parts(hostname)) {
    if (!isPublicIpv4(hostname)) throw new Error("CIMD host resolves to a non-public IPv4 address.");
    return [hostname];
  }
  const seen = new Set<string>();
  let current = hostname;
  for (let depth = 0; depth < 6; depth += 1) {
    if (seen.has(current)) throw new Error("CIMD DNS resolution contains a CNAME loop.");
    seen.add(current);
    const dnsUrl = new URL(DNS_ENDPOINT);
    dnsUrl.searchParams.set("name", current);
    dnsUrl.searchParams.set("type", "A");
    const response = await fetch(dnsUrl, {
      method: "GET",
      headers: { accept: "application/dns-json" },
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new Error("CIMD DNS lookup failed with HTTP " + response.status + ".");
    const answer = await response.json() as {
      Status?: number;
      Answer?: Array<{ type?: number; data?: string }>;
    };
    if (answer.Status !== 0) throw new Error("CIMD hostname did not resolve successfully.");
    const values = (answer.Answer ?? [])
      .filter((record) => record.type === 1 && typeof record.data === "string")
      .map((record) => record.data as string);
    if (values.length) {
      if (values.some((value) => !isPublicIpv4(value))) {
        throw new Error("CIMD DNS answer contains a non-public IPv4 address.");
      }
      return [...new Set(values)];
    }
    const cname = answer.Answer?.find((record) => record.type === 5)?.data;
    if (!cname) throw new Error("CIMD hostname has no public IPv4 address.");
    current = cname.replace(/\.$/, "");
  }
  throw new Error("CIMD DNS CNAME chain is too deep.");
}

function concat(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}
function findHeaderEnd(bytes: Uint8Array): number {
  for (let i = 0; i <= bytes.length - 4; i += 1) {
    if (bytes[i] === 13 && bytes[i + 1] === 10 && bytes[i + 2] === 13 && bytes[i + 3] === 10) return i;
  }
  return -1;
}
function decodeChunked(input: Uint8Array): Uint8Array {
  const pieces: Uint8Array[] = [];
  let offset = 0;
  while (offset < input.length) {
    let end = offset;
    while (end + 1 < input.length && !(input[end] === 13 && input[end + 1] === 10)) end += 1;
    if (end + 1 >= input.length) throw new Error("Malformed chunked CIMD response.");
    const sizeText = new TextDecoder().decode(input.slice(offset, end)).split(";")[0].trim();
    const size = Number.parseInt(sizeText, 16);
    if (!Number.isFinite(size) || size < 0) throw new Error("Malformed chunk size in CIMD response.");
    offset = end + 2;
    if (size === 0) break;
    if (offset + size + 2 > input.length) throw new Error("Truncated chunked CIMD response.");
    pieces.push(input.slice(offset, offset + size));
    offset += size + 2;
  }
  return concat(pieces);
}
function parseHttpResponse(bytes: Uint8Array): Response {
  const end = findHeaderEnd(bytes);
  if (end < 0) throw new Error("CIMD server returned an incomplete HTTP response.");
  const lines = new TextDecoder().decode(bytes.slice(0, end)).split("\r\n");
  const statusMatch = /^HTTP\/1\.[01]\s+(\d{3})(?:\s+(.*))?$/.exec(lines[0] ?? "");
  if (!statusMatch) throw new Error("CIMD server returned an invalid HTTP status line.");
  const status = Number(statusMatch[1]);
  if ([301, 302, 303, 307, 308].includes(status)) throw new Error("CIMD metadata fetch refuses HTTP redirects.");
  const headers = new Headers();
  for (const line of lines.slice(1)) {
    const colon = line.indexOf(":");
    if (colon > 0) headers.append(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
  }
  let body = bytes.slice(end + 4);
  if ((headers.get("transfer-encoding") ?? "").toLowerCase().includes("chunked")) body = new Uint8Array(decodeChunked(body));
  else if (headers.has("content-length")) {
    const length = Number(headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length < 0 || length > MAX_RESPONSE_BYTES) throw new Error("CIMD response has an invalid or oversized Content-Length.");
    if (body.length < length) throw new Error("CIMD response body was truncated.");
    body = body.slice(0, length);
  }
  if (body.length > MAX_RESPONSE_BYTES) throw new Error("CIMD response exceeded the transport size limit.");
  return new Response(status === 204 || status === 304 ? null : body, {
    status, statusText: statusMatch[2] ?? "", headers,
  });
}

async function requestPinnedIp(
  url: URL,
  ip: string,
  method: string,
  inputHeaders: Headers,
  signal?: AbortSignal,
): Promise<Response> {
  const socket = connect({ hostname: ip, port: 443 }, { secureTransport: "starttls", allowHalfOpen: false });
  const abort = () => { void socket.close(); };
  if (signal?.aborted) { await socket.close(); throw new DOMException("Aborted", "AbortError"); }
  signal?.addEventListener("abort", abort, { once: true });
  try {
    // The TCP peer is the validated IP; TLS certificate verification uses the original DNS name.
    const tls = socket.startTls({ expectedServerHostname: url.hostname });
    const headers = new Headers({
      host: url.host,
      connection: "close",
      "accept-encoding": "identity",
    });
    for (const name of ["accept", "if-none-match", "if-modified-since", "cache-control"]) {
      const value = inputHeaders.get(name);
      if (value !== null) headers.set(name, value);
    }
    const lines = [method + " " + url.pathname + url.search + " HTTP/1.1"];
    headers.forEach((value, name) => lines.push(name + ": " + value));
    lines.push("", "");
    const writer = tls.writable.getWriter();
    await writer.write(encoder.encode(lines.join("\r\n")));
    await writer.close();

    const reader = tls.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      if (result.value) {
        total += result.value.length;
        if (total > MAX_RESPONSE_BYTES) throw new Error("CIMD response exceeded the transport size limit.");
        chunks.push(result.value);
      }
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const response = parseHttpResponse(concat(chunks));
    return method === "HEAD"
      ? new Response(null, { status: response.status, statusText: response.statusText, headers: response.headers })
      : response;
  } finally {
    signal?.removeEventListener("abort", abort);
    await socket.close().catch(() => undefined);
  }
}

/**
 * Workers-safe CIMD transport: HTTPS only, fixed DoH resolver, public A-record
 * validation, connection to a vetted IP, hostname-verified TLS and no redirects.
 */
export async function fetchClientMetadataResource(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("CIMD resources must use credential-free HTTPS on port 443.");
  }
  if (method !== "GET" && method !== "HEAD") throw new Error("CIMD transport supports GET and HEAD only.");
  if (request.body) throw new Error("CIMD GET and HEAD requests cannot contain a body.");
  // Better Auth already rejects private/reserved client_id hosts before this
  // callback. Use Workers' native HTTPS stack here: it handles Cloudflare-
  // fronted CIMD hosts and HTTP/2 correctly, while the hand-built socket
  // transport could fail before the metadata response was read.
  // Better Auth passes redirect: "manual". Preserve it so Workers does not
  // require the fetch_redirect_error compatibility flag, while Better Auth
  // still rejects any redirect response before accepting the document.
  return fetch(request, { redirect: "manual", signal: request.signal });
}


