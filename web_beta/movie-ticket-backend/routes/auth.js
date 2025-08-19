const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

// Đăng ký
router.post('/register', async (req, res) => {
  const { username, email, password } = req.body;

  console.log('Received register request:', { username, email, password });

  if (!username || !email || !password) {
    console.log('Validation failed: Missing fields');
    return res.status(400).json({ message: 'Vui lòng điền đầy đủ thông tin' });
  }

  try {
    // Kiểm tra email
    const checkEmailQuery = 'SELECT * FROM users WHERE email = ?';
    db.query(checkEmailQuery, [email], async (err, emailResults) => {
      if (err) {
        console.error('Error checking email:', err);
        return res.status(500).json({ message: 'Lỗi server' });
      }
      if (emailResults.length > 0) {
        console.log('Email already exists:', email);
        return res.status(400).json({ message: 'Email đã tồn tại' });
      }

      // Kiểm tra username
      const checkUsernameQuery = 'SELECT * FROM users WHERE username = ?';
      db.query(checkUsernameQuery, [username], async (err, usernameResults) => {
        if (err) {
          console.error('Error checking username:', err);
          return res.status(500).json({ message: 'Lỗi server' });
        }
        if (usernameResults.length > 0) {
          console.log('Username already exists:', username);
          return res.status(400).json({ message: 'Username đã tồn tại' });
        }

        // Mã hóa mật khẩu
        const hashedPassword = await bcrypt.hash(password, 10);
        console.log('Hashed password:', hashedPassword);

        // Lưu người dùng vào database
        const insertUserQuery = 'INSERT INTO users (username, email, password) VALUES (?, ?, ?)';
        db.query(insertUserQuery, [username, email, hashedPassword], (err, result) => {
          if (err) {
            console.error('Error inserting user:', err);
            return res.status(500).json({ message: 'Lỗi khi tạo người dùng' });
          }

          console.log('User inserted successfully:', result); // Log kết quả insert

          // Tạo JWT token
          const token = jwt.sign({ id: result.insertId, email }, process.env.JWT_SECRET, {
            expiresIn: '1h',
          });

          console.log('Token generated:', token);
          res.status(201).json({ message: 'Đăng ký thành công', token });
        });
      });
    });
  } catch (error) {
    console.error('Error in register:', error);
    res.status(500).json({ message: 'Lỗi server' });
  }
});

module.exports = router;