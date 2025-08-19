// WEB_BETA/backend/routes/showtimes.js
const express = require("express");
const router = express.Router();
const db = require("../config/db");
const { isAdmin } = require("../middleware/auth");


// Các cặp ghế đôi cố định
const doubleSeatPairs = [
  "J1-J2", "J3-J4", "J5-J6", "J7-J8", "J9-J10", "J11-J12", "J13-J14"
];

router.get("/", (req, res) => {
  const showtimeQuery = `
    SELECT s.id, s.movie_id, s.theater_id, s.room_id, s.showtime, 
           m.title AS movie_title, t.name AS theater_name, r.name AS room_name,
           r.seats AS total_seats
    FROM showtimes s
    JOIN movies m ON s.movie_id = m.id
    JOIN theaters t ON s.theater_id = t.id
    JOIN rooms r ON s.room_id = r.id
  `;
  
  const bookingQuery = `
    SELECT showtime_id, seats
    FROM book
    WHERE status = 'completed'
  `;
  
  db.query(showtimeQuery, (err, showtimes) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });

    db.query(bookingQuery, (err, bookings) => {
      if (err) return res.status(500).json({ message: "Lỗi server", error: err });

      // Tạo map để lưu số chỗ đã đặt theo showtime_id
      const bookedSeatsMap = {};
      bookings.forEach((booking) => {
        if (booking.seats) {
          const seats = booking.seats.split(",");
          let seatCount = 0;
          
          const processedSeats = new Set();
          
          seats.forEach((seat) => {
            seat = seat.trim();
            if (processedSeats.has(seat)) return;

            if (seat.startsWith("J")) {
              const seatNum = parseInt(seat.slice(1));
              const nextSeat = `J${seatNum + 1}`;
              
              if (
                (seatNum % 2 === 1) && 
                seats.includes(nextSeat) && 
                !processedSeats.has(nextSeat)
              ) {
                seatCount += 1;
                processedSeats.add(seat);
                processedSeats.add(nextSeat);
              } else if (!processedSeats.has(seat)) {
                seatCount += 1;
                processedSeats.add(seat);
              }
            } else {
              seatCount += 1;
              processedSeats.add(seat);
            }
          });

          bookedSeatsMap[booking.showtime_id] = 
            (bookedSeatsMap[booking.showtime_id] || 0) + seatCount;
        }
      });

      // Thêm available_seats vào mỗi showtime
      const results = showtimes.map((showtime) => ({
        ...showtime,
        available_seats: showtime.total_seats - (bookedSeatsMap[showtime.id] || 0),
      }));

      res.status(200).json(results);
    });
  });
});

router.get("/:id", (req, res) => {
  const { id } = req.params;
  const showtimeQuery = `
    SELECT s.id, s.movie_id, s.theater_id, s.room_id, s.showtime, 
           m.title AS movie_title, t.name AS theater_name, r.name AS room_name,
           r.seats AS total_seats
    FROM showtimes s
    JOIN movies m ON s.movie_id = m.id
    JOIN theaters t ON s.theater_id = t.id
    JOIN rooms r ON s.room_id = r.id
    WHERE s.id = ?
  `;
  
  const bookingQuery = `
    SELECT seats
    FROM book
    WHERE showtime_id = ? AND status = 'completed'
  `;
  
  db.query(showtimeQuery, [id], (err, showtimes) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (showtimes.length === 0)
      return res.status(404).json({ message: "Suất chiếu không tồn tại" });

    db.query(bookingQuery, [id], (err, bookings) => {
      if (err) return res.status(500).json({ message: "Lỗi server", error: err });

      let bookedSeats = 0;
      const processedSeats = new Set();

      bookings.forEach((booking) => {
        if (booking.seats) {
          const seats = booking.seats.split(",");
          
          seats.forEach((seat) => {
            seat = seat.trim();
            if (processedSeats.has(seat)) return;

            if (seat.startsWith("J")) {
              const seatNum = parseInt(seat.slice(1));
              const nextSeat = `J${seatNum + 1}`;
              
              if (
                (seatNum % 2 === 1) && 
                seats.includes(nextSeat) && 
                !processedSeats.has(nextSeat)
              ) {
                bookedSeats += 1;
                processedSeats.add(seat);
                processedSeats.add(nextSeat);
              } else if (!processedSeats.has(seat)) {
                bookedSeats += 1;
                processedSeats.add(seat);
              }
            } else {
              bookedSeats += 1;
              processedSeats.add(seat);
            }
          });
        }
      });

      const result = {
        ...showtimes[0],
        available_seats: showtimes[0].total_seats - bookedSeats,
      };

      res.status(200).json(result);
    });
  });
});

// Endpoint để lấy ghế đã đặt cho suất chiếu
router.get("/:id/seats", (req, res) => {
  const { id } = req.params;
  const query = `
    SELECT seats
    FROM book
    WHERE showtime_id = ? AND status = 'completed'
  `;
  
  db.query(query, [id], (err, results) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });

    const bookedSeats = [];
    results.forEach((booking) => {
      if (booking.seats) {
        const seats = booking.seats.split(",");
        bookedSeats.push(...seats);
      }
    });

    res.status(200).json(bookedSeats);
  });
});



// Thêm lịch chiếu mới
router.post("/", isAdmin, (req, res) => {
  const { movie_id, theater_id, room_id, showtime } = req.body;
  const query =
    "INSERT INTO showtimes (movie_id, theater_id, room_id, showtime) VALUES (?, ?, ?, ?)";
  db.query(query, [movie_id, theater_id, room_id, showtime], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    res.status(201).json({ message: "Thêm lịch chiếu thành công" });
  });
});

// Sửa lịch chiếu
router.put("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  const { movie_id, theater_id, room_id, showtime } = req.body;
  const query =
    "UPDATE showtimes SET movie_id = ?, theater_id = ?, room_id = ?, showtime = ? WHERE id = ?";
  db.query(query, [movie_id, theater_id, room_id, showtime, id], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Lịch chiếu không tồn tại" });
    res.status(200).json({ message: "Cập nhật lịch chiếu thành công" });
  });
});

// Xóa lịch chiếu
router.delete("/:id", isAdmin, (req, res) => {
  const { id } = req.params;
  db.query("DELETE FROM showtimes WHERE id = ?", [id], (err, result) => {
    if (err) return res.status(500).json({ message: "Lỗi server", error: err });
    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Lịch chiếu không tồn tại" });
    res.status(200).json({ message: "Xóa lịch chiếu thành công" });
  });
});

module.exports = router;