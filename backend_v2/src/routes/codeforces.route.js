import { Router } from "express";
import { optional_verify_jwt, verify_jwt } from "../middlewares/auth.middleware.js";
import {
  problem_page,
  problem_set_codeforces_call,
  cf_profile_page
} from "../controllers/cf.controller.js";

const router = Router();

router.route("/problem-sheet").get(problem_set_codeforces_call)
router.route("/friends-problemset").get(optional_verify_jwt, problem_page)
router.route("/codeforces-profile").post(optional_verify_jwt, cf_profile_page)

export default router;