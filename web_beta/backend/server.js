const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const authRoutes = require("./routes/auth");

const movieRoutes = require("./routes/movies"); // Thêm route cho movies

const theaterRoutes = require("./routes/theaters"); // Thêm route cho theaters
const roomRoutes = require("./routes/rooms"); // Thêm route cho rooms
const showtimeRoutes = require("./routes/showtimes"); // Thêm route cho showtimes
const paymentRoutes = require("./routes/paymentRoutes");
const bookingRoutes = require("./routes/bookings");

const userRoutes = require("./routes/users");
const { Server } = require("socket.io"); // Thêm socket.io
const http = require("http"); // Thêm http


dotenv.config();

const app = express();
const server = http.createServer(app); // Tạo server HTTP
const io = new Server(server, {
  cors: {
    origin: "http://localhost:3000", // Cho phép frontend kết nối
    methods: ["GET", "POST"],
  },
}); // Tạo WebSocket server

app.use(cors());
app.use(express.json());


// Gắn io vào req để sử dụng trong các route (chỉ cần cho bookings)
app.use((req, res, next) => {
  req.io = io;
  next();
});
app.use("/api/bookings", bookingRoutes); 
app.use("/api/auth", authRoutes);

app.use("/api/movies", movieRoutes);

app.use("/api/theaters", theaterRoutes); // Thêm route
app.use("/api/rooms", roomRoutes); // Thêm route
app.use("/api/showtimes", showtimeRoutes);

app.use("/api/users", userRoutes);
// Gắn paymentRoutes vào ứng dụng
app.use("/api", paymentRoutes(io)); // Thêm route



// Xử lý kết nối WebSocket
io.on("connection", (socket) => {
  console.log("A user connected:", socket.id);

  socket.on("movieUpdated", (updatedMovies) => {
    io.emit("movieUpdated", updatedMovies);
  });

 

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

// Middleware xử lý lỗi
app.use((err, req, res, next) => {
  console.error("Lỗi server:", err.stack);
  res.status(500).json({ error: "Lỗi server" });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server chạy trên cổng ${PORT}`);
});
module.exports = { io };