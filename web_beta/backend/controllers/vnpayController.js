const { formatDate, createVnpayHash, verifyVnpayHash } = require('../utils/vnpayUtil'); // <-- Đường dẫn đã được điều chỉnh
const queryString = require('query-string');
const moment = require('moment');

// TODO: Thay thế bằng các hàm tương tác với cơ sở dữ liệu MySQL của bạn
// Ví dụ:
// const db = require('../../config/database'); // Giả sử bạn có file cấu hình database
// async function getOrderById(orderId) {
//     const [rows] = await db.execute('SELECT * FROM orders WHERE order_code = ?', [orderId]);
//     return rows[0];
// }
// async function updateOrderStatus(orderId, status, amount, vnpTransactionNo) {
//     await db.execute(
//         'UPDATE orders SET status = ?, vnp_transaction_id = ?, updated_at = CURRENT_TIMESTAMP WHERE order_code = ? AND total_amount = ?',
//         [status, vnpTransactionNo, orderId, amount]
//     );
// }

/**
 * API để tạo URL thanh toán VNPAY và trả về cho frontend.
 */
exports.createPaymentUrl = async (req, res) => {
    try {
        const { orderId, amount, orderInfo } = req.body; // Dữ liệu từ frontend gửi lên

        // TODO: Xác thực dữ liệu đầu vào và kiểm tra đơn hàng trong CSDL
        if (!orderId || !amount || !orderInfo) {
            return res.status(400).json({ code: '400', message: 'Missing order information. Please provide orderId, amount, and orderInfo.' });
        }

        // TODO: Lấy thông tin chi tiết đơn hàng từ CSDL để đảm bảo amount chính xác
        // const order = await getOrderById(orderId);
        // if (!order || order.total_amount !== amount) {
        //     return res.status(400).json({ code: '400', message: 'Order not found or amount mismatch.' });
        // }
        // if (order.status !== 'pending') {
        //     return res.status(400).json({ code: '400', message: 'Order has already been processed.' });
        // }

        // Lấy địa chỉ IP của khách hàng
        const ipAddr = req.headers['x-forwarded-for'] || req.connection.remoteAddress || req.socket.remoteAddress;

        // Lấy thông tin cấu hình VNPAY từ biến môi trường
        const tmnCode = process.env.VNP_TMNCODE;
        const hashSecret = process.env.VNP_HASHSECRET;
        const vnpUrl = process.env.VNP_URL;
        const returnUrl = process.env.VNP_RETURN_URL;

        // Tạo các tham số bắt buộc cho VNPAY
        let vnp_Params = {};
        vnp_Params['vnp_Version'] = '2.1.0';
        vnp_Params['vnp_Command'] = 'pay';
        vnp_Params['vnp_TmnCode'] = tmnCode;
        vnp_Params['vnp_Amount'] = amount * 100; // VNPAY yêu cầu số tiền nhân 100 và là số nguyên
        vnp_Params['vnp_CreateDate'] = formatDate(new Date());
        vnp_Params['vnp_CurrCode'] = 'VND';
        vnp_Params['vnp_IpAddr'] = ipAddr;
        vnp_Params['vnp_Locale'] = 'vn'; // Ngôn ngữ hiển thị trên cổng VNPAY ('vn' hoặc 'en')
        vnp_Params['vnp_OrderInfo'] = orderInfo;
        vnp_Params['vnp_OrderType'] = 'movie_ticket'; // Hoặc 'other', 'billpayment',... tùy theo phân loại của VNPAY
        vnp_Params['vnp_ReturnUrl'] = returnUrl;
        vnp_Params['vnp_TxnRef'] = orderId; // Mã tham chiếu giao dịch của bạn (thường là mã đơn hàng)

        // Tạo SecureHash từ các tham số
        const secureHash = createVnpayHash(vnp_Params, hashSecret);
        vnp_Params['vnp_SecureHash'] = secureHash;

        // Chuyển đối object params thành chuỗi query string để tạo URL thanh toán
        const payUrl = vnpUrl + '?' + queryString.stringify(vnp_Params);

        // Trả về URL cho frontend để điều hướng (redirect)
        res.status(200).json({ code: '200', message: 'Successfully created VNPAY URL', vnpUrl: payUrl });

    } catch (error) {
        console.error('Error in createPaymentUrl:', error);
        res.status(500).json({ code: '500', message: 'Internal Server Error during VNPAY URL creation.' });
    }
};

/**
 * API xử lý phản hồi từ VNPAY sau khi khách hàng thanh toán (redirect từ VNPAY).
 * VNPAY sẽ gọi API này bằng phương thức GET.
 */
exports.vnpayReturn = async (req, res) => {
    try {
        let vnp_Params = req.query; // Các tham số VNPAY gửi về qua GET
        const hashSecret = process.env.VNP_HASHSECRET;

        // Xác minh SecureHash để đảm bảo dữ liệu không bị giả mạo
        const isVerified = verifyVnpayHash(vnp_Params, hashSecret);

        if (isVerified) {
            let orderId = vnp_Params['vnp_TxnRef'];
            let rspCode = vnp_Params['vnp_ResponseCode'];
            let transactionStatus = vnp_Params['vnp_TransactionStatus'];
            let amount = vnp_Params['vnp_Amount'] / 100; // Chia lại cho 100 để có số tiền thực
            let vnpTransactionNo = vnp_Params['vnp_TransactionNo']; // Mã giao dịch của VNPAY

            // TODO: Lấy thông tin đơn hàng từ CSDL để xác thực thêm (ví dụ: kiểm tra trùng lặp giao dịch)
            // const order = await getOrderById(orderId);
            // if (!order) {
            //     console.error(`VNPAY Return: Order ${orderId} not found.`);
            //     return res.redirect(`${process.env.VNP_RETURN_URL}?success=false&errorCode=01&orderId=${orderId}`); // 01: Lỗi nội bộ/Đơn hàng không tồn tại
            // }
            // if (order.total_amount !== amount) {
            //      console.error(`VNPAY Return: Amount mismatch for order ${orderId}. Expected ${order.total_amount}, got ${amount}`);
            //      return res.redirect(`${process.env.VNP_RETURN_URL}?success=false&errorCode=04&orderId=${orderId}`); // 04: Sai số tiền
            // }

            if (rspCode === "00" && transactionStatus === "00") {
                // Giao dịch thành công
                // TODO: Cập nhật trạng thái đơn hàng trong CSDL (ví dụ: 'paid')
                // Đảm bảo chỉ cập nhật nếu trạng thái hiện tại là 'pending' để tránh trùng lặp
                // if (order.status === 'pending') {
                //     await updateOrderStatus(orderId, 'paid', amount, vnpTransactionNo);
                // }
                console.log(`VNPAY Return: Order ${orderId} paid successfully! VNPAY TxnNo: ${vnpTransactionNo}`);
                // Chuyển hướng frontend tới trang thành công
                return res.redirect(`${process.env.VNP_RETURN_URL}?success=true&orderId=${orderId}&vnpTxnNo=${vnpTransactionNo}`);
            } else {
                // Giao dịch thất bại hoặc chờ xử lý (xem tài liệu VNPAY để biết ý nghĩa các mã)
                // TODO: Cập nhật trạng thái đơn hàng trong CSDL (ví dụ: 'failed')
                // if (order.status === 'pending') {
                //     await updateOrderStatus(orderId, 'failed', amount, vnpTransactionNo);
                // }
                console.log(`VNPAY Return: Order ${orderId} payment failed. VNPAY Code: ${rspCode}, Status: ${transactionStatus}`);
                // Chuyển hướng frontend tới trang thất bại
                return res.redirect(`${process.env.VNP_RETURN_URL}?success=false&orderId=${orderId}&errorCode=${rspCode}&vnpTxnNo=${vnpTransactionNo}`);
            }
        } else {
            // Chữ ký không hợp lệ: Dữ liệu có thể đã bị giả mạo
            console.error('VNPAY Return: Invalid SecureHash detected.');
            // Chuyển hướng frontend tới trang lỗi bảo mật
            return res.redirect(`${process.env.VNP_RETURN_URL}?success=false&errorCode=97`); // 97: Invalid Checksum
        }

    } catch (error) {
        console.error('Error processing VNPAY return URL:', error);
        return res.redirect(`${process.env.VNP_RETURN_URL}?success=false&errorCode=99`); // 99: Unknown Error
    }
};

/**
 * API xử lý IPN (Instant Payment Notification) từ VNPAY.
 * VNPAY sẽ gọi API này bằng phương thức GET server-to-server.
 * Đây là kênh chính thức và đáng tin cậy nhất để cập nhật trạng thái đơn hàng.
 */
exports.vnpayIPN = async (req, res) => {
    // VNPAY gửi các tham số qua GET params trong IPN
    let vnp_Params = req.query; 
    const hashSecret = process.env.VNP_HASHSECRET;

    let responseCode = '99'; // Mặc định là lỗi không xác định
    let message = 'Unknow error';

    try {
        const isVerified = verifyVnpayHash(vnp_Params, hashSecret);

        if (isVerified) {
            let orderId = vnp_Params['vnp_TxnRef'];
            let rspCode = vnp_Params['vnp_ResponseCode'];
            let transactionStatus = vnp_Params['vnp_TransactionStatus'];
            let amount = vnp_Params['vnp_Amount'] / 100;
            let vnpTransactionNo = vnp_Params['vnp_TransactionNo'];

            // TODO: Truy vấn database để lấy trạng thái đơn hàng hiện tại và chi tiết
            // const order = await getOrderById(orderId);

            // Kiểm tra trạng thái đơn hàng và số tiền để đảm bảo tính toàn vẹn và idempotency
            // Đảm bảo đơn hàng tồn tại và số tiền khớp
            if (order && order.total_amount === amount) { 
                if (rspCode === "00" && transactionStatus === "00") {
                    // Giao dịch thành công
                    // Chỉ cập nhật nếu trạng thái hiện tại là pending hoặc failed (tránh cập nhật trùng lặp)
                    if (order.status === 'pending' || order.status === 'failed') { 
                        // TODO: Cập nhật trạng thái đơn hàng trong CSDL thành 'paid'
                        // await updateOrderStatus(orderId, 'paid', amount, vnpTransactionNo);
                        responseCode = '00'; // Thông báo cho VNPAY đã nhận và xử lý thành công
                        message = 'Confirm Success';
                        console.log(`VNPAY IPN: Order ${orderId} updated to paid.`);
                    } else {
                        responseCode = '02'; // Đơn hàng đã được cập nhật trước đó
                        message = 'Order already confirmed';
                        console.log(`VNPAY IPN: Order ${orderId} already processed.`);
                    }
                } else {
                    // Giao dịch thất bại
                    // Chỉ cập nhật nếu trạng thái hiện tại là 'pending'
                    if (order.status === 'pending') {
                        // TODO: Cập nhật trạng thái đơn hàng trong CSDL thành 'failed'
                        // await updateOrderStatus(orderId, 'failed', amount, vnpTransactionNo);
                        responseCode = '00'; // Vẫn trả về 00 để VNPAY không gửi lại IPN
                        message = 'Confirm Success'; 
                        console.log(`VNPAY IPN: Order ${orderId} updated to failed. VNPAY Code: ${rspCode}`);
                    } else {
                        responseCode = '02'; // Đơn hàng đã được xử lý (trạng thái khác pending)
                        message = 'Order already processed';
                        console.log(`VNPAY IPN: Order ${orderId} already processed (failed case).`);
                    }
                }
            } else {
                responseCode = '01'; // Đơn hàng không tìm thấy hoặc số tiền không khớp
                message = 'Order not found or invalid amount';
                console.error(`VNPAY IPN: Order ${orderId} not found or amount mismatch.`);
            }
        } else {
            responseCode = '97'; // Chữ ký không hợp lệ (Invalid Checksum)
            message = 'Invalid Checksum';
            console.error('VNPAY IPN: Invalid SecureHash detected.');
        }
    } catch (error) {
        console.error('Error processing VNPAY IPN:', error);
        responseCode = '99'; // Lỗi không xác định trong quá trình xử lý
        message = 'Unknow error';
    } finally {
        // Luôn trả về phản hồi JSON cho VNPAY để xác nhận đã nhận được IPN
        // VNPAY sẽ dựa vào RspCode để biết có cần gửi lại IPN hay không
        res.status(200).json({ RspCode: responseCode, Message: message });
    }
};
