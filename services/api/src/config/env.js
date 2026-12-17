import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 8000),
  databaseUrl:
    process.env.DATABASE_URL ||
    "postgres://capstone:capstone_pass@localhost:5432/tourist_safety",
  jwtSecret: process.env.JWT_SECRET || "dev_capstone_jwt_secret_change_in_prod",
  aesKeyHex:
    process.env.AES_ENCRYPTION_KEY ||
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  dtidSalt: process.env.DTID_SALT || "capstone_dtid_salt_2026",
  mockBlockchain: process.env.MOCK_BLOCKCHAIN !== "false",
  rpcUrl: process.env.RPC_URL || "http://127.0.0.1:8545",
  signerPrivateKey:
    process.env.SIGNER_PRIVATE_KEY ||
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  defaultCity: process.env.DEFAULT_CITY || "Shillong",
  corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:5173,http://localhost:5174")
    .split(",")
    .map((s) => s.trim()),
};
