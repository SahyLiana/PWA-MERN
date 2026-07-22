const mongoose = require("mongoose");

const DashboardSchema = new mongoose.Schema({
  balance: Number,
  savings: Number,
  marketTrend: String,
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Dashboard", DashboardSchema);
