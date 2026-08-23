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

    app.delete("/api/category/delete/:id", async (req, res) => {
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
    app.post("/api/products", async (req, res) => {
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

        // Use Aggregation Pipeline to support $lookup for discounts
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
        const totalProducts =
          await ProductCollection.countDocuments(matchQuery);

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
    app.patch("/api/products/:id", async (req, res) => {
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
    app.delete("/api/product/delete/:id", async (req, res) => {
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
    app.post("/api/discounts", async (req, res) => {
      try {
        const { code, percentage, expiryDate, productId } = req.body;

        if (!code || !percentage || !expiryDate || !productId) {
          return res.status(400).json({
            success: false,
            error:
              "Please provide code, percentage, expiryDate, and productId.",
          });
        }

        if (!ObjectId.isValid(productId)) {
          return res
            .status(400)
            .json({ success: false, error: "Invalid product ID format" });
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
        res
          .status(500)
          .json({ success: false, error: "Internal Server Error" });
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
        res
          .status(500)
          .json({ success: false, error: "Internal Server Error" });
      }
    });
    // --- Update Discount API ---
    app.patch("/api/discounts/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const updateData = req.body;

        if (!ObjectId.isValid(id)) {
          return res
            .status(400)
            .json({ success: false, error: "Invalid discount ID format" });
        }

        // If code is being updated, convert it to uppercase
        if (updateData.code) {
          updateData.code = updateData.code.toUpperCase();
        }

        // If expiryDate is provided, convert it to a Date object
        if (updateData.expiryDate) {
          updateData.expiryDate = new Date(updateData.expiryDate);
        }

        const result = await DiscountCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateData },
        );

        if (result.matchedCount === 0) {
          return res
            .status(404)
            .json({ success: false, error: "Discount not found" });
        }

        res.json({
          success: true,
          message: "Discount updated successfully",
          data: result,
        });
      } catch (error) {
        console.error("Error updating discount:", error);
        res
          .status(500)
          .json({ success: false, error: "Internal Server Error" });
      }
    });

    // --- Delete Discount API ---
    app.delete("/api/discounts/:id", async (req, res) => {
      try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res
            .status(400)
            .json({ success: false, error: "Invalid discount ID format" });
        }

        // Find the discount first to check if it's linked to a product
        const discount = await DiscountCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!discount) {
          return res
            .status(404)
            .json({ success: false, error: "Discount not found" });
        }

        // Delete the discount
        const result = await DiscountCollection.deleteOne({
          _id: new ObjectId(id),
        });

        // Optionally, remove the discount reference from the associated product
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
        res
          .status(500)
          .json({ success: false, error: "Internal Server Error" });
      }
    });
    // Create a new order
    app.post("/api/orders", async (req, res) => {
      try {
        const orderData = req.body;

        // Add a timestamp or initial status if needed
        const newOrder = {
          ...orderData,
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
        res
          .status(500)
          .json({ success: false, error: "Internal Server Error" });
      }
    });
    // Get all orders (Admin)
    app.get("/api/orders", async (req, res) => {
      try {
        const orders = await OrderCollection.find()
          .sort({ createdAt: -1 })
          .toArray();
        res.status(200).json({ success: true, orders });
      } catch (error) {
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    // Get orders by user email (Customer Tracking)
    app.get("/api/orders/user", async (req, res) => {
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

app.patch("/api/orders/:id/status", async (req, res) => {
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
