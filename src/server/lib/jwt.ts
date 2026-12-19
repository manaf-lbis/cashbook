import { SignJWT, jwtVerify } from 'jose';

export interface JwtUserPayload {
  userId: string;
  username: string;
  email?: string;
  role: string;
}

const getSecretKey = () =>
  new TextEncoder().encode(
    process.env.JWT_SECRET || 'cashbook_super_secure_jwt_secret_key_2026_!'
  );

export async function signAuthToken(payload: JwtUserPayload): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .sign(getSecretKey());
}

export async function verifyAuthToken(token: string): Promise<JwtUserPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.userId || !payload.username || !payload.role) {
      return null;
    }
    return {
      userId: String(payload.userId),
      username: String(payload.username),
      email: payload.email ? String(payload.email) : undefined,
      role: String(payload.role),
    };
  } catch {
    return null;
  }
}
