import { Pool } from "pg";

export const pool = new Pool({
    user:"postgres",
    password:"admin12345",
    host:"localhost",
    port:5432,
    database:"todo_db"
})