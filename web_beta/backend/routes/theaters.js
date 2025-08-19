// WEB_BETA/backend/routes/theaters.js
const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { isAdmin } = require("../middleware/auth");

// Lấy danh sách rạp
router.get("/", (req, res) => {
  db.query("SELECT * FROM theaters", (err, results) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    res.status(200).json(results);
  });
});

// Thêm rạp mới
router.post("/", isAdmin, (req, res) => {
  const { name, address, phone } = req.body;
  const query = "INSERT INTO theaters (name, address, phone) VALUES (?, ?, ?)";
  db.query(query, [name, address, phone], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    res.status(201).json({ message: "Thêm rạp thành công" });
  });
});

// Sửa rạp
router.put("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  const { name, address, phone } = req.body;
  const query = "UPDATE theaters SET name = ?, address = ?, phone = ? WHERE id = ?";
  db.query(query, [name, address, phone, id], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Rạp không tồn tại" });
    res.status(200).json({ message: "Cập nhật rạp thành công" });
  });
});

// Xóa rạp
router.delete("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  db.query("DELETE FROM theaters WHERE id = ?", [id], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Rạp không tồn tại" });
    res.status(200).json({ message: "Xóa rạp thành công" });
  });
});

module.exports = router;