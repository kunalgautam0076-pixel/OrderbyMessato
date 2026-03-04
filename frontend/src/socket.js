import { io } from "socket.io-client";

const socket = io("https://localhost:5000", {
  withCredentials: true,
  transports: ["websocket", "polling"],
});

export default socket;