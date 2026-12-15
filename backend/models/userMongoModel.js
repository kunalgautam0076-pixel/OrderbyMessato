const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      default: "user",
    },
    user_number: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      default: "active",
      enum: ["active", "blocked"]
    },
    block_reason: {
      type: String,
      default: null
    },
    location: {
      type: String,
      default: null
    },
    food_type: {
      type: String,
      default: "Veg"
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
