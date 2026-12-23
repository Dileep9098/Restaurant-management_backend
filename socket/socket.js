import { Server } from "socket.io";
import crypto from "crypto";
import Order from "../models/orderModel.js";

let io;

const secureStringEquals = (first, second) => {
  const firstBuffer = Buffer.from(String(first || ""));
  const secondBuffer = Buffer.from(String(second || ""));
  return (
    firstBuffer.length === secondBuffer.length &&
    crypto.timingSafeEqual(firstBuffer, secondBuffer)
  );
};

export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST", "PUT", "DELETE"]
    }
  });

  io.on("connection", (socket) => {
    console.log("User Connected:", socket.id);

    // Join Restaurant Room
    socket.on("joinRestaurant", (restaurantId) => {
      const roomName = `restaurant_${restaurantId}`;
      socket.join(roomName);
      console.log("🔥 Joined restaurant room:", roomName, "by socket:", socket.id);
    });

    // 🔥 Join Order Room (for customer-specific updates)
    socket.on("joinOrderRoom", (orderToken) => {
      const roomName = `order_${orderToken}`;
      socket.join(roomName);
      console.log("Joined customer order room by socket:", socket.id);
    });

    socket.on("leaveOrderRoom", (orderToken) => {
      if (orderToken) socket.leave(`order_${orderToken}`);
    });

    socket.on("joinCustomerOrderRoom", async (orderId, accessToken) => {
      if (!orderId || !accessToken) return;
      try {
        const order = await Order.findById(orderId)
          .select("orderAccessToken")
          .lean();
        if (
          !order?.orderAccessToken ||
          !secureStringEquals(accessToken, order.orderAccessToken)
        ) {
          return;
        }
        socket.join(`customerOrder_${orderId}`);
      } catch (error) {
        console.error("Unable to join customer order room:", error.message);
      }
    });

    socket.on("leaveCustomerOrderRoom", (orderId) => {
      if (orderId) socket.leave(`customerOrder_${orderId}`);
    });

    // Join User Room
    socket.on("joinUserRoom", (userId) => {
      socket.join(userId);
      console.log("Joined user room:", userId);
    });

    socket.on("disconnect", () => {
      console.log("User Disconnected:", socket.id);
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error("Socket.io not initialized!");
  }
  return io;
};