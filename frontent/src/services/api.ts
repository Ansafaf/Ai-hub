import axios from "axios";
export default axios.create({
  baseURL: import.meta.env.DEV ? "/api" : import.meta.env.VITE_API_URL || "/api",
  timeout: 90000,
});
