import { async_handler } from "../utils/async_handler.js";
import { api_error } from "../utils/api_error.js";
import { User } from "../models/user.model.js";
import { upload_on_cloudinary } from "../utils/cloudinary.js";
import { api_response } from "../utils/api_response.js";
import jwt from "jsonwebtoken";

const get_cookie_options = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
});

const generate_access_and_referesh_tokens = async (user_id) => {
  try {
    const user = await User.findById(user_id);
    const access_token = user.generate_access_token();
    const refresh_token = user.generate_refresh_token();

    user.refresh_token = refresh_token;
    await user.save({ validateBeforeSave: false });

    return { access_token, refresh_token };
  } catch (error) {
    console.log("Error on generating Tokens. (user.controller.js, generate_access_refresh_tokens())");
    throw new api_error(500, error?.message || "Something went wrong while generating access_refresh-tokens. (generate_access_and_referesh_tokens) (user.controller.js)")
  }
};

const register_user = async_handler(async (req, res) => {
  const { 
    username,
    email,
    password,
    cf_handle 
  } = req.body;

  if (
    [username, email, password, cf_handle].some(
      (field) => field?.trim() === ""
    )
  ) {
    throw new api_error(400, "All fields are required");
  }

  const existed_user = await User.findOne({
    $or: [
      username ? { username: username?.toLowerCase().trim() } : null,
      email ? { email: email?.toLowerCase().trim() } : null,
    ].filter(Boolean),
  });

  if (existed_user) {
    throw new api_error(409, "User with email or username already exists");
  }

  let profile_pic_url = "";
  if (req.files && req.files.profile_pic && req.files.profile_pic.length > 0) {
    const profile_pic_local_path = req.files.profile_pic[0].path;
    const uploaded_pic = await upload_on_cloudinary(profile_pic_local_path);
    if (uploaded_pic) {
      profile_pic_url = uploaded_pic.url;
    }
  }

  const user = await User.create({
    username: username?.toLowerCase().trim(),
    email: email?.toLowerCase().trim(),
    password,
    cf_handle: cf_handle?.toLowerCase().trim(),
    profile_pic: profile_pic_url
  });

  const {access_token, refresh_token} = await generate_access_and_referesh_tokens(user._id)

  const created_user = await User.findById(user._id).select(
    "-password -refresh_token"
  );

  if (!created_user) {
    throw new api_error(
      500,
      "Something went wrong while registering the user"
    );
  }

  const options = get_cookie_options();

  return res
    .status(201)
    .cookie("access_token", access_token, options)
    .cookie("refresh_token", refresh_token, options)
    .json(
      new api_response(200, created_user, "User registered successfully")
    );
});

const login_user = async_handler(async (req, res) => {
  const { email, username, password } = req.body;

  if (!username && !email) {
    throw new api_error(400, "Username or email is required");
  }

  if (!password) {
    throw new api_error(400, "Password is required");
  }

  // Look up by lowercase username or email
  const user = await User.findOne({
    $or: [
      username ? { username: username.toLowerCase().trim() } : null,
      email ? { email: email.toLowerCase().trim() } : null,
    ].filter(Boolean),
  });

  if (!user) {
    throw new api_error(404, "User does not exist");
  }

  const is_password_valid = await user.is_password_valid(password);

  if (!is_password_valid) {
    throw new api_error(401, "Invalid user credentials");
  }

  const { access_token, refresh_token } =
    await generate_access_and_referesh_tokens(user._id);

  const logged_in_user = await User.findById(user._id).select(
    "-password -refresh_token"
  );

  const options = get_cookie_options();

  return res
    .status(200)
    .cookie("access_token", access_token, options)
    .cookie("refresh_token", refresh_token, options)
    .json(
      new api_response(
        200,
        {
          user: logged_in_user,
          access_token,
          refresh_token,
        },
        "User logged in successfully"
      )
    );
});

const logout_user = async_handler(async (req, res) => {
  // console.log(user.username);

  await User.findByIdAndUpdate(
    req.user._id,
    {
      $unset: {
        refresh_token: 1,
      },
    },
    {
      new: true,
    }
  );

  const options = get_cookie_options();


  return res
    .status(200)
    .clearCookie("access_token", options)
    .clearCookie("refresh_token", options)
    .json(new api_response(200, {}, "User logged out"));
});

const refresh_access_token = async_handler(async (req, res) => {
  try {
    const incoming_refresh_token =
      req.cookies?.refresh_token || req.body?.refresh_token;
  
    if (!incoming_refresh_token) {
      throw new api_error(401, "Un-authorized request");
    }

    const decoded_token = jwt.verify(
      incoming_refresh_token,
      process.env.REFRESH_TOKEN_SECRET
    );

    const user = await User.findById(decoded_token?._id);

    if (!user) {
      throw new api_error(401, "Invalid refresh token");
    }

    if (incoming_refresh_token !== user.refresh_token) {
      throw new api_error(401, "Refresh token is expired or used");
    }

    const options = get_cookie_options();


    const { access_token, refresh_token: new_refresh_token } = await generate_access_and_referesh_tokens(user._id);

    return res
      .status(200)
      .cookie("access_token", access_token, options)
      .cookie("refresh_token", new_refresh_token, options)
      .json(
        new api_response(
          200,
          { access_token, refresh_token: new_refresh_token },
          "Access token refreshed"
        )
      );
  } catch (error) {
    throw new api_error(401, error?.message || "Invalid refresh token");
  }
});

const change_current_password = async_handler(async (req, res) => {
  const { old_password, new_password } = req.body;

  const user = await User.findById(req.user?._id);
  const is_password_correct = await user.is_password_valid(old_password);

  if (!is_password_correct) {
    throw new api_error(400, "Invalid old password");
  }

  user.password = new_password;
  await user.save();

  return res
    .status(200)
    .json(new api_response(200, {}, "Password changed successfully"));
});

const get_current_user = async_handler(async (req, res) => {
  return res
    .status(200)
    .json(new api_response(200, req.user, "Current user fetched successfully"));
});

const change_profile_pic = async_handler(async (req, res) => {
  const profile_pic_local_path = req.file?.path;

  if (!profile_pic_local_path) {
    throw new api_error(400, "Profile picture file is missing");
  }

  const profile_pic = await upload_on_cloudinary(profile_pic_local_path);

  if (!profile_pic?.url) {
    throw new api_error(400, "Error while uploading profile picture");
  }

  const user = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        profile_pic: profile_pic.url,
      },
    },
    { new: true }
  ).select("-password -refresh_token");

  return res
    .status(200)
    .json(
      new api_response(200, user, "Profile picture updated successfully")
    );
});

const update_codeforces_id = async_handler(async (req, res) => {
  const { cf_handle } = req.body;
  
  if (!cf_handle || cf_handle.trim() === "") {
    throw new api_error(400, "Codeforces handle is required");
  }

  const updated_user = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        cf_handle: cf_handle.toLowerCase().trim(),
      },
    },
    { new: true }
  ).select("-password -refresh_token");

  return res
    .status(200)
    .json(
      new api_response(
        200,
        updated_user,
        "Codeforces handle updated successfully"
      )
    );
});

const add_friend = async_handler(async (req, res) => {
  const { friend } = req.body;

  if (!friend || friend.trim() === "") {
    throw new api_error(400, "Codeforces handle is required");
  }

  const clean_handle = friend.toLowerCase().trim();

  const updated_user = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $addToSet: {
        friends: clean_handle,
      },
    },
    { new: true }
  ).select("-password -refresh_token");

  return res
    .status(200)
    .json(
      new api_response(
        200,
        updated_user.friends,
        "Friend handle added successfully"
      )
    );
});

const remove_friend = async_handler(async (req, res) => {
  const { handle } = req.body;

  if (!handle || handle.trim() === "") {
    throw new api_error(400, "Codeforces handle is required");
  }

  const clean_handle = handle.toLowerCase().trim();

  const updated_user = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $pull: {
        friends: clean_handle,
      },
    },
    { new: true }
  ).select("-password -refresh_token");

  return res
    .status(200)
    .json(
      new api_response(
        200,
        updated_user.friends,
        "Friend handle removed successfully"
      )
    );
});

const get_friends_list = async_handler(async (req, res) => {
  const user = await User.findById(req.user?._id).select("friends");

  if(!user){
    throw new api_error(400, `User not found.`)
  }

  return res
    .status(200)
    .json(
      new api_response(
        200,
        user.friends || [],
        "Friends list fetched successfully"
      )
    );
});

export {
  register_user,
  login_user,
  logout_user,
  refresh_access_token,
  change_current_password,
  get_current_user,
  change_profile_pic,
  update_codeforces_id,
  add_friend,
  remove_friend,
  get_friends_list,
};