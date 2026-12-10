import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual
} from "node:crypto";

const getKey = (purpose) => {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required for delivery OTP security.");
  }
  return createHash("sha256")
    .update(`foodorbit-delivery-otp:${purpose}:${process.env.JWT_SECRET}`)
    .digest();
};

export const generateDeliveryOtp = (orderId) => {
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey("encryption"), iv);
  const ciphertext = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);

  return {
    code,
    hash: createHmac("sha256", getKey("verification"))
      .update(`${orderId}:${code}`)
      .digest("hex"),
    encrypted: [
      iv.toString("hex"),
      cipher.getAuthTag().toString("hex"),
      ciphertext.toString("hex")
    ].join(".")
  };
};

export const decryptDeliveryOtp = (encrypted) => {
  const [ivHex, authTagHex, ciphertextHex] = String(encrypted || "").split(".");
  if (!ivHex || !authTagHex || !ciphertextHex) {
    throw new Error("Stored delivery OTP is invalid.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    getKey("encryption"),
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final()
  ]).toString("utf8");
};

export const verifyDeliveryOtp = (orderId, suppliedCode, expectedHash) => {
  if (!/^\d{6}$/.test(String(suppliedCode || "")) || !expectedHash) return false;

  const actualHash = createHmac("sha256", getKey("verification"))
    .update(`${orderId}:${suppliedCode}`)
    .digest();
  const expected = Buffer.from(expectedHash, "hex");
  return actualHash.length === expected.length && timingSafeEqual(actualHash, expected);
};

export const secureStringEquals = (actualValue, expectedValue) => {
  if (
    typeof actualValue !== "string" ||
    typeof expectedValue !== "string" ||
    !actualValue ||
    !expectedValue
  ) return false;
  const actual = Buffer.from(actualValue);
  const expected = Buffer.from(expectedValue);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};
