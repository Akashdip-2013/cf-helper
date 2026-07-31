import { Router } from "express";
import {
  login_user,
  register_user,
  logout_user,
  refresh_access_token,
  change_profile_pic,
  get_current_user,
  change_current_password,
  update_codeforces_id,
  add_friend,
  remove_friend,
  get_friends_list,
} from "../controllers/user.controller.js";
import { upload } from "../middlewares/multer.middleware.js";
import { verify_jwt } from "../middlewares/auth.middleware.js";

const router = Router();

// Public routes
router.route("/register").post(
  upload.fields([
    {
      name: "profile_pic",
      maxCount: 1,
    },
  ]),
  register_user
);
router.route("/login").post(login_user);
router.route("/refresh-token").post(refresh_access_token);

// Secured routes (Requires JWT verification)
router.route("/current-user").get(verify_jwt, get_current_user);
router.route("/logout").post(verify_jwt, logout_user);
router.route("/change-password").post(verify_jwt, change_current_password);
router
  .route("/change-profile-pic")
  .post(verify_jwt, upload.single("profile_pic"), change_profile_pic);

// Codeforces active handle management
router.route("/update-cf-handle").patch(verify_jwt, update_codeforces_id);

// Friends panel routes
router.route("/friends").get(verify_jwt, get_friends_list);
router.route("/friends/add").post(verify_jwt, add_friend);
router.route("/friends/remove").post(verify_jwt, remove_friend);

export default router;