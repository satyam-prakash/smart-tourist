import bcrypt from "bcryptjs";
import crypto from "crypto";
import { query, pool } from "./pool.js";
import { encryptPII, computeDtidCommitment } from "../config/crypto.js";

async function seedDemo() {
  console.log("Seeding demo Tourist & Authority accounts...");

  const touristHash = await bcrypt.hash("tourist123", 10);
  const authorityHash = await bcrypt.hash("authority123", 10);

  await query(
    `INSERT INTO users (full_name, email, phone, role, password_hash)
     VALUES ($1, $2, $3, 'TOURIST', $4)
     ON CONFLICT (email) DO NOTHING`,
    ["Aarav Sharma", "tourist@demo.com", "+91-9876543210", touristHash]
  );

  await query(
    `INSERT INTO users (full_name, email, phone, role, password_hash)
     VALUES ($1, $2, $3, 'AUTHORITY', $4)
     ON CONFLICT (email) DO NOTHING`,
    ["Inspector Meera Devi", "authority@demo.com", "+91-9811122233", authorityHash]
  );

  const touristRes = await query(`SELECT id FROM users WHERE email = 'tourist@demo.com'`);
  const touristId = touristRes.rows[0].id;

  const existingDtid = await query(`SELECT id FROM digital_tourist_ids WHERE user_id = $1`, [touristId]);
  if (existingDtid.rowCount === 0) {
    const dtidCode = "DTID-2026-DEMO01";
    const validFrom = new Date();
    const validUntil = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const identityHash = computeDtidCommitment({
      dtidCode,
      kycRef: "PASS-IND-998877",
      validFromUnix: Math.floor(validFrom.getTime() / 1000),
      validUntilUnix: Math.floor(validUntil.getTime() / 1000),
    });

    await query(
      `INSERT INTO digital_tourist_ids
       (user_id, dtid_code, encrypted_kyc_blob, encrypted_emergency_contacts, device_hmac_key, permit_type, identity_hash, chain_tx_hash, valid_from, valid_until)
       VALUES ($1, $2, $3, $4, $5, 'ILP', $6, $7, $8, $9)`,
      [
        touristId,
        dtidCode,
        encryptPII({ fullName: "Aarav Sharma", docType: "PASSPORT", docMasked: "****8877" }),
        encryptPII([{ name: "Priya Sharma", relation: "Sister", phone: "+91-9800011122" }]),
        crypto.randomBytes(16).toString("hex"),
        identityHash,
        "0xdemo_seed_tx_hash",
        validFrom,
        validUntil,
      ]
    );
  }

  console.log("Demo seed complete.");
  console.log("  Tourist login:   tourist@demo.com / tourist123");
  console.log("  Authority login: authority@demo.com / authority123");
  await pool.end();
}

seedDemo().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
