import { describe, expect, it } from "vitest";
import { isPublicIpv4 } from "../src/cimd-fetch";
import { notePrefix } from "../src/notes";
import type { AuthenticatedUser } from "../src/types";

describe("Step 04 security boundaries", () => {
  it("accepts global IPv4 addresses and rejects special-use ranges", () => {
    expect(isPublicIpv4("8.8.8.8")).toBe(true);
    expect(isPublicIpv4("1.1.1.1")).toBe(true);
    for (const ip of ["0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.1.1", "172.16.0.1", "192.168.1.1", "198.18.0.1", "203.0.113.4", "224.0.0.1", "255.255.255.255"]) {
      expect(isPublicIpv4(ip), ip).toBe(false);
    }
    expect(isPublicIpv4("not-an-ip")).toBe(false);
  });
  it("scopes notes to both the company and the user", () => {
    const a: AuthenticatedUser = { userId: "user-a", orgId: "org-a", role: "member" };
    const sameCompanyOtherUser: AuthenticatedUser = { userId: "user-b", orgId: "org-a", role: "member" };
    const otherCompany: AuthenticatedUser = { userId: "user-a", orgId: "org-b", role: "admin" };
    expect(notePrefix(a)).toBe("org:org-a:user:user-a:note:");
    expect(notePrefix(a)).not.toBe(notePrefix(sameCompanyOtherUser));
    expect(notePrefix(a)).not.toBe(notePrefix(otherCompany));
  });
});