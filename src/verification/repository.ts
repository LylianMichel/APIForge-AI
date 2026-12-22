import fs from "node:fs";
import path from "node:path";
import { Verification } from "../types/api";

const filePath = path.resolve("data/verifications.json");

export function getAllVerifications(): Verification[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }

  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

export function createDefaultVerification(apiUid: string): Verification {
  return {
    apiUid,
    pricing: "unknown",
    pricingSource: null,
    freeQuota: null,
    documentationStatus: "unknown",
    endpointStatus: "unknown",
    endpointUrl: null,
    httpStatus: null,
    responseTime: null,
    checkedAt: null,
    executable: false,
  };
}

export function getVerificationByApiUid(apiUid: string): Verification {
  return (
    getAllVerifications().find((item) => item.apiUid === apiUid) ??
    createDefaultVerification(apiUid)
  );
}

export function saveVerification(verification: Verification): void {
  const verifications = getAllVerifications();

  const index = verifications.findIndex(
    (item) => item.apiUid === verification.apiUid,
  );

  if (index === -1) {
    verifications.push(verification);
  } else {
    verifications[index] = verification;
  }

  fs.mkdirSync(path.dirname(filePath), {
    recursive: true,
  });

  fs.writeFileSync(filePath, JSON.stringify(verifications, null, 2), "utf-8");
}
