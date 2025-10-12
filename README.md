# 🎬 Website Đặt Vé Xem Phim Beta Cinemas

> Dự án full-stack mô phỏng hệ thống đặt vé xem phim trực tuyến.  
> Cho phép người dùng xem phim, chọn ghế, đặt vé và thanh toán — đồng thời hỗ trợ **cập nhật trạng thái ghế theo thời gian thực** bằng **Socket.IO**.

---

## 🧠 Mục tiêu dự án
- Xây dựng website đặt vé xem phim với trải nghiệm người dùng thân thiện, trực quan.
- Áp dụng **kiến trúc client–server**, **RESTful API** và **Socket.IO** trong thực tế.
- Thực hành kỹ năng full-stack (ReactJS + NodeJS + MySQL).

---

## 🧩 Công nghệ sử dụng

| Thành phần | Công nghệ |
|-------------|------------|
| **Frontend** | ReactJS, Axios, React Router, CSS |
| **Backend** | NodeJS, Express, Socket.IO |
| **Database** | MySQL |
| **Authentication** | JWT |
| **Real-time** | Socket.IO (trạng thái ghế theo thời gian thực) |
| **Triển khai (Deployment)** | Heroku / Render / Vercel |

---

## 🚀 Chức năng chính

### 👤 Người dùng
- Đăng ký, đăng nhập, cập nhật thông tin cá nhân  
- Xem danh sách phim, lịch chiếu, chi tiết phim  
- Chọn ghế, đặt vé, thanh toán trực tuyến  
- Cập nhật **trạng thái ghế theo thời gian thực** (Socket.IO)  
- Xem và hủy lịch sử vé  
- Sử dụng voucher, điểm thành viên để giảm giá

### 🧑‍💻 Quản trị viên (Admin)
- Quản lý phim, lịch chiếu, phòng chiếu  
- Quản lý tài khoản người dùng  
- Quản lý vé, yêu cầu hủy, thống kê doanh thu  

---

## ⚙️ Cách chạy dự án

```bash
# 1️⃣ Clone repo
git clone https://github.com/maianhtu03/web-dat-ve-xem-phim.git
cd web_beta

# 2️⃣ Cài đặt các thư viện
npm install

# 3️⃣ Chạy ứng dụng
npm start
