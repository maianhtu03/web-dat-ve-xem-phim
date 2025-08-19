// WEB_BETA/backend/routes/movies.js
const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { isAdmin } = require("../middleware/auth");

// Lấy danh sách phim (không yêu cầu quyền admin)
router.get("/", (req, res) => {
  db.query("SELECT * FROM movies", (err, results) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    res.status(200).json(results);
  });
});

// Thêm phim mới (yêu cầu quyền admin)
router.post("/", isAdmin, (req, res) => {
  const { title, genre, duration, description, poster, releaseDate, director, actors, language } = req.body;
  const query =
    "INSERT INTO movies (title, genre, duration, description, poster, releaseDate, director, actors, language) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
  db.query(
    query,
    [title, genre, duration, description, poster, releaseDate, director, actors, language],
    (err, result) => {
      if (err) return res.status(500).json({ message: "Lỗi server", error: err });
      // Lấy io tại đây
      const io = require("../server").io;
      // Lấy danh sách phim mới và gửi qua WebSocket
      db.query("SELECT * FROM movies", (err, updatedMovies) => {
        if (!err && io) {
          io.emit("movieUpdated", updatedMovies);
        }
      });
      res.status(201).json({ message: "Thêm phim thành công" });
    }
  );
});

// Sửa phim (yêu cầu quyền admin)
router.put("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  const { title, genre, duration, description, poster, releaseDate, director, actors, language } = req.body;
  const query =
    "UPDATE movies SET title = ?, genre = ?, duration = ?, description = ?, poster = ?, releaseDate = ?, director = ?, actors = ?, language = ? WHERE id = ?";
  db.query(
    query,
    [title, genre, duration, description, poster, releaseDate, director, actors, language, id],
    (err, result) => {
      if (err) return res.status(500).json({ message: "Lỗi server", error: err });
      if (result.affectedRows === 0)
        return res.status(404).json({ message: "Phim không tồn tại" });
      // Lấy io tại đây
      const io = require("../server").io;
      // Lấy danh sách phim mới và gửi qua WebSocket
      db.query("SELECT * FROM movies", (err, updatedMovies) => {
        if (!err && io) {
          io.emit("movieUpdated", updatedMovies);
        }
      });
      res.status(200).json({ message: "Cập nhật phim thành công" });
    }
  );
});

// Xóa phim (yêu cầu quyền admin)
router.delete("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  db.query("DELETE FROM movies WHERE id = ?", [id], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Phim không tồn tại" });
    // Lấy io tại đây
    const io = require("../server").io;
    // Lấy danh sách phim mới và gửi qua WebSocket
    db.query("SELECT * FROM movies", (err, updatedMovies) => {
      if (!err && io) {
        io.emit("movieUpdated", updatedMovies);
      }
    });
    res.status(200).json({ message: "Xóa phim thành công" });
  });
});

module.exports = router;