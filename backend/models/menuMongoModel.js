const mongoose = require("mongoose");

const menuSchema = new mongoose.Schema(
  {
    vendor_id: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String },
    price: { type: Number },
    cuisine: { type: String },
    category: { type: String },
    meal_type: { type: String },
    food_type: { type: String, default: "Veg" },
    is_available: { type: Boolean, default: true },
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

menuSchema.index({ vendor_id: 1, is_available: 1, meal_type: 1 });
menuSchema.index({ meal_type: 1, is_available: 1, menu_scope: 1 });

module.exports = mongoose.model("Menu", menuSchema);
