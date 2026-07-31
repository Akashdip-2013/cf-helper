import {v2 as cloudinary} from "cloudinary"
import fs from "fs"

cloudinary.config({ 
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME, 
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET 
});

const upload_on_cloudinary = async function (local_file_path){
  try {
    if(!local_file_path){
      return null;
    }
    const response = await cloudinary.uploader.upload(local_file_path, {
      resource_type: "auto"
    })
    fs.unlinkSync(local_file_path)  //  removing the temporary saved file  
    return response
  } catch (error) {
    if(fs.existsSync(local_file_path)){
      fs.unlinkSync(local_file_path)  //  removing the temporary saved file as upload is failed
    }
    console.error("Error on cloudinary upload: ", error)
    return null
  }
}

export {upload_on_cloudinary}