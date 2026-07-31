import mongoose, { Schema } from "mongoose";

const submission_schema = new Schema(
  {
    user_id: {
      // basically a reference to our user schema
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    cf_handle: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    cf_submission_id: {
      type: Number,
      required: true,
      unique: true
    },
    submission_time: {
      type: Date,
      required: true,
    },
    language: {
      type: String,
      required: true,
      trim: true
    },
    verdict: {
      type: String,
      required: true,
      trim: true
    },
    passed_test_count: {
      type: Number,
      required: true,
    },
    time_consumed_milli_sec: {
      type: Number,
      required: true,
    },
    memory_consumed_bytes: {
      type: Number,
      required: true,
    },
    source_code_link: {
      type: String,
      required: true,
      trim: true
    },

    // for heatmap optimization 
    is_first_ac: { 
      type: Boolean, 
      default: false,
    },

    // problem properties 
    problem_rating: {
      type: Number,
      default: 0,
    },
    tags: [
      {
        type: String,
        lowercase: true,
        trim: true,
      }
    ],
    problem_id: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: true
  }
);

submission_schema.index({ cf_handle: 1, verdict: 1, is_first_ac: 1 });
submission_schema.index({ cf_handle: 1, submission_time: 1 });

export const Submission = mongoose.model("Submission", submission_schema);