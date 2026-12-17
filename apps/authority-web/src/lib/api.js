import axios from "axios";

export const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

export const api = axios.create({
  baseURL: `${API_BASE}/api/v1`,
  timeout: 8000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("authority_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
