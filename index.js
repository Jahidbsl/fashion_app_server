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
    const productCollection = db.collection("products");

    // --- Category APIs ---
    app.post("/api/categories", async (req, res) => {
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
app.patch("/api/categories/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid category ID format" });
    }

    const result = await CategoryCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: "Category not found" });
    }

    res.json({ success: true, message: "Category updated successfully", data: result });
  } catch (error) {
    console.error("Error updating category:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

    // --- Product APIs ---
    app.post("/api/products", async (req, res) => {
      try {
        const productsData = req.body;
        const result = await productCollection.insertOne(productsData);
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

        const products = await productCollection
          .find()
          .skip(skip)
          .limit(limit)
          .toArray();

        const totalProducts = await productCollection.countDocuments();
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

        const result = await productCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!result) {
          return res.status(404).json({ error: "Product not found" });
        }

        res.json(result);
      } catch (error) {
        console.error("Error fetching product by ID:", error);
        res.status(500).json({ error: "Internal Server Error" });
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
