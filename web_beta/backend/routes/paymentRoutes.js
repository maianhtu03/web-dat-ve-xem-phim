const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { isUser } = require("../middleware/auth");

module.exports = (io) => {
  router.post("/payments", isUser, (req, res) => {
    const { showtimeId, seats, totalPrice, paymentMethod, comboQuantities, usedBetaPoints, voucherCode } = req.body;

    console.log("Dữ liệu nhận được từ /api/payments:", { showtimeId, seats, totalPrice, paymentMethod, comboQuantities, usedBetaPoints, voucherCode });

    if (!showtimeId || !seats || !totalPrice || !paymentMethod) {
      console.error("Thiếu thông tin cần thiết:", { showtimeId, seats, totalPrice, paymentMethod });
      return res.status(400).json({ error: "Thiếu thông tin cần thiết" });
    }

    db.query(
      "SELECT movie_id, theater_id, room_id FROM showtimes WHERE id = ?",
      [showtimeId],
      (err, showtimeRows) => {
        if (err) {
          console.error("Lỗi khi truy vấn suất chiếu:", err);
          return res.status(500).json({ error: "Lỗi khi truy vấn suất chiếu" });
        }

        if (showtimeRows.length === 0) {
          console.error("Không tìm thấy suất chiếu với showtimeId:", showtimeId);
          return res.status(404).json({ error: "Không tìm thấy suất chiếu" });
        }

        const showtime = showtimeRows[0];
        console.log("Thông tin suất chiếu:", showtime);

        db.query(
          "SELECT seats FROM book WHERE showtime_id = ? AND status != 'cancelled'",
          [showtimeId],
          (err, existingSeats) => {
            if (err) {
              console.error("Lỗi khi kiểm tra ghế đã đặt:", err);
              return res.status(500).json({ error: "Lỗi khi kiểm tra ghế đã đặt" });
            }

            const bookedSeats = existingSeats.flatMap((row) => {
              console.log("Dữ liệu seats từ database (check booked):", row.seats);
              return row.seats ? row.seats.split(",") : [];
            });
            console.log("Danh sách ghế đã đặt:", bookedSeats);

            const isSeatTaken = seats.some((seat) => bookedSeats.includes(seat));
            if (isSeatTaken) {
              console.error("Một số ghế đã được đặt:", seats);
              return res.status(400).json({ error: "Một số ghế đã được đặt" });
            }

            const seatsString = seats.join(",");
            console.log("Dữ liệu seats trước khi lưu:", seatsString);
            db.query(
              "INSERT INTO book (user_id, showtime_id, movie_id, theater_id, room_id, seats, total_price, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
              [
                req.user.userId,
                showtimeId,
                showtime.movie_id,
                showtime.theater_id,
                showtime.room_id,
                seatsString,
                totalPrice,
                "pending",
              ],
              (err, result) => {
                if (err) {
                  console.error("Lỗi khi tạo vé:", err);
                  return res.status(500).json({ error: "Lỗi khi tạo vé" });
                }

                const bookingId = result.insertId;
                console.log("Tạo vé thành công, bookingId:", bookingId);

                if (comboQuantities && typeof comboQuantities === "object") {
                  const comboEntries = Object.entries(comboQuantities).filter(
                    ([_, quantity]) => quantity > 0
                  );
                  if (comboEntries.length > 0) {
                    let pendingQueries = comboEntries.length;
                    comboEntries.forEach(([comboId, quantity]) => {
                      db.query(
                        "INSERT INTO booking_combos (booking_id, combo_id, quantity) VALUES (?, ?, ?)",
                        [bookingId, parseInt(comboId), quantity],
                        (err) => {
                          if (err) {
                            console.error("Lỗi khi lưu thông tin combo:", err);
                          } else {
                            console.log(`Lưu combo ${comboId} (số lượng: ${quantity}) thành công`);
                          }
                          if (--pendingQueries === 0) {
                            proceedWithPayment();
                          }
                        }
                      );
                    });
                  } else {
                    proceedWithPayment();
                  }
                } else {
                  proceedWithPayment();
                }

function proceedWithPayment() {
  io.emit("seatUpdated", {
    showtimeId,
    bookedSeats: seats,
  });
  console.log("Phát sự kiện seatUpdated:", { showtimeId, bookedSeats: seats });

  const paymentId = `payment_${Date.now()}`;

  db.query(
    "INSERT INTO payments (id, booking_id, payment_method, amount, status, used_beta_points) VALUES (?, ?, ?, ?, ?, ?)",
    [paymentId, bookingId, paymentMethod, totalPrice, "pending", usedBetaPoints || 0],
    (err) => {
      if (err) {
        console.error("Lỗi khi tạo giao dịch thanh toán:", err);
        db.query("DELETE FROM book WHERE id = ?", [bookingId], () => {});
        return res.status(500).json({ error: "Lỗi khi tạo giao dịch thanh toán" });
      }

      console.log("Tạo giao dịch thanh toán thành công, paymentId:", paymentId);

      if (paymentMethod === "virtual") {
        setTimeout(() => {
          db.query(
            "UPDATE payments SET status = ?, updated_at = NOW() WHERE id = ?",
            ["completed", paymentId],
            (err) => {
              if (err) {
                console.error("Lỗi khi mô phỏng thanh toán ảo (payments):", err);
                db.query("DELETE FROM payments WHERE id = ?", [paymentId], () => {});
                db.query("DELETE FROM book WHERE id = ?", [bookingId], () => {});
                return;
              }

              db.query(
                "UPDATE book SET status = ?, updated_at = NOW() WHERE id = ?",
                ["completed", bookingId],
                (err) => {
                  if (err) {
                    console.error("Lỗi khi mô phỏng thanh toán ảo (book):", err);
                    db.query("DELETE FROM payments WHERE id = ?", [paymentId], () => {});
                    return;
                  }

                  // [SỬA] Thêm logic sử dụng voucher sau khi thanh toán thành công
                  if (voucherCode) {
                    const userId = req.user.userId;
                    const now = new Date();

                    db.query(
                      "SELECT id, expiry_date, code, description FROM vouchers WHERE user_id = ? AND code = ? AND status = 'active'",
                      [userId, voucherCode],
                      (err, results) => {
                        if (err) {
                          console.error("Lỗi khi kiểm tra voucher:", err);
                          return;
                        }
                        if (results.length === 0) {
                          console.error("Voucher không tồn tại hoặc đã được sử dụng:", voucherCode);
                          return;
                        }

                        const voucher = results[0];
                        const expiryDate = new Date(voucher.expiry_date);

                        if (expiryDate < now) {
                          db.query(
                            "UPDATE vouchers SET status = 'expired' WHERE id = ?",
                            [voucher.id],
                            (err) => {
                              if (err) {
                                console.error("Lỗi khi cập nhật trạng thái voucher hết hạn:", err);
                              }
                            }
                          );

                          db.query(
                            "INSERT INTO voucher_history (user_id, voucher_id, status, used_at, booking_id) VALUES (?, ?, ?, ?)",
                            [userId, voucher.id, "expired", now, bookingId],
                            (err) => {
                              if (err) {
                                console.error("Lỗi khi ghi lịch sử voucher hết hạn:", err);
                              }
                            }
                          );
                          return;
                        }

                        // Đánh dấu voucher là "used"
                        db.query(
                          "UPDATE vouchers SET status = 'used' WHERE id = ?",
                          [voucher.id],
                          (err) => {
                            if (err) {
                              console.error("Lỗi khi cập nhật trạng thái voucher:", err);
                              return;
                            }

                            // Ghi vào voucher_history
                            db.query(
                              "INSERT INTO voucher_history (user_id, voucher_id, status, used_at, booking_id, code, description) VALUES (?, ?, ?, ?, ?, ?, ?)",
                                [userId, voucher.id, "used", now, bookingId, voucher.code, voucher.description],
                              (err) => {
                                if (err) {
                                  console.error("Lỗi khi ghi lịch sử voucher:", err);
                                  return;
                                }
                                  voucherInfo = { code: voucher.code, description: voucher.description };
                                // Phát sự kiện voucherUsed qua socket
                                io.emit("voucherUsed", {
                                  message: `Voucher ${voucherCode} đã được sử dụng thành công!`,
                                });
                              }
                            );
                          }
                        );
                      }
                    );
                  }

                  // Thêm logic trừ điểm tích lũy sau khi thanh toán thành công
                  if (usedBetaPoints && usedBetaPoints > 0) {
                    // Bắt đầu giao dịch để đảm bảo tính nguyên tử
                    db.beginTransaction((err) => {
                      if (err) {
                        console.error("Error starting transaction:", err);
                        return;
                      }

                      // Khóa hàng memberships để tránh xung đột
                      db.query(
                        "SELECT available_points FROM memberships WHERE user_id = ? FOR UPDATE",
                        [req.user.userId],
                        (err, membershipRows) => {
                          if (err) {
                            db.rollback(() => {
                              console.error("Lỗi khi kiểm tra điểm tích lũy:", err);
                            });
                            return;
                          }
                          if (membershipRows.length === 0) {
                            db.rollback(() => {
                              console.error("Không tìm thấy membership cho user:", req.user.userId);
                            });
                            return;
                          }

                          const availablePoints = membershipRows[0].available_points || 0;
                          if (availablePoints < usedBetaPoints) {
                            db.rollback(() => {
                              console.error("Không đủ điểm để trừ:", { availablePoints, usedBetaPoints });
                            });
                            return;
                          }

                          // Trừ điểm trong memberships
                          db.query(
                            "UPDATE memberships SET available_points = available_points - ? WHERE user_id = ?",
                            [usedBetaPoints, req.user.userId],
                            (err) => {
                              if (err) {
                                db.rollback(() => {
                                  console.error("Lỗi khi trừ điểm tích lũy:", err);
                                });
                                return;
                              }

                              // Ghi lịch sử sử dụng điểm
                              db.query(
                                "INSERT INTO point_history (user_id, points, action, created_at, booking_id) VALUES (?, ?, ?, NOW(), ?)",
                                [req.user.userId, -usedBetaPoints, "Sử dụng điểm để thanh toán", bookingId],
                                (err) => {
                                  if (err) {
                                    db.rollback(() => {
                                      console.error("Lỗi khi lưu lịch sử điểm:", err);
                                    });
                                    return;
                                  }

                                  // Đồng bộ lại điểm từ point_history
                                  db.query(
                                    "SELECT " +
                                    "SUM(CASE WHEN action = 'Tích điểm' THEN points ELSE 0 END) AS accumulated_points, " +
                                    "SUM(CASE WHEN action = 'Sử dụng điểm để thanh toán' THEN points ELSE 0 END) AS spent_points " +
                                    "FROM point_history WHERE user_id = ?",
                                    [req.user.userId],
                                    (err, pointsResult) => {
                                      if (err) {
                                        db.rollback(() => {
                                          console.error("Error recalculating points:", err);
                                        });
                                        return;
                                      }

                                      const accumulatedPoints = parseFloat(pointsResult[0].accumulated_points) || 0;
                                      const spentPoints = parseFloat(pointsResult[0].spent_points) || 0;
                                      const newAvailablePoints = accumulatedPoints + spentPoints;

                                      db.query(
                                        "UPDATE memberships SET accumulated_points = ?, available_points = ? WHERE user_id = ?",
                                        [accumulatedPoints, newAvailablePoints, req.user.userId],
                                        (err) => {
                                          if (err) {
                                            db.rollback(() => {
                                              console.error("Error syncing points:", err);
                                            });
                                            return;
                                          }

                                          db.commit((err) => {
                                            if (err) {
                                              db.rollback(() => {
                                                console.error("Error committing transaction:", err);
                                              });
                                              return;
                                            }
                                            console.log("Đã trừ và đồng bộ điểm thành công:", { usedBetaPoints, newAvailablePoints });
                                          });
                                        }
                                      );
                                    }
                                  );
                                }
                              );
                            }
                          );
                        }
                      );
                    });
                  }

                  console.log("Thanh toán thành công, bookingId:", bookingId);
                }
              );
            }
          );
        }, 3000);

        res.json({
          paymentId,
          bookingId,
          message: "Đang xử lý thanh toán ảo... Vui lòng chờ trong giây lát.",
        });
      } else {
        db.query("DELETE FROM payments WHERE id = ?", [paymentId], () => {});
        db.query("DELETE FROM book WHERE id = ?", [bookingId], () => {});
        res.status(400).json({ error: "Phương thức thanh toán không được hỗ trợ" });
      }
    }
  );
}
              }
            );
          }
        );
      }
    );
  });

  router.get("/payments/:paymentId/status",isUser, (req, res) => {
    const { paymentId } = req.params;

    db.query(
      "SELECT status FROM payments WHERE id = ?",
      [paymentId],
      (err, paymentRows) => {
        if (err) {
          console.error("Lỗi khi kiểm tra trạng thái giao dịch:", err);
          return res.status(500).json({ error: "Lỗi khi kiểm tra trạng thái giao dịch" });
        }

        if (paymentRows.length === 0) {
          console.error("Không tìm thấy giao dịch với paymentId:", paymentId);
          return res.status(404).json({ error: "Không tìm thấy giao dịch" });
        }

        res.json({ status: paymentRows[0].status });
      }
    );
  });

  router.get("/bookings/:bookingId", (req, res) => {
    const { bookingId } = req.params;

    db.query(
      `
      SELECT b.*, m.title AS movie_title, t.name AS theater_name, r.name AS room_name, s.showtime
      FROM book b
      JOIN movies m ON b.movie_id = m.id
      JOIN theaters t ON b.theater_id = t.id
      JOIN rooms r ON b.room_id = r.id
      JOIN showtimes s ON b.showtime_id = s.id
      WHERE b.id = ?
    `,
      [bookingId],
      (err, bookingRows) => {
        if (err) {
          console.error("Lỗi khi lấy thông tin vé:", err);
          return res.status(500).json({ error: "Lỗi khi lấy thông tin vé" });
        }

        if (bookingRows.length === 0) {
          console.error("Không tìm thấy vé với bookingId:", bookingId);
          return res.status(404).json({ error: "Không tìm thấy vé" });
        }

        const booking = bookingRows[0];
        booking.seats = booking.seats ? booking.seats.split(",") : [];
        res.json(booking);
      }
    );
  });

  router.get("/showtimes/:id/seats", (req, res) => {
    const { id } = req.params;
    console.log("showtimeId nhận được:", id);

    db.query(
      "SELECT seats FROM book WHERE showtime_id = ? AND status != 'cancelled'",
      [id],
      (err, rows) => {
        if (err) {
          console.error("Lỗi khi lấy danh sách ghế đã đặt:", err);
          return res.status(500).json({ error: "Lỗi khi lấy danh sách ghế đã đặt" });
        }

        console.log("Kết quả query từ database:", rows);
        const bookedSeats = rows.flatMap((row) => {
          console.log("Dữ liệu seats từ database (showtimes):", row.seats);
          return row.seats ? row.seats.split(",") : [];
        });
        console.log("Danh sách ghế đã đặt (sau khi xử lý):", bookedSeats);
        res.json(bookedSeats);
      }
    );
  });

  return router;
};