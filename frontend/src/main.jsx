import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import axios from "axios";
import { BrowserRouter } from "react-router-dom";
import CartProvider from "./components/cartProviser";
// import { Routes, Route } from "react-router-dom";
axios.defaults.withCredentials = true;
axios.defaults.baseURL = "http://localhost:5000/";
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
  <BrowserRouter>
  <CartProvider>
    <App />
    </CartProvider>
  </BrowserRouter>
  </React.StrictMode>
);
