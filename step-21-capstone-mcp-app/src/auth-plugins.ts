import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { jwt, organization } from "better-auth/plugins";
import { ORG_CLAIM } from "./types";

export type MetadataFetcher = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

/**
 * Keep the schema generator and Worker runtime on exactly the same plugin
 * composition. The supplied fetcher is only invoked at runtime when CIMD
 * metadata is retrieved.
 */
export function createAuthPlugins(resource: string, fetchClientMetadataResource: MetadataFetcher) {
  let listUserOrganizations: (headers: Headers) => Promise<Array<{ id: string }>> = async () => [];

  const plugins = [
    jwt({ disableSettingJwtHeader: true }),
    organization({ creatorRole: "admin", allowUserToCreateOrganization: true }),
    mcp({
      loginPage: "/sign-in",
      consentPage: "/consent",
      resource,
      scopes: ["openid", "profile", "email", "mcp:read", "mcp:write"],
      refreshTokenReuseInterval: 0,
      postLogin: {
        page: "/select-organization",
        shouldRedirect: async ({ session, headers, isContinuation }) => {
          const organizations = await listUserOrganizations(headers);
          const active = organizations.some((item) => item.id === session.activeOrganizationId);
          return !active || (!isContinuation && organizations.length > 1);
        },
        consentReferenceId: ({ session }) => {
          if (!session.activeOrganizationId) {
            throw new Error("Choose a GearStock company before authorizing this connector.");
          }
          return session.activeOrganizationId as string;
        },
      },
      customAccessTokenClaims: ({ referenceId }) => ({ [ORG_CLAIM]: referenceId }),
    }),
    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
      metadataStaleIfError: "6h",
      metadataFetchPolicy: {
        minimumFetchInterval: 1,
        maximumConcurrentFetches: 16,
        maximumConcurrentFetchesPerOrigin: 4,
        maximumFetchesPerMinute: 120,
        maximumFetchesPerOriginPerMinute: 30,
      },
    }),
  ];

  return {
    plugins,
    setOrganizationLister(lister: (headers: Headers) => Promise<Array<{ id: string }>>) {
      listUserOrganizations = lister;
    },
  };
}
