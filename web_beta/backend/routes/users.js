const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { isUser } = require("../middleware/auth");

// Định nghĩa hàm issueVoucher với tham số
const issueVoucher = (userId, totalSpending, membership, spendingThreshold, description, benefit, maxActive) => {
  const waitingPeriodMs = 2 * 30 * 24 * 60 * 60 * 1000; // 2 tháng (60 ngày)

  db.query(
    "SELECT COUNT(*) AS activeCount FROM vouchers WHERE user_id = ? AND description = ? AND status = 'active'",
    [userId, description],
    (err, activeVoucherResult) => {
      if (err) {
        console.error("Error checking active vouchers:", err);
        return;
      }
      if (activeVoucherResult[0].activeCount >= maxActive) {
        return; // Không cấp thêm nếu đã đạt giới hạn
      }

      db.query(
        "SELECT created_at FROM vouchers WHERE user_id = ? AND description = ? ORDER BY created_at DESC LIMIT 1",
        [userId, description],
        (err, lastVoucherResult) => {
          if (err) {
            console.error("Error checking last voucher:", err);
            return;
          }

          const lastVoucherTime = lastVoucherResult.length > 0 ? new Date(lastVoucherResult[0].created_at) : null;
          const now = new Date();
          const lastThresholdReachedAt = membership.last_threshold_reached_at
            ? new Date(membership.last_threshold_reached_at)
            : null;
          let canIssue = true;

          if (lastVoucherTime) {
            const timeSinceLastVoucher = now - lastVoucherTime;
            if (timeSinceLastVoucher < waitingPeriodMs) {
              canIssue = false;
            }
          }

          if (canIssue && totalSpending >= spendingThreshold) {
            let voucherCode;
            let isUnique = false;
            const maxAttempts = 10; // Giới hạn số lần thử tạo mã mới

            // Tạo mã duy nhất
            const generateUniqueCode = () => {
              return new Promise((resolve, reject) => {
                let attempt = 0;
                const generateCode = () => {
                  const timestamp = Date.now().toString().slice(-6);
                  const randomSuffix = Math.floor(Math.random() * 1000).toString().padStart(3, '0'); // Thêm số ngẫu nhiên 3 chữ số
                  voucherCode = `PROMO${userId}${timestamp}${randomSuffix}`;

                  db.query(
                    "SELECT COUNT(*) AS count FROM vouchers WHERE code = ?",
                    [voucherCode],
                    (err, result) => {
                      if (err) {
                        console.error("Error checking voucher code uniqueness:", err);
                        reject(err);
                        return;
                      }
                      if (result[0].count === 0 || attempt >= maxAttempts - 1) {
                        isUnique = true;
                        resolve();
                      } else {
                        attempt++;
                        if (attempt < maxAttempts) {
                          generateCode();
                        } else {
                          console.error("Max attempts reached to generate unique voucher code");
                          resolve(); // Thoát dù không duy nhất để tránh vòng lặp vô hạn
                        }
                      }
                    }
                  );
                };
                generateCode();
              });
            };

            generateUniqueCode().then(() => {
              const expiryDate = new Date();
              expiryDate.setMonth(expiryDate.getMonth() + 3); // Hết hạn sau 3 tháng

              db.query(
                "INSERT INTO vouchers (user_id, code, description, benefit, expiry_date, status) VALUES (?, ?, ?, ?, ?, ?)",
                [userId, voucherCode, description, benefit, expiryDate, "active"],
                (err) => {
                  if (err) {
                    console.error(`Error creating voucher for ${description}:`, err);
                  } else {
                    db.query(
                      "UPDATE memberships SET last_threshold_reached_at = ? WHERE user_id = ?",
                      [now, userId],
                      (err) => {
                        if (err) {
                          console.error("Error updating last_threshold_reached_at:", err);
                        }
                      }
                    );
                  }
                }
              );

              // Hết hạn voucher cũ khi đạt ngưỡng cao hơn
              if (totalSpending >= 1000000 && description.includes("10%")) {
                db.query(
                  "UPDATE vouchers SET status = 'expired' WHERE user_id = ? AND description LIKE '%10%' AND expiry_date < ?",
                  [userId, now],
                  (err) => {
                    if (err) {
                      console.error("Error expiring old 10% vouchers:", err);
                    } else {
                      console.log("Đã hết hạn các voucher 10% cũ (nếu hết hạn):", now);
                    }
                  }
                );
              } else if (totalSpending >= 1500000 && description.includes("20%")) {
                db.query(
                  "UPDATE vouchers SET status = 'expired' WHERE user_id = ? AND description LIKE '%20%' AND expiry_date < ?",
                  [userId, now],
                  (err) => {
                    if (err) {
                      console.error("Error expiring old 20% vouchers:", err);
                    } else {
                      console.log("Đã hết hạn các voucher 20% cũ (nếu hết hạn):", now);
                    }
                  }
                );
              }
            }).catch((err) => {
              console.error("Error in generating unique code:", err);
            });
          }
        }
      );
    }
  );
};

router.get("/me", isUser, (req, res) => {
  console.log("Request to /api/users/me");
  console.log("req.user:", req.user);
  const userId = req.user.userId;
  console.log("Fetching user with ID:", userId);

  db.query(
    "SELECT id, fullName, email, phoneNumber, dateOfBirth, gender, createdAt FROM users WHERE id = ?",
    [userId],
    (err, userResults) => {
      if (err) {
        console.error("Database error:", err);
        return res.status(500).json({ message: "Lỗi server", error: err });
      }
      if (userResults.length === 0) {
        console.log("User not found for ID:", userId);
        return res.status(404).json({ message: "Không tìm thấy người dùng" });
      }

      const user = userResults[0];

      db.query(
        "SELECT card_number, `rank`, activation_date, total_spending, accumulated_points, available_points, last_threshold_reached_at FROM memberships WHERE user_id = ?",
        [userId],
        (err, membershipResults) => {
          if (err) {
            console.error("Database error:", err);
            return res.status(500).json({ message: "Lỗi server", error: err });
          }

          let membership = membershipResults[0];

          if (!membership) {
            const cardNumber = `9002${userId.toString().padStart(12, "0")}`;
            const activationDate = user.createdAt
              ? new Date(user.createdAt).toISOString().split("T")[0]
              : new Date().toISOString().split("T")[0];
            const rank = "Khách hàng STANDARD";

            db.query(
              "INSERT INTO memberships (user_id, card_number, `rank`, activation_date, total_spending, accumulated_points, available_points, last_threshold_reached_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
              [userId, cardNumber, rank, activationDate, 0, 0, 0, null],
              (err) => {
                if (err) {
                  console.error("Error creating membership:", err);
                }
              }
            );

            membership = {
              card_number: cardNumber,
              rank: rank,
              activation_date: activationDate,
              total_spending: 0,
              accumulated_points: 0,
              available_points: 0,
              last_threshold_reached_at: null,
            };
          }

          db.query(
            "SELECT id, total_price, seats, created_at FROM book WHERE user_id = ? AND status = 'completed'",
            [userId],
            (err, bookingResults) => {
              if (err) {
                console.error("Database error:", err);
                return res.status(500).json({ message: "Lỗi server", error: err });
              }

              let totalSpending = 0;
              let totalSeats = 0;

              bookingResults.forEach((booking) => {
                totalSpending += parseFloat(booking.total_price || 0);
                const seats = booking.seats ? booking.seats.split(",").length : 0;
                totalSeats += seats;

                const points = Math.floor(parseFloat(booking.total_price || 0) * 0.03);
                db.query(
                  "SELECT COUNT(*) AS count FROM point_history WHERE user_id = ? AND booking_id = ? AND action = 'Tích điểm'",
                  [userId, booking.id],
                  (err, historyResult) => {
                    if (err) {
                      console.error("Error checking point history:", err);
                    } else if (historyResult[0].count === 0) {
                      db.query(
                        "INSERT INTO point_history (user_id, points, action, created_at, booking_id) VALUES (?, ?, ?, ?, ?)",
                        [userId, points, "Tích điểm", booking.created_at, booking.id],
                        (err) => {
                          if (err) {
                            console.error("Error logging point history:", err);
                          }
                        }
                      );
                    }
                  }
                );
              });

              // Tính tổng điểm tích lũy và điểm đã sử dụng từ point_history
              db.query(
                "SELECT " +
                "SUM(CASE WHEN action = 'Tích điểm' THEN points ELSE 0 END) AS accumulated_points, " +
                "SUM(CASE WHEN action = 'Sử dụng điểm để thanh toán' THEN points ELSE 0 END) AS spent_points " +
                "FROM point_history WHERE user_id = ?",
                [userId],
                (err, pointsResult) => {
                  if (err) {
                    console.error("Error calculating points:", err);
                    return res.status(500).json({ message: "Lỗi server", error: err });
                  }

                  const accumulatedPoints = parseFloat(pointsResult[0].accumulated_points) || 0;
                  const spentPoints = parseFloat(pointsResult[0].spent_points) || 0; // spent_points là âm
                  const availablePoints = accumulatedPoints + spentPoints; // Tính điểm còn lại

                  const rank = totalSpending >= 3000000 ? "Khách hàng VIP" : "Khách hàng STANDARD";

                  // Cập nhật membership
                  db.query(
                    "UPDATE memberships SET total_spending = ?, accumulated_points = ?, available_points = ?, `rank` = ? WHERE user_id = ?",
                    [totalSpending, accumulatedPoints, availablePoints, rank, userId],
                    (err) => {
                      if (err) {
                        console.error("Error updating membership:", err);
                      }
                    }
                  );

                  // Thêm voucher chào mừng cho thành viên mới (nếu chưa có)
                  db.query(
                    "SELECT COUNT(*) AS count FROM vouchers WHERE user_id = ? AND description = ?",
                    [userId, "Voucher chào mừng cho thành viên mới"],
                    (err, welcomeResult) => {
                      if (err) {
                        console.error("Error checking welcome voucher:", err);
                      } else if (welcomeResult[0].count === 0 && !membership.last_threshold_reached_at) {
                        const welcomeCode = `WELCOME${userId}${Date.now().toString().slice(-6)}`;
                        const expiryDate = new Date();
                        expiryDate.setMonth(expiryDate.getMonth() + 1); // Hết hạn sau 1 tháng
                        db.query(
                          "INSERT INTO vouchers (user_id, code, description, benefit, expiry_date, status) VALUES (?, ?, ?, ?, ?, ?)",
                          [userId, welcomeCode, "Voucher chào mừng cho thành viên mới", "Giảm 50%", expiryDate, "active"],
                          (err) => {
                            if (err) {
                              console.error("Error creating welcome voucher:", err);
                            }
                          }
                        );
                      }
                    }
                  );

                  // Cấp voucher dựa trên ngưỡng chi tiêu
                  issueVoucher(userId, totalSpending, membership, 500000, "Giảm 10% cho vé phim (ưu đãi chi tiêu 500,000 VNĐ)", "Giảm 10% giá vé", 2);
                  if (totalSpending >= 1000000) {
                    issueVoucher(userId, totalSpending, membership, 1000000, "Giảm 20% cho vé phim (ưu đãi chi tiêu 1,000,000 VNĐ)", "Giảm 20% giá vé", 1);
                  }
                  if (totalSpending >= 1500000) {
                    issueVoucher(userId, totalSpending, membership, 1500000, "Giảm 30% cho vé phim (ưu đãi chi tiêu 1,500,000 VNĐ)", "Giảm 30% giá vé", 1);
                  }

                  membership.total_spending = totalSpending;
                  membership.accumulated_points = accumulatedPoints;
                  membership.available_points = availablePoints;
                  membership.rank = rank;

                  let expiringPoints = 0;
                  if (bookingResults.length > 0) {
                    db.query(
                      "SELECT points, created_at FROM point_history WHERE user_id = ? AND action = 'Tích điểm' AND points > 0 ORDER BY created_at ASC",
                      [userId],
                      (err, pointHistoryResults) => {
                        if (err) {
                          console.error("Error fetching point history for expiring points:", err);
                          return res.status(500).json({ message: "Lỗi server", error: err });
                        }

                        let remainingPoints = availablePoints;
                        expiringPoints = 0;

                        for (const entry of pointHistoryResults) {
                          if (remainingPoints <= 0) break;

                          const points = parseFloat(entry.points) || 0;
                          const expiryDate = new Date(entry.created_at);
                          expiryDate.setMonth(expiryDate.getMonth() + 3);
                          const now = new Date();
                          const diffDays = (expiryDate - now) / (1000 * 60 * 60 * 24);

                          if (diffDays <= 30 && diffDays > 0) {
                            const pointsToConsider = Math.min(points, remainingPoints);
                            expiringPoints += pointsToConsider;
                          }
                          remainingPoints -= points;
                        }

                        res.json({
                          ...user,
                          membership: {
                            card_number: membership.card_number,
                            rank: membership.rank,
                            activation_date: membership.activation_date,
                            total_spending: membership.total_spending,
                            accumulated_points: membership.accumulated_points,
                            available_points: membership.available_points,
                            total_seats: totalSeats,
                            expiring_points: expiringPoints,
                          },
                        });
                      }
                    );
                  } else {
                    res.json({
                      ...user,
                      membership: {
                        card_number: membership.card_number,
                        rank: membership.rank,
                        activation_date: membership.activation_date,
                        total_spending: membership.total_spending,
                        accumulated_points: membership.accumulated_points,
                        available_points: membership.available_points,
                        total_seats: totalSeats,
                        expiring_points: expiringPoints,
                      },
                    });
                  }
                }
              );
            }
          );
        }
      );
    }
  );
});

// API cập nhật thông tin người dùng
router.put("/update", isUser, (req, res) => {
  const userId = req.user.userId;
  const { full_name, phone, dob, province, address, gender, district } = req.body;

  db.query(
    "UPDATE users SET fullName = ?, phoneNumber = ?, dateOfBirth = ?, gender = ? WHERE id = ?",
    [full_name, phone, dob, gender, userId],
    (err, results) => {
      if (err) {
        return res.status(500).json({ message: "Lỗi server", error: err });
      }
      if (results.affectedRows === 0) {
        return res.status(404).json({ message: "Không tìm thấy người dùng" });
      }
      res.json({ message: "Cập nhật thông tin thành công", user: req.body });
    }
  );
});

// API đổi mật khẩu
router.put("/change-password", isUser, (req, res) => {
  const userId = req.user.userId;
  const { currentPassword, newPassword, confirmPassword } = req.body;

  if (newPassword !== confirmPassword) {
    return res.status(400).json({ message: "Mật khẩu xác nhận không khớp" });
  }

  db.query("SELECT password FROM users WHERE id = ?", [userId], (err, results) => {
    if (err) {
      return res.status(500).json({ message: "Lỗi server", error: err });
    }
    if (results.length === 0) {
      return res.status(404).json({ message: "Không tìm thấy người dùng" });
    }

    const user = results[0];
    if (currentPassword !== user.password) {
      return res.status(400).json({ message: "Mật khẩu hiện tại không đúng" });
    }

    db.query(
      "UPDATE users SET password = ? WHERE id = ?",
      [newPassword, userId],
      (err, results) => {
        if (err) {
          return res.status(500).json({ message: "Lỗi server", error: err });
        }
        res.json({ message: "Đổi mật khẩu thành công" });
      }
    );
  });
});

// API lấy lịch sử đặt vé của người dùng
router.get("/bookings", isUser, (req, res) => {
  const userId = req.user.userId;

  db.query(
    `
    SELECT 
      b.id AS booking_id,
      b.showtime_id,
      b.movie_id,
      b.theater_id,
      b.room_id,
      b.seats,
      b.total_price,
      b.created_at AS booking_date,
      b.status,
      m.title AS movie_title,
      m.poster,
      r.type AS movie_format,
      t.name AS theater_name,
      r.name AS room_name,
      s.showtime
    FROM book b
    JOIN movies m ON b.movie_id = m.id
    JOIN theaters t ON b.theater_id = t.id
    JOIN rooms r ON b.room_id = r.id
    JOIN showtimes s ON b.showtime_id = s.id
    WHERE b.user_id = ? AND b.status = 'completed'
    ORDER BY b.created_at DESC
    `,
    [userId],
    (err, bookingRows) => {
      if (err) {
        console.error("Database error:", err);
        return res.status(500).json({ message: "Lỗi server", error: err });
      }

      if (bookingRows.length === 0) {
        return res.json([]);
      }

      const bookingIds = bookingRows.map((row) => row.booking_id);

      db.query(
        `
        SELECT 
          bc.booking_id,
          bc.combo_id,
          bc.quantity,
          c.name AS combo_name,
          c.price AS combo_price
        FROM booking_combos bc
        JOIN combos c ON bc.combo_id = c.id
        WHERE bc.booking_id IN (?)
        `,
        [bookingIds],
        (err, comboRows) => {
          if (err) {
            console.error("Lỗi khi lấy thông tin combo:", err);
            return res.status(500).json({ message: "Lỗi khi lấy thông tin combo" });
          }

          const bookingsWithCombos = bookingRows.map((booking) => {
            const combos = comboRows
              .filter((combo) => combo.booking_id === booking.booking_id)
              .map((combo) => ({
                combo_id: combo.combo_id,
                name: combo.combo_name,
                quantity: combo.quantity,
                price: combo.combo_price,
              }));
            return {
              ...booking,
              combos: combos.length > 0 ? combos : [],
            };
          });

          const bookings = bookingsWithCombos.map((booking) => {
            const accumulatedPoints = Math.floor(parseFloat(booking.total_price || 0) * 0.03);
            const spentPoints = 0;
            const expiryDate = new Date(booking.booking_date);
            expiryDate.setMonth(expiryDate.getMonth() + 3);
            const now = new Date();
            const diffDays = (expiryDate - now) / (1000 * 60 * 60 * 24);
            const expiring = diffDays <= 30 && diffDays > 0;

            return {
              ...booking,
              accumulated_points: accumulatedPoints,
              spent_points: spentPoints,
              points_expiry_date: expiryDate.toISOString().split("T")[0],
              expiring: expiring,
            };
          });

          res.json(bookings);
        }
      );
    }
  );
});

// API lấy lịch sử điểm (Điểm Beta)
router.get("/beta-history", isUser, (req, res) => {
  const userId = req.user.userId;

  db.query(
    "SELECT ph.points, ph.action, ph.created_at AS time, b.id AS booking_id, b.total_price, b.created_at AS booking_time FROM point_history ph JOIN book b ON ph.booking_id = b.id WHERE ph.user_id = ? AND ph.action = 'Tích điểm' ORDER BY ph.created_at DESC",
    [userId],
    (err, results) => {
      if (err) {
        console.error("Database error:", err);
        return res.status(500).json({ message: "Lỗi server", error: err });
      }

      const history = results && results.length > 0
        ? results.map((entry) => {
            const points = Math.floor(parseFloat(entry.total_price) * 0.03) || entry.points;
            const expiryDate = new Date(entry.booking_time);
            expiryDate.setMonth(expiryDate.getMonth() + 3);

            return {
              points: points,
              action: entry.action,
              time: new Date(entry.time).toLocaleString("vi-VN", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }),
              points_expiry_date: expiryDate.toISOString().split("T")[0],
            };
          })
        : [];

      res.json(history);
    }
  );
});

// API lấy danh sách voucher hiện có
router.get("/vouchers/me", isUser, (req, res) => {
  const userId = req.user.userId;

  db.query(
    "SELECT code, description, benefit, expiry_date, status FROM vouchers WHERE user_id = ? AND status = 'active' ORDER BY expiry_date ASC",
    [userId],
    (err, results) => {
      if (err) {
        console.error("Database error:", err);
        return res.status(500).json({ message: "Lỗi server", error: err });
      }

      const vouchers = results.map((voucher) => ({
        code: voucher.code || "",
        description: voucher.description || "Nội dung không có",
        benefit: voucher.benefit || "Lợi ích không xác định",
        expiry_date: voucher.expiry_date ? voucher.expiry_date.toISOString().split("T")[0] : "",
        status: voucher.status || "active",
      }));

      res.json(vouchers);
    }
  );
});

router.get("/vouchers/history", isUser, (req, res) => {
  const userId = req.user.userId;

  db.query(
    "SELECT vh.used_at AS time, v.code, v.description, vh.status FROM voucher_history vh JOIN vouchers v ON vh.voucher_id = v.id WHERE vh.user_id = ? ORDER BY vh.used_at DESC",
    [userId],
    (err, results) => {
      if (err) {
        console.error("Database error:", err);
        return res.status(500).json({ message: "Lỗi server", error: err });
      }

      const history = results.map((entry) => ({
        time: entry.time
          ? new Date(entry.time).toLocaleString("vi-VN", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "",
        code: entry.code || "N/A",
        description: entry.description || "Nội dung không có",
        status: entry.status === "used" ? "Đã sử dụng" : "Hết hạn",
      }));

      res.json(history);
    }
  );
});

// API kiểm tra tính hợp lệ của voucher
router.get("/vouchers/check/:code", isUser, (req, res) => {
  const userId = req.user.userId;
  const voucherCode = req.params.code;

  db.query(
    "SELECT id, benefit, expiry_date, status FROM vouchers WHERE user_id = ? AND code = ?",
    [userId, voucherCode],
    (err, results) => {
      if (err) {
        console.error("Database error:", err);
        return res.status(500).json({ message: "Lỗi server", error: err });
      }
      if (results.length === 0) {
        return res.status(404).json({ message: "Voucher không tồn tại" });
      }

      const voucher = results[0];
      const expiryDate = new Date(voucher.expiry_date);
      const now = new Date();

      if (voucher.status !== "active") {
        return res.status(400).json({ message: "Voucher không khả dụng hoặc đã được sử dụng" });
      }

      if (expiryDate < now) {
        db.query(
          "UPDATE vouchers SET status = 'expired' WHERE id = ?",
          [voucher.id],
          (err) => {
            if (err) {
              console.error("Error updating voucher status:", err);
            }
          }
        );

        db.query(
          "INSERT INTO voucher_history (user_id, voucher_id, status, used_at) VALUES (?, ?, ?, ?)",
          [userId, voucher.id, "expired", now],
          (err) => {
            if (err) {
              console.error("Error logging voucher history:", err);
            }
          }
        );

        return res.status(400).json({ message: "Voucher đã hết hạn" });
      }

      res.json({ benefit: voucher.benefit });
    }
  );
});

module.exports = router;