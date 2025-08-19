const moment = require('moment');
const crypto = require('crypto');
const sortKeysRecursive = require('sort-keys-recursive');
const queryString = require('query-string');

/**
 * Định dạng ngày giờ theo yêu cầu của VNPAY (YYYYMMDDHHmmss).
 * @param {Date} dateObj Đối tượng Date cần định dạng.
 * @returns {string} Chuỗi ngày giờ đã định dạng.
 */
exports.formatDate = (dateObj) => {
    return moment(dateObj).format('YYYYMMDDHHmmss');
};

/**
 * Tạo SecureHash cho yêu cầu VNPAY.
 * @param {Object} vnp_Params Các tham số VNPAY (vd: vnp_TxnRef, vnp_Amount, ...).
 * @param {string} hashSecret Chuỗi bí mật Hash Secret của Merchant.
 * @returns {string} Chuỗi SecureHash được tạo ra.
 */
exports.createVnpayHash = (vnp_Params, hashSecret) => {
    // Sắp xếp các tham số theo thứ tự alphabet của khóa (key)
    const sortedParams = sortKeysRecursive(vnp_Params);

    // Xây dựng chuỗi rawData để hash
    let hashData = '';
    for (const key in sortedParams) {
        if (sortedParams.hasOwnProperty(key)) {
            const value = sortedParams[key];
            // Chỉ lấy các tham số có tiền tố 'vnp_'
            if (key.startsWith('vnp_')) {
                // Mã hóa từng giá trị để đảm bảo URL an toàn
                hashData += `${key}=${encodeURIComponent(value)}&`;
            }
        }
    }
    // Xóa ký tự '&' cuối cùng
    hashData = hashData.slice(0, -1);

    // Tạo HMAC SHA512 hash
    const secureHash = crypto.createHmac('sha512', hashSecret)
                            .update(hashData)
                            .digest('hex');

    return secureHash;
};

/**
 * Kiểm tra tính hợp lệ của SecureHash nhận được từ VNPAY.
 * @param {Object} vnp_Params Các tham số VNPAY nhận được từ request (đã bao gồm vnp_SecureHash).
 * @param {string} hashSecret Chuỗi bí mật Hash Secret của Merchant.
 * @returns {boolean} True nếu SecureHash hợp lệ, ngược lại là False.
 */
exports.verifyVnpayHash = (vnp_Params, hashSecret) => {
    // Lưu lại hash nhận được để so sánh
    const receivedHash = vnp_Params['vnp_SecureHash'];

    // Xóa các trường hash để tạo lại hash so sánh
    let paramsToVerify = { ...vnp_Params };
    delete paramsToVerify['vnp_SecureHash'];
    delete paramsToVerify['vnp_SecureHashType']; 

    // Tạo lại hash từ các tham số còn lại
    const calculatedHash = exports.createVnpayHash(paramsToVerify, hashSecret);

    // So sánh hash tạo ra với hash nhận được
    return calculatedHash === receivedHash;
};
