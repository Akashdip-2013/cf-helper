import mongoose, {Schema} from "mongoose";

const problem_set_schema = new Schema(
  {
    problem_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true
    },
    contest_id: {
      type: String,
      required: true,
      trim: true
    },
    problem_index: {
      type: String,
      required: true,
      trim: true
    },
    problem_link: {
      type: String,
      required: true,
      trim: true
    },
    problem_name: {
      type: String,
      required: true,
      trim: true
    },
    problem_rating: {
      type: Number,
      default: 0,
      index: true
    },
    problem_tags: [
      {
        type: String,
        lowercase: true,
        trim: true,
      }
    ],
    solved_count: {
      type: Number,
      default: 0
    }
  },
  {
    timestamps: true
  }
)

export const Problem_set = mongoose.model("Problem_set", problem_set_schema)
