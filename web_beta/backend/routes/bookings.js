const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { isAdmin, isUser } = require("../middleware/auth");

// API: Lấy danh sách vé của user hiện tại (dành cho user)
router.get("/user", isUser, (req, res) => {
  const userId = req.user.userId;
  console.log("User ID from token:", userId);

  let query = `
    SELECT 
      b.id, 
      b.seats, 
      b.total_price, 
      b.status, 
      m.title AS movie_title, 
      u.fullName AS user_name, 
      t.name AS theater_name, 
      r.name AS room_name, 
      s.showtime,
      p.used_beta_points,
      vh.code AS voucher_code,
      v.description AS voucher_description
    FROM book b
    JOIN showtimes s ON b.showtime_id = s.id
    JOIN movies m ON b.movie_id = m.id
    JOIN theaters t ON b.theater_id = t.id
    JOIN rooms r ON b.room_id = r.id
    JOIN users u ON b.user_id = u.id
    LEFT JOIN payments p ON b.id = p.booking_id
    LEFT JOIN voucher_history vh ON b.id = vh.booking_id
    LEFT JOIN vouchers v ON vh.voucher_id = v.id
    WHERE b.user_id = ?
  `;
  const params = [userId];

  db.query(query, params, (err, results) => {
    if (err) {
      console.error("Lỗi khi lấy danh sách vé của user:", err);
      return res.status(500).json({ error: "Lỗi khi lấy danh sách vé của user" });
    }
    const bookings = results.map((row) => ({
      id: row.id,
      seats: row.seats,
      total_price: row.total_price,
      status: row.status,
      movie_title: row.movie_title,
      user_name: row.user_name,
      theater_name: row.theater_name,
      room_name: row.room_name,
      showtime: row.showtime,
      used_beta_points: row.used_beta_points || 0,
      voucher: row.voucher_code ? { code: row.voucher_code, description: row.voucher_description } : null,
    }));
    console.log("Kết quả truy vấn:", bookings);
    res.json(bookings);
  });
});

router.get("/search", isAdmin, (req, res) => {
  const { movieTitle, showtimeId, username, status } = req.query;

  let query = `
    SELECT 
      b.id, 
      b.seats, 
      b.total_price, 
      b.status, 
      b.created_at,
      m.title AS movie_title, 
      u.fullName AS user_name, 
      u.email AS user_email,
      u.phoneNumber AS user_phone,
      t.name AS theater_name, 
      r.name AS room_name, 
      s.showtime,
  
      bc.booking_id,
      bc.combo_id,
      bc.quantity,
      c.name AS combo_name,
      p.used_beta_points,
      (SELECT SUM(ph.points) 
       FROM point_history ph 
       WHERE ph.booking_id = b.id AND ph.action = 'Tích điểm') AS earned_points,
      vh.code AS voucher_code,
      v.description AS voucher_description
    FROM book b
    JOIN showtimes s ON b.showtime_id = s.id
    JOIN movies m ON b.movie_id = m.id
    JOIN theaters t ON b.theater_id = t.id
    JOIN rooms r ON b.room_id = r.id
    JOIN users u ON b.user_id = u.id
    
    LEFT JOIN booking_combos bc ON b.id = bc.booking_id
    LEFT JOIN combos c ON bc.combo_id = c.id
    LEFT JOIN payments p ON b.id = p.booking_id
    LEFT JOIN voucher_history vh ON b.id = vh.booking_id
    LEFT JOIN vouchers v ON vh.voucher_id = v.id
    WHERE 1=1
  `;
  const params = [];

  if (movieTitle) {
    query += " AND m.title LIKE ?";
    params.push(`%${movieTitle}%`);
  }
  if (showtimeId) {
    query += " AND s.id = ?";
    params.push(showtimeId);
  }
  if (username) {
    query += " AND u.fullName LIKE ?";
    params.push(`%${username}%`);
  }
  if (status) {
    query += " AND b.status = ?";
    params.push(status);
  }

  db.query(query, params, (err, results) => {
    if (err) {
      console.error("Lỗi khi lấy danh sách vé:", err);
      return res.status(500).json({ error: "Lỗi khi lấy danh sách vé" });
    }

    const bookings = [];
    const bookingMap = new Map();

    results.forEach((row) => {
      const bookingId = row.id;

      if (!bookingMap.has(bookingId)) {
        bookingMap.set(bookingId, {
          id: row.id,
          seats: row.seats,
          total_price: row.total_price,
          status: row.status,
          created_at: row.created_at,
          movie_title: row.movie_title,
          user_name: row.user_name,
          user_email: row.user_email,
          user_phone: row.user_phone,
          theater_name: row.theater_name,
          room_name: row.room_name,
          showtime: row.showtime,
          cancelRequest: row.cancel_status
            ? { status: row.cancel_status, reason: row.cancel_reason }
            : null,
          used_beta_points: row.used_beta_points || 0,
          earned_points: row.earned_points || 0,
          voucher: row.voucher_code ? { code: row.voucher_code, description: row.voucher_description } : null,
          combos: [],
        });
      }

      // Thêm combo vào mảng combos nếu có
      if (row.combo_id && row.combo_name) {
        bookingMap.get(bookingId).combos.push({
          id: row.combo_id,
          name: row.combo_name,
          quantity: row.quantity,
        });
      }
    });

    bookingMap.forEach((value) => bookings.push(value));
    res.json(bookings);
  });
});

// API: Hủy vé trực tiếp (dành cho admin)
router.post("/:id/cancel", isAdmin, (req, res) => {
  const bookingId = req.params.id;

  db.query(
    "SELECT b.showtime_id, b.seats, s.showtime, b.status, b.user_id FROM book b JOIN showtimes s ON b.showtime_id = s.id WHERE b.id = ? AND b.status != 'cancelled'",
    [bookingId],
    (err, results) => {
      if (err) {
        console.error("Lỗi khi kiểm tra vé:", err);
        return res.status(500).json({ error: "Lỗi khi kiểm tra vé" });
      }

      if (results.length === 0) {
        return res.status(404).json({ error: "Vé không tồn tại hoặc đã bị hủy" });
      }

      const { showtime_id, seats, showtime, status, user_id } = results[0];

      if (status !== "completed") {
        return res.status(400).json({ error: "Chỉ có thể hủy vé đã thanh toán thành công" });
      }

      // Lấy thông tin điểm Beta đã sử dụng
      db.query(
        "SELECT used_beta_points FROM payments WHERE booking_id = ?",
        [bookingId],
        (err, paymentResults) => {
          if (err) {
            console.error("Lỗi khi lấy thông tin thanh toán:", err);
            return res.status(500).json({ error: "Lỗi khi lấy thông tin thanh toán" });
          }

          const usedBetaPoints = paymentResults[0]?.used_beta_points || 0;

          // Cập nhật trạng thái vé thành 'cancelled'
          db.query(
            "UPDATE book SET status = 'cancelled', updated_at = NOW() WHERE id = ?",
            [bookingId],
            (err) => {
              if (err) {
                console.error("Lỗi khi hủy vé:", err);
                return res.status(500).json({ error: "Lỗi khi hủy vé" });
              }

              // Nếu có điểm Beta đã sử dụng, hoàn lại điểm
              if (usedBetaPoints > 0) {
                db.query(
                  "UPDATE memberships SET available_points = available_points + ? WHERE user_id = ?",
                  [usedBetaPoints, user_id],
                  (err) => {
                    if (err) {
                      console.error("Lỗi khi hoàn điểm Beta:", err);
                    }
                  }
                );
                db.query(
                  "INSERT INTO point_history (user_id, points, action, booking_id) VALUES (?, ?, 'Hoàn điểm', ?)",
                  [user_id, usedBetaPoints, bookingId],
                  (err) => {
                    if (err) {
                      console.error("Lỗi khi ghi lịch sử hoàn điểm:", err);
                    }
                  }
                );
              }

              // Gửi thông báo qua socket
              req.io.emit("bookingUpdated", { bookingId, status: "cancelled" });
              req.io.emit("seatUpdated", { showtimeId: showtime_id, bookedSeats: [] });
              res.json({ message: "Hủy vé thành công" });
            }
          );
        }
      );
    }
  );
});

module.exports = router;