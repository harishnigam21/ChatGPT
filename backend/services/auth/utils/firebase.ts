import { accessSync } from "node:fs";
import { applicationDefault, initializeApp } from "firebase-admin/app";

const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
if (!projectId) throw new Error("FIREBASE_PROJECT_ID is required");

const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (credentialsPath) {
  try {
    accessSync(credentialsPath);
  } catch {
    throw new Error("GOOGLE_APPLICATION_CREDENTIALS must point to a readable credential file");
  }
}

export const app = initializeApp({ projectId, credential: applicationDefault() });
