import { MongoClient, ObjectId } from "mongodb";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();
console.log("DEBUG URI:", JSON.stringify(process.env.MONGODB_URI));
const app = express();
const PORT = process.env.PORT || 5000;
const uri = process.env.MONGODB_URI;

app.use(cors());
app.use(express.json());

const client = new MongoClient(uri);

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");

    const db = client.db("fashion_app_db");
    const productCollection = db.collection("products");

    // products api

    app.post("/api/products", async (req, res) => {
      const productsData = req.body;
      const result = await productCollection.insertOne(productsData);
      res.json(result);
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
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.get("/api/products/:id", async (req, res) => {
      const { id } = req.params;
      const result = await productCollection.findOne({
        _id: new ObjectId(id),
      });
      res.json(result);
    });
    return client;
  } catch (err) {
    console.dir(err);
  }
}

// Call this only when your application terminates
export async function disconnectFromMongoDB() {
  await client.close();
}

app.get("/", (req, res) => {
  res.send("Server is running successfully!");
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
