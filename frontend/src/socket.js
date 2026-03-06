import { io } from "socket.io-client";

// Vercel serverless does not support WebSockets — use polling only.
// autoConnect:false prevents spamming errors on page load;
// call socket.connect() wherever real-time features are needed.
const socket = io(import.meta.env.VITE_API_BASE_URL || "https://messatoweb-beryl.vercel.app", {
  withCredentials: true,
  transports: ["polling"],
  autoConnect: false,
  reconnectionAttempts: 3,
});

export default socket;