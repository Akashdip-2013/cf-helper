class api_error extends Error {
  constructor(
    status_code,
    message = "Something went wrong",
    errors = [],
    stack = ""
  ){
    super(message)
    this.status_code = status_code
    this.statusCode = status_code // Express middleware compatibility
    this.message = message
    this.data = null
    this.success = false
    this.errors = errors

    if(stack){
      this.stack = stack
    } else {
      Error.captureStackTrace(this, this.constructor)
    }
  }
}

export { api_error }