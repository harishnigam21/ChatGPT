import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { getAuth } from "firebase-admin/auth";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import User from "../models/User";
import { app } from "../utils/firebase";
import { getServerError } from "../utils/serverError";
import type { AuthRequest } from "../types/AuthRequest";
import { writeSessionCookies } from "../utils/sessionCookies";
import { profileFields, publicProfile } from "../utils/publicProfile";

function googleAvatar(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const googleHost = url.hostname === "googleusercontent.com" ||
      url.hostname.endsWith(".googleusercontent.com");
    return url.protocol === "https:" && googleHost && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

async function issueSession(res: Response, user: ReturnType<typeof publicProfile>, status: number) {
  const sessionId = randomUUID();
  const accessToken = jwt.sign(
    { id: user._id, sessionId },
    process.env.ACCESS_TOKEN_KEY as string,
    { expiresIn: "1d" },
  );
  const refreshToken = jwt.sign(
    { id: user._id },
    process.env.REFRESH_TOKEN_KEY as string,
    { expiresIn: "7d", jwtid: randomUUID() },
  );
  const updated = await User.updateOne(
    { _id: user._id },
    {
      $set: { refreshToken, sessionId },
      $unset: { previousRefreshToken: "", previousRefreshUntil: "" },
    },
  );
  if (!updated.matchedCount) return res.status(401).json({ message: "Account no longer exists" });

  writeSessionCookies(res, accessToken, refreshToken);
  return res.status(status).json({ data: user });
}

async function loginWithGoogle(token: string, res: Response) {
  const decoded = await getAuth(app).verifyIdToken(token);
  if (decoded.firebase?.sign_in_provider !== "google.com") {
    return res.status(401).json({ message: "A Google sign-in token is required" });
  }

  const currentUser = await User.findOne({ fid: decoded.uid }).select(profileFields).lean();
  if (currentUser) return issueSession(res, publicProfile(currentUser), 200);

  const email = typeof decoded.email === "string" ? decoded.email.trim().toLowerCase() : "";
  if (!email || decoded.email_verified !== true) {
    return res.status(422).json({ message: "A verified Google email is required to create an account" });
  }

  await User.init();
  const sameEmail = await User.findOne({ email })
    .collation({ locale: "en", strength: 2 })
    .select(profileFields).lean();
  if (sameEmail) {
    if (sameEmail.fid === decoded.uid) return issueSession(res, publicProfile(sameEmail), 200);
    return res.status(409).json({ message: "This email is already linked to another account" });
  }

  const name = typeof decoded.name === "string" ? decoded.name.trim() : "";
  const [firstName = "User", ...lastName] = name ? name.split(/\s+/) : [];
  try {
    const result = await User.findOneAndUpdate(
      { fid: decoded.uid },
      {
        $setOnInsert: {
          email,
          firstName,
          lastName: lastName.join(" "),
          pic: googleAvatar(decoded.picture),
        },
      },
      { upsert: true, returnDocument: "after", includeResultMetadata: true, runValidators: true },
    ).select(profileFields);
    if (!result.value) throw new Error("Could not create Firebase user");
    return issueSession(res, publicProfile(result.value), result.lastErrorObject?.updatedExisting ? 200 : 201);
  } catch (error) {
    if ((error as { code?: number } | null)?.code !== 11000) throw error;

    // A competing signup can win the unique UID or email constraint.
    const account = await User.findOne({ fid: decoded.uid }).select(profileFields).lean();
    if (account) return issueSession(res, publicProfile(account), 200);
    return res.status(409).json({ message: "This email is already linked to another account" });
  }
}

export async function LogIn(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  if (req.get("X-Session-Request") !== "1") {
    return res.status(403).json({ message: "Invalid sign-in request" });
  }

  const { token, email, password } = req.body ?? {};
  try {
    if (typeof token === "string" && token) return await loginWithGoogle(token, res);
    if (typeof email !== "string" || !email.trim() || typeof password !== "string") {
      return res.status(400).json({ message: "Invalid login request" });
    }

    const user = await User.findOne({ email: email.trim() }).select("+password").lean();
    if (!user) return res.status(404).json({ message: "You are not registered yet" });
    if (!user.password) return res.status(400).json({ message: "Use your original sign-in method" });
    if (!(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Incorrect password" });
    }
    return await issueSession(res, publicProfile(user), 200);
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (["auth/argument-error", "auth/invalid-id-token", "auth/id-token-expired", "auth/id-token-revoked"].includes(code ?? "")) {
      return res.status(401).json({ message: "Google credentials are invalid or expired" });
    }
    return getServerError(res, error, "LogIn controller");
  }
}

export async function getUser(req: AuthRequest, res: Response) {
  res.set("Cache-Control", "no-store");
  return res.status(200).json({ data: req.user });
}
