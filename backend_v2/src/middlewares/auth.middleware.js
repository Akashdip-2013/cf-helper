import { User } from "../models/user.model.js";
import { api_error } from "../utils/api_error.js";
import { async_handler } from "../utils/async_handler.js";
import jwt from "jsonwebtoken";

export const verify_jwt = async_handler(async (req, _, next) => {
  try {
    // Trim whitespace to prevent empty/malformed token strings
    const token =
      req.cookies?.access_token ||
      req.header("Authorization")?.replace(/^Bearer\s+/, "").trim();

    if (!token) {
      throw new api_error(401, "Unauthorized request.");
    }

    const decoded_token = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);

    const user = await User.findById(decoded_token?._id).select(
      "-password -refresh_token"
    );

    if (!user) {
      throw new api_error(401, "Invalid access token.");
    }

    req.user = user;
    next();
  } catch (error) {
    throw new api_error(401, error?.message || "Invalid access token.");
  }
});

export const optional_verify_jwt = async_handler(async (req, _, next) => {
  try {
    // Safe extraction and trim
    const token =
      req.cookies?.access_token ||
      req.header("Authorization")?.replace(/^Bearer\s+/, "").trim();

    // If no token exists, proceed gracefully as an unauthenticated request
    if (!token) {
      req.user = null;
      return next();
    }

    const decoded_token = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);

    const user = await User.findById(decoded_token?._id).select(
      "-password -refresh_token"
    );

    req.user = user || null;
    return next();
  } catch (error) {
    // Log for debugging, but treat malformed/expired token as unauthenticated
    console.log("Optional JWT Auth skipped due to token error:", error.message);
    req.user = null;
    return next();
  }
});