import { describe, expect, it } from "vitest";
import {
  isPublicIpAddress,
  isValidWebhookSecret,
} from "../src/webhook-security";

describe("webhook destination and secret validation", () => {
  it("rejects loopback, private, link-local, shared and reserved IPv4 addresses", () => {
    for (const address of [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "192.0.2.1",
      "198.51.100.1",
      "203.0.113.1",
      "224.0.0.1",
    ]) {
      expect(isPublicIpAddress(address), address).toBe(false);
    }
  });

  it("accepts a public IPv4 and global IPv6 address", () => {
    expect(isPublicIpAddress("1.1.1.1")).toBe(true);
    expect(isPublicIpAddress("2606:4700:4700::1111")).toBe(true);
  });

  it("requires Standard Webhooks secret format and decoded key length", () => {
    const valid = "whsec_" + btoa("a".repeat(32));
    expect(isValidWebhookSecret(valid)).toBe(true);
    expect(isValidWebhookSecret("plain-text-secret")).toBe(false);
    expect(isValidWebhookSecret("whsec_" + btoa("short"))).toBe(false);
  });
});
