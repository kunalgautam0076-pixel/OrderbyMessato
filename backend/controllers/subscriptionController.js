const {
  SubscriptionPlan,
  UserSubscription,
  VendorSubscription,
} = require("../models/subscriptionMongoModel");
const User = require("../models/userMongoModel");
const Vendor = require("../models/vendorMongoModel");

exports.getPlans = async (req, res) => {
  try {
    const plans = await SubscriptionPlan.find().sort({ _id: -1 }).lean();
    res.json(plans.map((p) => ({ ...p, id: p._id })));
  } catch (err) {
    console.error("GET PLANS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch plans" });
  }
};

exports.createPlan = async (req, res) => {
  try {
    const { type, name, price, duration_days, features } = req.body;

    if (!type || !name || !price || !duration_days) {
      return res.status(400).json({ message: "All fields required" });
    }

    const newPlan = new SubscriptionPlan({
      type,
      name,
      price: Number(price),
      duration_days: Number(duration_days),
      features: features || {}
    });

    const savedPlan = await newPlan.save();

    res.json({
      message: "Plan created successfully",
      planId: savedPlan._id
    });
  } catch (err) {
    console.error("CREATE PLAN ERROR:", err);
    res.status(500).json({ message: "Plan creation failed" });
  }
};

exports.assignUserPlan = async (req, res) => {
  try {
    const { user_id, plan_id, start_date, end_date } = req.body;

    if (!user_id || !plan_id) {
      return res.status(400).json({ message: "User & plan required" });
    }

    await UserSubscription.updateMany(
      { user_id, status: 'active' },
      { $set: { status: 'expired' } }
    );

    const newSub = new UserSubscription({
      user_id,
      plan_id,
      start_date: start_date || null,
      end_date: end_date || null,
      status: 'active'
    });

    await newSub.save();

    res.json({ message: "User subscription assigned successfully" });
  } catch (err) {
    console.error("ASSIGN USER PLAN ERROR:", err);
    res.status(500).json({ message: "Assign user plan failed" });
  }
};

exports.assignVendorPlan = async (req, res) => {
  try {
    const { vendor_id, plan_id, start_date, end_date } = req.body;

    if (!vendor_id || !plan_id) {
      return res.status(400).json({ message: "Vendor & plan required" });
    }

    await VendorSubscription.updateMany(
      { vendor_id, status: 'active' },
      { $set: { status: 'expired' } }
    );

    const newSub = new VendorSubscription({
      vendor_id,
      plan_id,
      start_date: start_date || null,
      end_date: end_date || null,
      status: 'active'
    });

    const savedSub = await newSub.save();

    res.json({
      message: "Vendor subscription assigned successfully",
      id: savedSub._id
    });
  } catch (err) {
    console.error("ASSIGN VENDOR PLAN ERROR:", err);
    res.status(500).json({ message: "Assign vendor plan failed" });
  }
};

exports.getUserSubscriptions = async (req, res) => {
  try {
    const subscriptions = await UserSubscription.find()
      .populate('user_id', 'name email')
      .populate('plan_id', 'name')
      .sort({ _id: -1 });

    const formatted = subscriptions.map(sub => ({
      id: sub._id,
      user_name: sub.user_id ? sub.user_id.name : null,
      email: sub.user_id ? sub.user_id.email : null,
      plan_name: sub.plan_id ? sub.plan_id.name : null,
      start_date: sub.start_date,
      end_date: sub.end_date,
      status: sub.status
    }));

    res.json(formatted);
  } catch (err) {
    console.error("GET USER SUBSCRIPTIONS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch user subscriptions" });
  }
};

exports.getVendorSubscriptions = async (req, res) => {
  try {
    const subscriptions = await VendorSubscription.find()
      .populate('vendor_id', 'shop_name')
      .populate('plan_id', 'name')
      .sort({ _id: -1 });

    const formatted = subscriptions.map(sub => ({
      id: sub._id,
      vendor_name: sub.vendor_id ? sub.vendor_id.shop_name : null,
      plan_name: sub.plan_id ? sub.plan_id.name : null,
      start_date: sub.start_date,
      end_date: sub.end_date,
      status: sub.status,
      created_at: sub.createdAt || sub.created_at
    }));

    res.json(formatted);
  } catch (err) {
    console.error("GET VENDOR SUBSCRIPTIONS ERROR:", err);
    res.status(500).json({ message: "Failed to fetch vendor subscriptions" });
  }
};

exports.updatePlan = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, price, duration_days, features, status } = req.body;

    await SubscriptionPlan.findByIdAndUpdate(id, {
      name,
      price: Number(price),
      duration_days: Number(duration_days),
      features: features || {},
      status: status || "active"
    });

    res.json({ message: "Plan updated successfully" });
  } catch (err) {
    console.error("UPDATE PLAN ERROR:", err);
    res.status(500).json({ message: "Update failed" });
  }
};

exports.deletePlan = async (req, res) => {
  const { id } = req.params;
  
  try {
    await UserSubscription.deleteMany({ plan_id: id });
    await VendorSubscription.deleteMany({ plan_id: id });
    await SubscriptionPlan.findByIdAndDelete(id);

    res.json({ message: "Plan and all related subscriptions deleted permanently" });
  } catch (err) {
    console.error("DELETE PLAN ERROR:", err);
    res.status(500).json({ message: "Plan delete failed" });
  }
};
