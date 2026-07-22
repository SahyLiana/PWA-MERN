const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
require("dotenv").config();

const Dashboard = require("./models/Dashboard");
const Transaction = require("./models/Transaction");

const app = express();
app.use(cors());
app.use(express.json());

//MongoDB Atlas Connection
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("Connected to MongoDB Atlas"))
  .catch((err) => console.log(err));

//Seed data route (run once to put dummy data in Atlas)
app.post("/api/seed", async (req, res) => {
  await Dashboard.deleteMany({});
  const initialData = await Dashboard.create({
    balance: 12340.8,
    savings: 4300.5,
    marketTrend: "Bullish",
  });
  return res.json(initialData);
});

//GET Dashboard Data(Our PWA will fetch this)
app.get("/api/dashboard", async (req, res) => {
  try {
    const data = (await Dashboard.findOne()) || {
      balance: 0,
      savings: 0,
      marketTrend: "Bullish",
    };
    return res.json(data);
  } catch (error) {
    return res.status(500).json(error);
  }
});

//Create a transaction and apply its delta to the dashboard balance
app.post("/api/transactions", async (req, res) => {
  try {
    const { amount, category, date, type } = req.body;
    if (
      typeof amount !== "number" ||
      amount <= 0 ||
      !category ||
      !["income", "expense"].includes(type)
    ) {
      return res.status(400).json({
        error: "amount (>0), category and type (income|expense) are required",
      });
    }

    const delta = type === "expense" ? -Math.abs(amount) : Math.abs(amount);

    const transaction = await Transaction.create({
      amount: delta,
      category,
      type,
      date: date ? new Date(date) : new Date(),
    });

    const dashboard = await Dashboard.findOneAndUpdate(
      {},
      { $inc: { balance: delta }, $set: { updatedAt: new Date() } },
      { new: true, upsert: true },
    );

    return res.status(201).json({ transaction, dashboard });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
