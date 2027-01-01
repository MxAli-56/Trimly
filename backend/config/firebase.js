import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const serviceAccountPath = path.join(
  __dirname,
  "serviceAccountKey.json"
);

// On a host without the key file (for example Render) the whole JSON can be
// put in FIREBASE_SERVICE_ACCOUNT_JSON. The file is used when it is not set.
const loadServiceAccount = () => {
  const fromEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (fromEnv) {
    try {
      return JSON.parse(fromEnv);
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON");
    }
  }

  return JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));
};

const serviceAccount = loadServiceAccount();

const app = getApps().length > 0
  ? getApps()[0]
  : initializeApp({
      credential: cert(serviceAccount),
    });

const adminAuth = getAuth(app);

export default adminAuth;
