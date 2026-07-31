import mongoose, { Schema } from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";

const user_schema = new Schema(
  {
    username: {
      // our sites username/user_id & they will be stored in lowercase so basically a username with same string but with different camel/snake type will considered same
      type: String,
      required: [true, "username is required"],
      index: true,
      lowercase: true,
      unique: true,
      trim: true,
    },
    email: {
      type: String,
      required: [true, "email is required"],
      lowercase: true,
      unique: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, "password is required"],
    },
    cf_handle: {
      type: String,
      required: [true, "Default CodeForces is required"],
      lowercase: true,
      trim: true,
    },
    profile_pic: {
      type: String,
      default: "",
    },
    friends: [
      {
        type: String,
        lowercase: true,
        trim: true,
      },
    ],
    current_rating: {
      type: Number,
      default: 0,
    },
    max_rating: { //  I am giving frontend the work to do what they want to do with this rather explicitely giving the max honour with max_rating they can easily calculate it if needed
      type: Number,
      default: 0,
    },
    refresh_token: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);


user_schema.pre("save", async function () {
  if (!this.isModified("password")) return;

  this.password = await bcrypt.hash(this.password, 10);
});

user_schema.methods.is_password_valid = async function (password) {
  return await bcrypt.compare(password, this.password);
};

user_schema.methods.generate_access_token = function () {
  return jwt.sign(
    {
      _id: this._id,
      username: this.username,
      email: this.email,
    },
    process.env.ACCESS_TOKEN_SECRET,
    {
      expiresIn: process.env.ACCESS_TOKEN_EXPIRY,
    }
  );
};

user_schema.methods.generate_refresh_token = function () {
  return jwt.sign(
    {
      _id: this._id,
    },
    process.env.REFRESH_TOKEN_SECRET,
    {
      expiresIn: process.env.REFRESH_TOKEN_EXPIRY,
    }
  );
};

export const User = mongoose.model("User", user_schema);