import { OAuth2Client } from "google-auth-library";

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

export type GoogleIdentity = { sub: string; email: string };

// "Chrome Extension" type OAuth clients only support chrome.identity.getAuthToken(),
// which returns an opaque access token (not a JWT id_token). We verify it by
// asking Google's tokeninfo endpoint whose token it is and confirming it was
// issued to *our* client id, instead of decoding a JWT locally.
export async function verifyGoogleAccessToken(accessToken: string): Promise<GoogleIdentity> {
  const info = await client.getTokenInfo(accessToken);
  if (info.aud !== process.env.GOOGLE_CLIENT_ID) {
    throw new Error("Access token was not issued to this app");
  }
  if (!info.sub || !info.email) {
    throw new Error("Google token info missing sub/email");
  }
  return { sub: info.sub, email: info.email };
}
