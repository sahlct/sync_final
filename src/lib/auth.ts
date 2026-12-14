import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import type { PortalType } from "@prisma/client";

export const ACCESS_COOKIE_NAME = "sync360_access";
export const REFRESH_COOKIE_NAME = "sync360_refresh";
export const VISIONLOOP_GUEST_COOKIE_NAME = "sync360_meet_guest";

const ACCESS_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ??
    "sync360-dev-jwt-secret-key-at-least-32-characters-long"
);
const REFRESH_SECRET = new TextEncoder().encode(
  process.env.JWT_REFRESH_SECRET ??
    "sync360-dev-refresh-secret-key-at-least-32-characters"
);

export interface AuthSessionPayload {
  userId: string;
  email: string;
  fullName: string;
  isSuperadmin: boolean;
  tenantId: string | null;
  tenantSlug: string | null;
  activePortal: PortalType;
  activeRoleId: string;
  activeRoleName: string;
  tokenType: "access";
}

export interface RefreshTokenPayload {
  userId: string;
  tenantId: string | null;
  activePortal: PortalType;
  activeRoleId: string;
  tokenType: "refresh";
}

export interface RoleSelectionPayload {
  userId: string;
  tenantId: string;
  tenantSlug: string;
  tokenType: "role_selection";
}

export interface VisionLoopGuestPayload {
  meetingId: string;
  tenantId: string;
  roomCode: string;
  shortCode: string;
  email: string;
  displayName: string;
  roleLabel: string;
  tokenType: "visionloop_guest";
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signAccessToken(
  payload: Omit<AuthSessionPayload, "tokenType">
): Promise<string> {
  return new SignJWT({ ...payload, tokenType: "access" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(ACCESS_SECRET);
}

export async function signRefreshToken(
  payload: Omit<RefreshTokenPayload, "tokenType">
): Promise<string> {
  return new SignJWT({ ...payload, tokenType: "refresh" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(REFRESH_SECRET);
}

export async function signRoleSelectionToken(
  payload: Omit<RoleSelectionPayload, "tokenType">
): Promise<string> {
  return new SignJWT({ ...payload, tokenType: "role_selection" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(ACCESS_SECRET);
}

export async function verifyAccessToken(
  token: string
): Promise<AuthSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, ACCESS_SECRET);
    if (payload.tokenType !== "access") return null;
    return payload as unknown as AuthSessionPayload;
  } catch {
    return null;
  }
}

export async function verifyRefreshToken(
  token: string
): Promise<RefreshTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, REFRESH_SECRET);
    if (payload.tokenType !== "refresh") return null;
    return payload as unknown as RefreshTokenPayload;
  } catch {
    return null;
  }
}

export async function verifyRoleSelectionToken(
  token: string
): Promise<RoleSelectionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, ACCESS_SECRET);
    if (payload.tokenType !== "role_selection") return null;
    return payload as unknown as RoleSelectionPayload;
  } catch {
    return null;
  }
}

export async function signVisionLoopGuestToken(
  payload: Omit<VisionLoopGuestPayload, "tokenType">
): Promise<string> {
  return new SignJWT({ ...payload, tokenType: "visionloop_guest" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(ACCESS_SECRET);
}

export async function verifyVisionLoopGuestToken(
  token: string
): Promise<VisionLoopGuestPayload | null> {
  try {
    const { payload } = await jwtVerify(token, ACCESS_SECRET);
    if (payload.tokenType !== "visionloop_guest") return null;
    return payload as unknown as VisionLoopGuestPayload;
  } catch {
    return null;
  }
}

export async function getVisionLoopGuestFromRequest(
  req?: NextRequest | Request
): Promise<VisionLoopGuestPayload | null> {
  let token: string | null = null;
  if (req && "cookies" in req && typeof req.cookies?.get === "function") {
    token = req.cookies.get(VISIONLOOP_GUEST_COOKIE_NAME)?.value ?? null;
  }
  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(VISIONLOOP_GUEST_COOKIE_NAME)?.value ?? null;
    } catch {
      token = null;
    }
  }
  if (!token) return null;
  return verifyVisionLoopGuestToken(token);
}

export function setVisionLoopGuestCookie(res: NextResponse, token: string) {
  const isProd = process.env.NODE_ENV === "production";
  res.cookies.set(VISIONLOOP_GUEST_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export function clearVisionLoopGuestCookie(res: NextResponse) {
  res.cookies.set(VISIONLOOP_GUEST_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function extractAccessToken(
  req?: NextRequest | Request
): Promise<string | null> {
  // 1. Mobile app / API client Bearer token takes precedence if present
  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) return token;
    }
    if ("cookies" in req && typeof req.cookies?.get === "function") {
      const c = req.cookies.get(ACCESS_COOKIE_NAME)?.value;
      if (c) return c;
    }
  }

  // 2. Fallback to Next.js Server cookies() store
  try {
    const cookieStore = await cookies();
    return cookieStore.get(ACCESS_COOKIE_NAME)?.value ?? null;
  } catch {
    return null;
  }
}

export async function getSessionFromRequest(
  req?: NextRequest | Request
): Promise<AuthSessionPayload | null> {
  const token = await extractAccessToken(req);
  if (!token) return null;
  return verifyAccessToken(token);
}

export function setAuthCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken: string
) {
  const isProd = process.env.NODE_ENV === "production";
  res.cookies.set(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  res.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearAuthCookies(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(REFRESH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
