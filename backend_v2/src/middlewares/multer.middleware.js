import multer from "multer" // Importing the multer library to parse incoming files

// Creating a disk storage configuration blueprint
const storage = multer.diskStorage({
  // 1. This function sets WHERE the file will be saved locally
  // req  -> Look at the incoming form data/user info
  // file -> Look at the image details (name, type, size)
  // cb   -> "Hey Multer, I'm done! Put the file here: ./public/temp"
  destination: function(req, file, cb){
    // cb is a callback function. 
    // First argument is error (null means no error). 
    // Second argument is the folder path where the file lands.
    cb(null, "./public/temp")
  },
  
  // 2. This function sets WHAT the file will be named on our server disk
  filename: function(req, file, cb){
    // file.originalname ensures the file keeps its exact original name 
    // (e.g., if you upload 'profile.png', it stays 'profile.png')
    const unique_suffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, `${unique_suffix}-${file.originalname}`);
  }
})

// Activating the multer middleware instance using our storage configuration blueprint
export const upload = multer({
  storage // Passing the configuration we created above
})