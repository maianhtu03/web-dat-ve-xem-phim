// WEB_BETA/backend/routes/rooms.js
const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { isAdmin } = require("../middleware/auth");

// Lấy danh sách phòng chiếu
router.get("/", (req, res) => {
  const { theater_id } = req.query;
  let query = "SELECT * FROM rooms";
  const params = [];
  if (theater_id) {
    query += " WHERE theater_id = ?";
    params.push(theater_id);
  }
  db.query(query, params, (err, results) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    res.status(200).json(results);
  });
});

// Thêm phòng chiếu mới
router.post("/", isAdmin, (req, res) => {
  const { theater_id, name, seats, type } = req.body;
  const query = "INSERT INTO rooms (theater_id, name, seats, type) VALUES (?, ?, ?, ?)";
  db.query(query, [theater_id, name, seats, type], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    res.status(201).json({ message: "Thêm phòng chiếu thành công" });
  });
});

// Sửa phòng chiếu
router.put("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  const { theater_id, name, seats, type } = req.body;
  const query = "UPDATE rooms SET theater_id = ?, name = ?, seats = ?, type = ? WHERE id = ?";
  db.query(query, [theater_id, name, seats, type, id], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Phòng chiếu không tồn tại" });
    res.status(200).json({ message: "Cập nhật phòng chiếu thành công" });
  });
});

// Xóa phòng chiếu
router.delete("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  db.query("DELETE FROM rooms WHERE id = ?", [id], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Phòng chiếu không tồn tại" });
    res.status(200).json({ message: "Xóa phòng chiếu thành công" });
  });
});

module.exports = router;