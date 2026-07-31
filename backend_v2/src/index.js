import dotenv from "dotenv"
import connect_db from "./db/index.js"
import app from "./app.js"

dotenv.config({
  path: "./.env"
})

connect_db()
.then( () => {
  app.on("error", (error) => {
    console.error("ERROR ON APP CONNECTION: ", error)
    throw error;
  })

  app.listen(process.env.PORT || 8000, () => {
    console.log(`Server is running at port : ${process.env.PORT || 8000}`);
  })
})
.catch((error) => {
  console.error("MongoDB connection failed !!! ", error)
})