const querystring = require("querystring");
const crypto = require("crypto");
const moment = require("moment-timezone");

// Cấu hình VNPay
const vnp_TmnCode = "XKXN4RTJ"; // Thay bằng mã sandbox của bạn
const vnp_HashSecret = "DMU1VC2ER67CUMYY012ZZSLL8L6GZQO1"; // Thay bằng mã bí mật sandbox của bạn
const vnp_Url = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
const vnp_ReturnUrl = "https://baf0-42-113-220-28.ngrok-free.app/api/vnpay_return"; // Thay bằng URL ngrok của bạn

// Hàm sắp xếp object theo thứ tự alphabet
function sortObject(obj) {
  const sorted = {};
  const keys = Object.keys(obj).sort();
  for (const key of keys) {
    if (key !== "vnp_SecureHash" && key !== "vnp_SecureHashType") {
      sorted[key] = obj[key];
    }
  }
  return sorted;
}

// Hàm tạo URL thanh toán
const createVnpayPaymentUrl = (
  req,
  amount,
  orderId,
  bankCode = "",
  orderInfo = "Thanh_toan_ve_xem_phim",
  orderType = "250000",
  locale = "vn"
) => {
  // Kiểm tra số tiền
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error("Số tiền phải là số nguyên dương!");
  }
  const vnp_Amount = Math.floor(amount) * 100; // Nhân với 100 theo yêu cầu VNPay

  // Lấy địa chỉ IP
  const ipAddr =
    req.headers["x-forwarded-for"]?.split(",")[0] ||
    req.connection?.remoteAddress ||
    req.socket?.remoteAddress ||
    req.connection?.socket?.remoteAddress ||
    "127.0.0.1";

  // Tạo thời gian giao dịch
  const createDate = moment().tz("Asia/Ho_Chi_Minh").format("YYYYMMDDHHmmss");
  if (!orderId) {
    orderId = `payment_${moment().tz("Asia/Ho_Chi_Minh").format("YYYYMMDDHHmmss")}`;
  }

  // Tạo object chứa các tham số
  let vnp_Params = {
    vnp_Version: "2.1.0",
    vnp_Command: "pay",
    vnp_TmnCode,
    vnp_Amount,
    vnp_CurrCode: "VND",
    vnp_TxnRef: orderId,
    vnp_OrderInfo: orderInfo,
    vnp_OrderType: orderType,
    vnp_Locale: locale,
    vnp_ReturnUrl,
    vnp_IpAddr: ipAddr,
    vnp_CreateDate: createDate,
    vnp_ExpireDate: moment().tz("Asia/Ho_Chi_Minh").add(15, "minutes").format("YYYYMMDDHHmmss"),
  };

  // Thêm bankCode nếu có
  if (bankCode && bankCode !== "") {
    vnp_Params["vnp_BankCode"] = bankCode;
  }

  // Sắp xếp tham số theo thứ tự alphabet
  vnp_Params = sortObject(vnp_Params);

  // Log để debug
  console.log("VNPay Parameters before stringify:", vnp_Params);

  // Tạo chuỗi ký (signData) không mã hóa
  const signData = querystring.stringify(vnp_Params, { encode: false });
  console.log("Sign Data string (before hashing):", signData);

  // Tạo chữ ký (vnp_SecureHash)
  const hmac = crypto.createHmac("sha512", vnp_HashSecret);
  const vnp_SecureHash = hmac.update(Buffer.from(signData, "utf-8")).digest("hex");

  // Thêm chữ ký vào tham số
  vnp_Params["vnp_SecureHash"] = vnp_SecureHash;

  // Tạo URL cuối cùng (mã hóa các giá trị trong URL)
  const finalUrl = vnp_Url + "?" + querystring.stringify(vnp_Params);
  console.log("Final VNPay URL:", finalUrl);

  return finalUrl;
};

module.exports = { createVnpayPaymentUrl };