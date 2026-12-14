const mongoose = require("mongoose");

const menuSchema = new mongoose.Schema(
  {
    vendor_id: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String },
    price: { type: Number },
    cuisine: { type: String },
    meal_type: { type: String },
    food_type: { type: String, default: "Veg" },
    menu_scope: { type: String },
    day_of_week: { type: String },
    month_name: { type: String },
    menu_date: { type: String },
    latitude: { type: Number },
    longitude: { type: Number },
    image: { type: String }, // JSON stringified array or single URL
    tiffin_items: { type: String, default: "[]" }, // JSON string
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

module.exports = mongoose.model("Menu", menuSchema);
