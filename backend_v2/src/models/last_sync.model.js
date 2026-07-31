import mongoose, {Schema} from "mongoose";

const handle_sync_schema = new Schema(
  {
    cf_handle: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    last_synced: {
      type: Date,
      required: true
    }
  },
  {
    timestamps: true
  }
)

export const Handle_sync = mongoose.model("Handle_sync", handle_sync_schema)