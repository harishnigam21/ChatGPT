import { NextFunction, Response } from "express";
import User from "../models/User";
import jwt from "jsonwebtoken";
import { AuthRequest } from "../types/AuthRequest";
import redisConnect from "../config/connect";
//This middleware checks request by accessing their token attached at req header, using jwt.verify it will verify and return result as per token validation. If token validates user can move forward otherwise unauthorized.
const jwtVerifier = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  try {
    const header = req.headers["authorization"];
    if (!header) {
      return res.status(400).json({
        message: "Looks Like you have not login yet",
        issue: "not verified",
      });
    }
    const token = header.split(" ")[1]; // bearer token...
    if (!token) {
      return res
        .status(403)
        .json({ message: "Invalid token format", issue: "not verified" });
    }
    const decoded = jwt.verify(
      token,
      process.env.ACCESS_TOKEN_KEY as string,
    ) as { id: string; sessionId?: string };
    const activeSession = await User.exists({
      _id: decoded.id,
      sessionId: decoded.sessionId ?? { $exists: false },
      refreshToken: { $exists: true, $nin: ["", null] },
    });
    if (!activeSession) {
      return res.status(401).json({
        message: "Session expired",
        issue: "not authenticated",
      });
    }
    const getUser = await redisConnect.get(`userInfo-${decoded.id}`);
    if (!getUser) {
      const UserExist = await User.findById(decoded.id).lean();
      if (!UserExist) {
        console.error("2.2 User no longer exists");
        return res
          .status(404)
          .json({ message: "User no longer exists", issue: "not verified" });
      }
      const eUser = {
        _id: UserExist._id,
        firstName: UserExist.firstName,
        lastName: UserExist.lastName,
        pic: UserExist.pic,
        gender: UserExist.gender,
        dob: UserExist.dob,
        email: UserExist.email,
      };
      await redisConnect.set(
        `userInfo-${UserExist._id}`,
        JSON.stringify(eUser),
        "EX",
        7 * 24 * 60 * 60,
      );
      req.user = {
        _id: UserExist._id.toString(),
        firstName: UserExist.firstName,
        lastName: UserExist?.lastName || null,
        email: UserExist.email,
        gender: UserExist.gender,
        dob: UserExist.dob,
        fid: UserExist?.fid || null,
      };
    } else {
      req.user = JSON.parse(getUser);
    }
    console.log("Auth: JWT verified successfully");

    next();
  } catch (err) {
    //All kind of jwt error is handled
    if (err instanceof jwt.TokenExpiredError) {
      return res.status(401).send({
        error: "Auth token expired. Please refresh.",
        issue: "token expired",
      });
    }
    if (err instanceof jwt.JsonWebTokenError) {
      if (err.message === "invalid signature") {
        return res
          .status(403)
          .send({ error: "Security alert: Invalid signature." });
      }
      return res.status(400).send({ error: "Token is malformed or invalid." });
    }
    if (err instanceof jwt.NotBeforeError) {
      return res
        .status(403)
        .send({ error: "Token not active yet. Check your system clock." });
    }
    console.error("Verifier Side Error : ", err);
    return res.status(500).json({ message: "Internal Server Error" });
  }
};
export default jwtVerifier;
