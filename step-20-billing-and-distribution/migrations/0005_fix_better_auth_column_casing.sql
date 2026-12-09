-- Align the remaining identifiers with Better Auth's generated D1 schema.
ALTER TABLE session RENAME COLUMN user_agent TO userAgent;
ALTER TABLE oauthClient RENAME COLUMN redirectURIs TO redirectUris;
ALTER TABLE oauthClient RENAME COLUMN postLogoutRedirectURIs TO postLogoutRedirectUris;
ALTER TABLE oauthResource RENAME COLUMN accessTokenTTL TO accessTokenTtl;
ALTER TABLE oauthResource RENAME COLUMN refreshTokenTTL TO refreshTokenTtl;
ALTER TABLE ssoProvider RENAME COLUMN oidc_config TO oidcConfig;
ALTER TABLE ssoProvider RENAME COLUMN saml_config TO samlConfig;








