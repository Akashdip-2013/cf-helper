function async_handler(func){
  return async function(req, res, next) {
    try{
      await func(req, res, next)
    }catch(error) {
      console.error("Error: ", error)
      next(error)
    }
  }
}

export {async_handler}