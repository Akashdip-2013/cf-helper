import mongoose from "mongoose";
import {DB_NAME} from "../constants.js"

const connect_db = async function () {
  try{
    const connection_instance = await mongoose.connect(`${process.env.MONGODB_URI}/${DB_NAME}`)

    console.log(`\n MongoDB connected !! DB HOST: ${connection_instance.connection.host}`);
  }catch(error){
    console.error("ERROR IN DB/INDEX.JS: ", error)
    process.exit(1)
  }
}

export default connect_db;