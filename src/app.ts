import cors from "cors";
import express, { Request, Response } from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";

import authRoutes from "./routes/authRoutes";
import todoRoutes from "./routes/todoRoutes";
import adminRoutes from "./routes/adminRoutes"

const app = express();
 dotenv.config();

const CLIENT_URL = process.env.CLIENT_URL ?? "http://localhost:8333";
const PORT = Number(process.env.PORT) || 5000;

app.use(express.json());
app.use(cors({
  origin: CLIENT_URL,
  credentials:true,
}));
app.use(cookieParser())



app.get("/", (req: Request, res: Response) => {
  res.send("Todo Backend Running....");
});
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});
app.use("/api/auth", authRoutes);
app.use("/api/todos", todoRoutes);
app.use("/api/admin",adminRoutes)

app.listen(PORT, () => {
  console.log(`Server is running on ${PORT}`);
});
