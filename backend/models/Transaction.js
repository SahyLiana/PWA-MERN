const mongoose = require("mongoose");

const TransactionSchema = new mongoose.Schema({
  amount: Number, // signed delta: positive = income, negative = expense
  category: String,
  type: { type: String, enum: ["income", "expense"] },
  date: Date,
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Transaction", TransactionSchema);
