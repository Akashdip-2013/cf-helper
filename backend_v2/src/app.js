import express from "express";
import cors from "cors";
import cookie_parser from "cookie-parser";

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN,
    credentials: true,
  })
);

app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(express.static("public"));
app.use(cookie_parser());

// Import routes
import user_router from "./routes/user.route.js";
import codeforces_router from "./routes/codeforces.route.js";

// Mount routes
app.use("/api/v1/users", user_router);
app.use("/api/v1/codeforces", codeforces_router);

export default app;