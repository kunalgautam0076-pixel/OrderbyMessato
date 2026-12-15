require("dotenv").config();

const mongoose = require("mongoose");
const Vendor = require("../models/vendorMongoModel");
const Menu = require("../models/menuMongoModel");

const isoDate = (daysFromToday) => {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const seedItems = [
  {
    name: "Poha with Jalebi",
    description: "Light flattened-rice breakfast with peanuts and sweet jalebi.",
    price: 55,
    cuisine: "Maharashtrian",
    category: "Extras",
    meal_type: "Breakfast",
    food_type: "Veg",
    tiffin_items: [
      { category: "extras", name: "Poha", qty: "1", unit: "plate" },
      { category: "extras", name: "Jalebi", qty: "2", unit: "piece" },
    ],
  },
  {
    name: "Masala Dosa",
    description: "Crispy dosa with potato masala and sambar.",
    price: 85,
    cuisine: "South Indian",
    category: "Rice/Grain",
    meal_type: "Breakfast",
    food_type: "Veg",
    tiffin_items: [
      { category: "rice", name: "Masala Dosa", qty: "1", unit: "plate" },
      { category: "dal", name: "Sambar", qty: "1", unit: "bowl" },
      { category: "extras", name: "Coconut Chutney", qty: "1", unit: "bowl" },
    ],
  },
  {
    name: "Aloo Paratha Plate",
    description: "Two fresh aloo parathas with curd and pickle.",
    price: 75,
    cuisine: "Punjabi",
    category: "Roti/Bread",
    meal_type: "Breakfast",
    food_type: "Veg",
    tiffin_items: [
      { category: "roti", name: "Aloo Paratha", qty: "2", unit: "piece" },
      { category: "extras", name: "Curd", qty: "1", unit: "bowl" },
      { category: "extras", name: "Pickle", qty: "1", unit: "serving" },
    ],
  },
  {
    name: "Chicken Keema Paratha",
    description: "Spiced chicken keema stuffed parathas.",
    price: 115,
    cuisine: "Punjabi",
    category: "Roti/Bread",
    meal_type: "Breakfast",
    food_type: "Non-Veg",
    tiffin_items: [
      { category: "roti", name: "Chicken Keema Paratha", qty: "2", unit: "piece" },
      { category: "extras", name: "Curd", qty: "1", unit: "bowl" },
    ],
  },
  {
    name: "Classic Veg Thali",
    description: "A complete thali with roti, rice, dal and seasonal sabji.",
    price: 150,
    cuisine: "Indian",
    category: "Sabji",
    meal_type: "Lunch",
    food_type: "Veg",
    tiffin_items: [
      { category: "roti", name: "Roti", qty: "4", unit: "piece" },
      { category: "rice", name: "Jeera Rice", qty: "1", unit: "plate" },
      { category: "dal", name: "Dal Tadka", qty: "1", unit: "bowl" },
      { category: "sabji", name: "Mix Veg", qty: "1", unit: "bowl" },
      { category: "extras", name: "Salad", qty: "1", unit: "plate" },
    ],
  },
  {
    name: "Rajma Chawal",
    description: "Rajma curry served with steamed rice.",
    price: 130,
    cuisine: "Punjabi",
    category: "Dal/Curry",
    meal_type: "Lunch",
    food_type: "Veg",
    tiffin_items: [
      { category: "rice", name: "Steamed Rice", qty: "1", unit: "plate" },
      { category: "dal", name: "Rajma", qty: "1", unit: "bowl" },
      { category: "extras", name: "Salad", qty: "1", unit: "plate" },
    ],
  },
  {
    name: "Chicken Biryani",
    description: "Slow-cooked basmati rice with spiced chicken.",
    price: 190,
    cuisine: "Indian",
    category: "Rice/Grain",
    meal_type: "Lunch",
    food_type: "Non-Veg",
    tiffin_items: [
      { category: "rice", name: "Chicken Biryani", qty: "1", unit: "plate" },
      { category: "extras", name: "Raita", qty: "1", unit: "bowl" },
    ],
  },
  {
    name: "Paneer Tiffin",
    description: "Paneer curry, dal, roti and rice lunch box.",
    price: 140,
    cuisine: "Punjabi",
    category: "Dal/Curry",
    meal_type: "Lunch",
    food_type: "Veg",
    tiffin_items: [
      { category: "roti", name: "Roti", qty: "3", unit: "piece" },
      { category: "rice", name: "Steamed Rice", qty: "1", unit: "plate" },
      { category: "dal", name: "Chana Dal", qty: "1", unit: "bowl" },
      { category: "sabji", name: "Paneer Butter Masala", qty: "1", unit: "bowl" },
    ],
  },
  {
    name: "Paneer Butter Masala Tiffin",
    description: "Paneer butter masala with phulka and jeera rice.",
    price: 165,
    cuisine: "Punjabi",
    category: "Sabji",
    meal_type: "Dinner",
    food_type: "Veg",
    tiffin_items: [
      { category: "roti", name: "Phulka", qty: "4", unit: "piece" },
      { category: "rice", name: "Jeera Rice", qty: "1", unit: "plate" },
      { category: "sabji", name: "Paneer Butter Masala", qty: "1", unit: "bowl" },
      { category: "extras", name: "Raita", qty: "1", unit: "bowl" },
    ],
  },
  {
    name: "Chicken Curry Rice",
    description: "Home-style chicken curry with steamed rice.",
    price: 195,
    cuisine: "Indian",
    category: "Rice/Grain",
    meal_type: "Dinner",
    food_type: "Non-Veg",
    tiffin_items: [
      { category: "rice", name: "Steamed Rice", qty: "1", unit: "plate" },
      { category: "dal", name: "Chicken Curry", qty: "1", unit: "bowl" },
      { category: "extras", name: "Salad", qty: "1", unit: "plate" },
    ],
  },
  {
    name: "Roti Sabji Tiffin",
    description: "Soft roti with seasonal dry sabji and dal.",
    price: 125,
    cuisine: "Indian",
    category: "Roti/Bread",
    meal_type: "Dinner",
    food_type: "Veg",
    tiffin_items: [
      { category: "roti", name: "Roti", qty: "5", unit: "piece" },
      { category: "dal", name: "Dal Tadka", qty: "1", unit: "bowl" },
      { category: "sabji", name: "Aloo Gobi", qty: "1", unit: "bowl" },
    ],
  },
  {
    name: "Sweet Tiffin",
    description: "Gulab jamun and kheer dessert portion.",
    price: 65,
    cuisine: "Indian",
    category: "Extras",
    meal_type: "Dinner",
    food_type: "Veg",
    tiffin_items: [
      { category: "extras", name: "Gulab Jamun", qty: "2", unit: "piece" },
      { category: "extras", name: "Kheer", qty: "1", unit: "bowl" },
    ],
  },
];

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 15000 });

    const shopName = process.env.SEED_VENDOR_SHOP_NAME || "Dolly ki Tapri";
    const vendor = await Vendor.findOne({ shop_name: shopName, status: "approved", is_active: true });

    if (!vendor) {
      throw new Error(`Approved vendor "${shopName}" was not found`);
    }

    await Vendor.updateOne(
      { _id: vendor._id },
      {
        $set: {
          location: "Ameerpet, Hyderabad, Telangana, India",
          latitude: 17.4375,
          longitude: 78.4482,
        },
      }
    );
    vendor.latitude = 17.4375;
    vendor.longitude = 78.4482;

    const imageUrls = [
      "https://images.unsplash.com/photo-1589301760014-d929f3979dbc",
      "https://images.unsplash.com/photo-1601050690597-df0568f70950",
      "https://images.unsplash.com/photo-1546833999-b9f581a1996d",
    ];

    for (let index = 0; index < seedItems.length; index += 1) {
      const item = seedItems[index];
      await Menu.updateOne(
        { vendor_id: vendor._id.toString(), name: item.name, menu_scope: "Daily" },
        {
          $set: {
            vendor_id: vendor._id.toString(),
            name: item.name,
            description: item.description,
            price: item.price,
            cuisine: item.cuisine,
            category: item.category,
            meal_type: item.meal_type,
            food_type: item.food_type,
            is_available: true,
            menu_scope: "Daily",
            day_of_week: new Date(`${isoDate(1 + (index % 7))}T00:00:00`).toLocaleDateString("en-US", { weekday: "long" }),
            month_name: null,
            menu_date: isoDate(1 + (index % 7)),
            latitude: vendor.latitude || null,
            longitude: vendor.longitude || null,
            image: JSON.stringify([`${imageUrls[index % imageUrls.length]}?auto=format&fit=crop&w=900&q=80`]),
            tiffin_items: JSON.stringify(item.tiffin_items),
          },
        },
        { upsert: true }
      );
    }

    console.log(`Seeded ${seedItems.length} menu items for ${vendor.shop_name}`);
  } catch (error) {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
