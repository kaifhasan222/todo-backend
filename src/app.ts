import cors from "cors";
import express, { Request, Response } from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";

import authRoutes from "./routes/authRoutes";
import todoRoutes from "./routes/todoRoutes";

const app = express();
 dotenv.config();

app.use(express.json());
app.use(cors({
  origin:"http://localhost:8333",
  credentials:true,
}));
app.use(cookieParser())



app.get("/", (req: Request, res: Response) => {
  res.send("Todo Backend Running....");
});
app.use("/api/auth", authRoutes);
app.use("/api/todos", todoRoutes);

const PORT = 5000;
app.listen(PORT, () => {
  console.log(`Server is running on ${PORT}`);
});
