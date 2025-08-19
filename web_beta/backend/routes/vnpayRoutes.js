const express = require('express');
const router = express.Router();
const vnpayController = require('../controllers/vnpayController'); // <-- Đường dẫn đã được điều chỉnh

// API để frontend gọi khi muốn tạo URL thanh toán VNPAY
// Phương thức: POST
// Body: { orderId, amount, orderInfo }
router.post('/create_payment_url', vnpayController.createPaymentUrl);

// API để VNPAY điều hướng khách hàng về sau khi thanh toán hoàn tất (thành công/thất bại)
// Phương thức: GET
// VNPAY sẽ gửi các tham số qua query string
router.get('/vnpay_return', vnpayController.vnpayReturn);

// API để VNPAY gọi thông báo IPN (Instant Payment Notification) đến backend của bạn
// Phương thức: GET
// VNPAY sẽ gửi các tham số qua query string
router.get('/vnpay_ipn', vnpayController.vnpayIPN);

module.exports = router;
