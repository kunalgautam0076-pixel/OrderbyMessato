import { io } from "socket.io-client";

const socket = io(import.meta.env.VITE_API_BASE_URL || "https://messatoweb-beryl.vercel.app", {
  withCredentials: true,
  transports: ["websocket", "polling"],
});

export default socket;