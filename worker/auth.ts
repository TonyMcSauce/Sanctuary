import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** Google publishes the keys that sign Firebase ID tokens here. */
const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

let remoteKeys: JWTVerifyGetKey | null = null

export type VerifyToken = (token: string) => Promise<string>

/**
 * Returns a function that checks a Firebase ID token and gives back the user id.
 * The key source is a parameter so tests can use their own keys. There is no way to
 * switch verification off through configuration.
 */
export function createVerifier(projectId: string, keys?: JWTVerifyGetKey): VerifyToken {
  return async (token) => {
    const getKey = keys ?? (remoteKeys ??= createRemoteJWKSet(new URL(FIREBASE_JWKS_URL)))
    const { payload } = await jwtVerify(token, getKey, {
      algorithms: ['RS256'],
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    })
    const uid = payload.sub
    if (typeof uid !== 'string' || uid.length === 0 || uid.length > 128) throw new Error('Token has no valid subject.')
    return uid
  }
}
