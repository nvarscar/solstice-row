import { describe, it, expect } from "vitest";
import crypto from "crypto";
import {
  isLegacyHash,
  hashPassword,
  verifyPassword,
  createToken,
  verifyToken,
  type Credentials,
} from "@/lib/auth";

function legacyHash(password: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(password).digest("hex");
}

describe("isLegacyHash", () => {
  it("recognizes a 64-char hex sha256 hash as legacy", () => {
    expect(isLegacyHash(legacyHash("hello", "secret"))).toBe(true);
  });

  it("does not recognize a bcrypt hash as legacy", () => {
    expect(isLegacyHash(hashPassword("hello"))).toBe(false);
  });

  it("does not recognize an arbitrary string as legacy", () => {
    expect(isLegacyHash("not-a-hash")).toBe(false);
  });
});

describe("hashPassword / verifyPassword (bcrypt)", () => {
  it("verifies a correct password against its bcrypt hash", () => {
    const creds: Credentials = {
      username: "admin",
      passwordHash: hashPassword("correct-password"),
      secret: "some-secret",
    };
    expect(verifyPassword("correct-password", creds)).toBe(true);
  });

  it("rejects an incorrect password against a bcrypt hash", () => {
    const creds: Credentials = {
      username: "admin",
      passwordHash: hashPassword("correct-password"),
      secret: "some-secret",
    };
    expect(verifyPassword("wrong-password", creds)).toBe(false);
  });

  it("produces a different hash each time (bcrypt salt)", () => {
    expect(hashPassword("same-password")).not.toBe(hashPassword("same-password"));
  });
});

describe("verifyPassword (legacy hmac-sha256)", () => {
  it("verifies a correct password against a legacy hash", () => {
    const secret = "legacy-secret";
    const creds: Credentials = {
      username: "admin",
      passwordHash: legacyHash("correct-password", secret),
      secret,
    };
    expect(verifyPassword("correct-password", creds)).toBe(true);
  });

  it("rejects an incorrect password against a legacy hash", () => {
    const secret = "legacy-secret";
    const creds: Credentials = {
      username: "admin",
      passwordHash: legacyHash("correct-password", secret),
      secret,
    };
    expect(verifyPassword("wrong-password", creds)).toBe(false);
  });
});

describe("createToken / verifyToken", () => {
  const secret = "token-secret";

  it("round-trips a username through a created token", () => {
    const creds: Credentials = { username: "admin", passwordHash: "x", secret };
    const token = createToken("admin", secret);
    expect(verifyToken(token, creds)).toBe("admin");
  });

  it("rejects a token verified against a different secret", () => {
    const token = createToken("admin", secret);
    const otherCreds: Credentials = {
      username: "admin",
      passwordHash: "x",
      secret: "different-secret",
    };
    expect(verifyToken(token, otherCreds)).toBeNull();
  });

  it("rejects a malformed token", () => {
    const creds: Credentials = { username: "admin", passwordHash: "x", secret };
    expect(verifyToken("not-a-valid-base64-token!!", creds)).toBeNull();
  });

  it("rejects a tampered token payload", () => {
    const creds: Credentials = { username: "admin", passwordHash: "x", secret };
    const token = createToken("admin", secret);
    const decoded = Buffer.from(token, "base64").toString("utf-8");
    const lastPipe = decoded.lastIndexOf("|");
    const tamperedPayload = decoded.slice(0, lastPipe).replace("admin", "attacker");
    const sig = decoded.slice(lastPipe + 1);
    const tamperedToken = Buffer.from(`${tamperedPayload}|${sig}`).toString("base64");
    expect(verifyToken(tamperedToken, creds)).toBeNull();
  });

  it("rejects an expired token", () => {
    const creds: Credentials = { username: "admin", passwordHash: "x", secret };
    const payload = `admin|${Date.now() - 31 * 24 * 60 * 60 * 1000}`;
    const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
    const expiredToken = Buffer.from(`${payload}|${sig}`).toString("base64");
    expect(verifyToken(expiredToken, creds)).toBeNull();
  });
});
