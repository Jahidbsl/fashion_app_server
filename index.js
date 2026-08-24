import { MongoClient, ObjectId } from "mongodb";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const uri = process.env.MONGODB_URI;

app.use(cors());
app.use(express.json());

const client = new MongoClient(uri);

async function startServer() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");

    const db = client.db("fashion_app_db");
    const CategoryCollection = db.collection("categories");
    const ProductCollection = db.collection("products");
    const DiscountCollection = db.collection("discounts");
    const OrderCollection = db.collection("orders");
    const SessionCollection = db.collection("session"); // Better Auth সাধারণত session কালেকশন ব্যবহার করে

    // --- Verify Token Middleware ---
    const verifyToken = async (req, res, next) => {
      try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
          return res.status(401).json({ success: false, error: "Unauthorized: No token provided" });
        }

        const token = authHeader.split(" ")[1];

        // ডেটাবেস থেকে টোকেনটি ভেরিফাই করা (Better Auth টোকেন সেভ করে)
        const session = await SessionCollection.findOne({ token: token });
        
        if (!session) {
          return res.status(401).json({ success: false, error: "Unauthorized: Invalid token" });
        }

        // টোকেনের মেয়াদ শেষ হয়ে গেছে কি না চেক করা
        if (session.expiresAt && new Date(session.expiresAt) < new Date()) {
          return res.status(401).json({ success: false, error: "Unauthorized: Token expired" });
        }

        // ইউজার তথ্য রিকোয়েস্ট অবজেক্টে যুক্ত করে দেওয়া
        req.user = session;
        next();
      } catch (error) {
        console.error("Token verification error:", error);
        return res.status(500).json({ success: false, error: "Internal Server Error during authentication" });
      }
    };

    // --- Category APIs (Protected POST/PATCH/DELETE) ---
    app.post("/api/categories", verifyToken, async (req, res) => {
      try {
        const categoryData = req.body;

        if (!categoryData || !categoryData.name) {
          return res.status(400).json({ error: "Category name is required" });
        }

        const result = await CategoryCollection.insertOne(categoryData);
        res.status(201).json({ success: true, data: result });
      } catch (error) {
        console.error("Error creating category:", error);
        res.status(500).json({ error: "Failed to create category" });
      }
    });

    app.get("/api/categories", async (req, res) => {
      try {
        const categories = await CategoryCollection.find().toArray();
        res.json({
          success: true,
          categories,
        });
      } catch (error) {
        console.error("Error fetching categories:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.get("/api/categories/:id", async (req, res) => {
      try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ error: "Invalid category ID format" });
        }

        const category = await CategoryCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!category) {
          return res.status(404).json({ error: "Category not found" });
        }

        res.json({
          success: true,
          category,
        });
      } catch (error) {
        console.error("Error fetching single category:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.patch("/api/categories/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const updateData = req.body;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ error: "Invalid category ID format" });
        }

        const result = await CategoryCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateData },
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ error: "Category not found" });
        }

        res.json({
          success: true,
          message: "Category updated successfully",
          data: result,
        });
      } catch (error) {
        console.error("Error updating category:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.delete("/api/category/delete/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const result = await CategoryCollection.deleteOne({
          _id: new ObjectId(id),
        });

        res.json({
          success: true,
          message: "Category deleted successfully",
          data: result,
        });
      } catch (error) {
        res.status(500).json({ success: false, message: error.message });
      }
    });

    // --- Product APIs ---
    app.post("/api/products", verifyToken, async (req, res) => {
      try {
        const productsData = req.body;
        const result = await ProductCollection.insertOne(productsData);
        res.status(201).json({ success: true, data: result });
      } catch (error) {
        console.error("Error creating product:", error);
        res.status(500).json({ error: "Failed to create product" });
      }
    });

    app.get("/api/products", async (req, res) => {
      try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;
        const { search, category, minPrice, maxPrice, sort } = req.query;

        let matchQuery = {};
        if (search) {
          matchQuery.name = { $regex: search, $options: "i" };
        }
        if (category) {
          matchQuery.category = { $regex: `^${category}$`, $options: "i" };
        }
        if (minPrice || maxPrice) {
          matchQuery.price = {};
          if (minPrice) matchQuery.price.$gte = parseFloat(minPrice);
          if (maxPrice) matchQuery.price.$lte = parseFloat(maxPrice);
        }

        let sortQuery = {};
        if (sort === "asc") {
          sortQuery.price = 1;
        } else if (sort === "desc") {
          sortQuery.price = -1;
        } else {
          sortQuery.createdAt = -1;
        }

        const pipeline = [
          { $match: matchQuery },
          {
            $lookup: {
              from: "discounts",
              localField: "discountId",
              foreignField: "_id",
              as: "discountInfo",
            },
          },
          {
            $unwind: {
              path: "$discountInfo",
              preserveNullAndEmptyArrays: true,
            },
          },
          { $sort: sortQuery },
          { $skip: skip },
          { $limit: limit },
        ];

        const products = await ProductCollection.aggregate(pipeline).toArray();
        const totalProducts = await ProductCollection.countDocuments(matchQuery);

        res.json({
          success: true,
          currentPage: page,
          totalPages: Math.ceil(totalProducts / limit),
          totalProducts,
          products,
        });
      } catch (error) {
        console.error("Error fetching products:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.get("/api/products/:id", async (req, res) => {
      try {
        const { id } = req.params;
        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ error: "Invalid product ID format" });
        }

        const pipeline = [
          { $match: { _id: new ObjectId(id) } },
          {
            $lookup: {
              from: "discounts",
              localField: "discountId",
              foreignField: "_id",
              as: "discountInfo",
            },
          },
          {
            $unwind: {
              path: "$discountInfo",
              preserveNullAndEmptyArrays: true,
            },
          },
        ];

        const result = await ProductCollection.aggregate(pipeline).toArray();
        const product = result[0];

        if (!product) {
          return res.status(404).json({ error: "Product not found" });
        }

        res.json(product);
      } catch (error) {
        console.error("Error fetching product by ID:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.patch("/api/products/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const updateData = req.body;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ error: "Invalid product ID format" });
        }

        const result = await ProductCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateData },
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ error: "Product not found" });
        }

        res.json({
          success: true,
          message: "product updated successfully",
          data: result,
        });
      } catch (error) {
        console.error("Error updating product:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.delete("/api/product/delete/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const result = await ProductCollection.deleteOne({
          _id: new ObjectId(id),
        });

        res.json({
          success: true,
          message: "Product deleted successfully",
          data: result,
        });
      } catch (error) {
        res.status(500).json({ success: false, message: error.message });
      }
    });

    // ----discount-----
    app.post("/api/discounts", verifyToken, async (req, res) => {
      try {
        const { code, percentage, expiryDate, productId } = req.body;

        if (!code || !percentage || !expiryDate || !productId) {
          return res.status(400).json({
            success: false,
            error: "Please provide code, percentage, expiryDate, and productId.",
          });
        }

        if (!ObjectId.isValid(productId)) {
          return res.status(400).json({ success: false, error: "Invalid product ID format" });
        }

        const discountData = {
          code: code.toUpperCase(),
          percentage: parseFloat(percentage),
          expiryDate: new Date(expiryDate),
          productId: new ObjectId(productId),
          createdAt: new Date(),
        };

        const discountResult = await DiscountCollection.insertOne(discountData);
        const discountId = discountResult.insertedId;

        const updatedProduct = await ProductCollection.updateOne(
          { _id: new ObjectId(productId) },
          { $set: { discountId: discountId } },
        );

        if (updatedProduct.matchedCount === 0) {
          return res.status(404).json({
            success: false,
            error: "Product not found to update discount",
          });
        }

        res.status(201).json({
          success: true,
          message: "Discount created and product updated successfully!",
          data: {
            discountId: discountId,
            ...discountData,
          },
        });
      } catch (error) {
        console.error("Error creating discount:", error);
        res.status(500).json({ success: false, error: "Internal Server Error" });
      }
    });

    app.get("/api/discounts", async (req, res) => {
      try {
        const discounts = await DiscountCollection.find().toArray();
        res.json({
          success: true,
          discounts,
        });
      } catch (error) {
        console.error("Error fetching discounts:", error);
        res.status(500).json({ success: false, error: "Internal Server Error" });
      }
    });

    app.patch("/api/discounts/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const updateData = req.body;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ success: false, error: "Invalid discount ID format" });
        }

        if (updateData.code) {
          updateData.code = updateData.code.toUpperCase();
        }

        if (updateData.expiryDate) {
          updateData.expiryDate = new Date(updateData.expiryDate);
        }

        const result = await DiscountCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateData },
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ success: false, error: "Discount not found" });
        }

        res.json({
          success: true,
          message: "Discount updated successfully",
          data: result,
        });
      } catch (error) {
        console.error("Error updating discount:", error);
        res.status(500).json({ success: false, error: "Internal Server Error" });
      }
    });

    app.delete("/api/discounts/:id", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ success: false, error: "Invalid discount ID format" });
        }

        const discount = await DiscountCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!discount) {
          return res.status(404).json({ success: false, error: "Discount not found" });
        }

        const result = await DiscountCollection.deleteOne({
          _id: new ObjectId(id),
        });

        if (discount.productId) {
          await ProductCollection.updateOne(
            { _id: new ObjectId(discount.productId) },
            { $unset: { discountId: "" } },
          );
        }

        res.json({
          success: true,
          message: "Discount deleted successfully",
          data: result,
        });
      } catch (error) {
        console.error("Error deleting discount:", error);
        res.status(500).json({ success: false, error: "Internal Server Error" });
      }
    });

    // --- Orders APIs ---
    app.post("/api/orders", verifyToken, async (req, res) => {
      try {
        const orderData = req.body;

        const newOrder = {
          ...orderData,
          userId: req.user.userId, // সেশন থেকে প্রাপ্ত ইউজারের আইডি যুক্ত করা যেতে পারে
          status: "Pending",
          createdAt: new Date(),
        };

        const result = await OrderCollection.insertOne(newOrder);

        res.status(201).json({
          success: true,
          message: "Order placed successfully",
          insertedId: result.insertedId,
        });
      } catch (error) {
        console.error("Failed to create order:", error);
        res.status(500).json({ success: false, error: "Internal Server Error" });
      }
    });

    app.get("/api/orders", verifyToken, async (req, res) => {
      try {
        const orders = await OrderCollection.find()
          .sort({ createdAt: -1 })
          .toArray();
        res.status(200).json({ success: true, orders });
      } catch (error) {
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.get("/api/orders/user", verifyToken, async (req, res) => {
      try {
        const { email } = req.query;
        const orders = await OrderCollection.find({ "customer.email": email })
          .sort({ createdAt: -1 })
          .toArray();
        res.status(200).json({ success: true, orders });
      } catch (error) {
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.patch("/api/orders/:id/status", verifyToken, async (req, res) => {
      try {
        const { id } = req.params;
        const { status } = req.body;

        if (!ObjectId.isValid(id)) {
          return res.status(400).json({ success: false, error: "Invalid ID format" });
        }

        const result = await db.collection("orders").updateOne(
          { _id: new ObjectId(id) },
          { $set: { status } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ success: false, error: "Order not found" });
        }

        return res.status(200).json({ success: true, message: "Status updated successfully" });
      } catch (err) {
        console.error("Backend PATCH Error:", err);
        return res.status(500).json({ success: false, error: err.message });
      }
    });

    // --- Root Route ---
    app.get("/", (req, res) => {
      res.send("Server is running successfully!");
    });

    // --- Start Listening ---
    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to connect to MongoDB:", err);
    process.exit(1);
  }
}

startServer();