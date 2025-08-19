const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");
const db = require("../config/db");

// Đăng ký
router.post("/register", async (req, res) => {
  const { fullName, email, password, dateOfBirth, gender, phoneNumber } = req.body;

  try {
    // Kiểm tra email đã tồn tại chưa
    const checkEmailQuery = "SELECT * FROM users WHERE email = ?";
    db.query(checkEmailQuery, [email], (err, results) => {
      if (err) {
        return res.status(500).json({ message: "Lỗi server", error: err });
      }
      if (results.length > 0) {
        return res.status(400).json({ message: "Email đã tồn tại" });
      }

      // Lưu mật khẩu dưới dạng plain text (không mã hóa)
      const plainPassword = password;

      // Thêm user mới vào database với role mặc định là "user"
      const insertUserQuery =
        "INSERT INTO users (fullName, email, password, dateOfBirth, gender, phoneNumber, role) VALUES (?, ?, ?, ?, ?, ?, ?)";
      db.query(
        insertUserQuery,
        [fullName, email, plainPassword, dateOfBirth, gender, phoneNumber, "user"],
        (err, result) => {
          if (err) {
            return res.status(500).json({ message: "Lỗi server", error: err });
          }
          res.status(201).json({ message: "Đăng ký thành công" });
        }
      );
    });
  } catch (error) {
    res.status(500).json({ message: "Lỗi server", error });
  }
});

// Đăng nhập
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    const findUserQuery = "SELECT * FROM users WHERE email = ?";
    db.query(findUserQuery, [email], (err, results) => {
      if (err) {
        console.error("Lỗi truy vấn SQL:", err);
        return res.status(500).json({ message: "Lỗi server", error: err.message });
      }
      if (results.length === 0) {
        return res.status(400).json({ message: "Email không tồn tại" });
      }

      const user = results[0];
      // So sánh mật khẩu trực tiếp (plain text)
      if (password !== user.password) {
        return res.status(400).json({ message: "Mật khẩu không đúng" });
      }

     // Thêm role vào token
     const token = jwt.sign(
      { userId: user.id, role: user.role }, // Thêm role vào payload của token
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

      res.status(200).json({
        token,
        user: { fullName: user.fullName, email: user.email, role: user.role }, // Thêm trường role
      });
    });
  } catch (error) {
    console.error("Lỗi trong API login:", error);
    res.status(500).json({ message: "Lỗi server", error: error.message });
  }
});

module.exports = router;