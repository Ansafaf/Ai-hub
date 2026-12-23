import axios from "axios";
export const apiBase = (import.meta.env.DEV ? "/api" : import.meta.env.VITE_API_URL || "/api")
  .replace(/\/+$/, "");

export default axios.create({
  baseURL: apiBase,
  timeout: 90000,
});
