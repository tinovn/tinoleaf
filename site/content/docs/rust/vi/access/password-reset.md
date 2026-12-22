---
title: Quên mật khẩu và đặt lại mật khẩu
navTitle: Quên mật khẩu
description: Bật "Quên mật khẩu?" trên trang đăng nhập của Tinoleaf Rust. Link dùng một lần gửi qua email, không lộ email nào có tài khoản, có giới hạn lượt, đăng xuất các phiên cũ và không tự đăng nhập.
order: 94
---

Khi panel bật tính năng này, trang đăng nhập có thêm liên kết "Quên mật khẩu?". Người dùng nhập email và nhận một link dùng một lần. Mở link, họ đặt mật khẩu mới rồi đăng nhập lại như thường, nên tài khoản đã bật xác thực hai bước vẫn phải nhập mã. Tính năng mặc định tắt: khi tắt, hai endpoint trả `404` và trang đăng nhập không có liên kết.

## Bật quên mật khẩu {#bat-quen-mat-khau}

Shop dựng cấu hình trong module `admin`:

{{snippet:shop-password-reset}}

Rồi gắn vào panel. Bản demo công khai của Shop không bật, vì không ai nhận được thư:

```rust check="password_reset,PasswordReset,ttl_minutes,min_password_length,base_url"
Panel::make("admin").password_reset(
    PasswordReset::make()
        .ttl_minutes(30)
        .min_password_length(14)
        .base_url("https://quantri.example.vn"),
)
```

- **`.ttl_minutes(n)`:** link dùng được bao lâu, từ 15 đến 120 phút, mặc định 60.
- **`.min_password_length(n)`:** độ dài tối thiểu của mật khẩu mới, từ 8 đến 128 ký tự. Không đặt thì lấy `password_min_length` của trang hồ sơ, không có hồ sơ thì 12. Không được nhỏ hơn của hồ sơ.
- **`.base_url(url)`:** địa chỉ gốc của link trong thư, URL tuyệt đối `http://` hoặc `https://` không có query hay `#`. Không đặt thì lấy `APP_URL`. Link **không bao giờ** dựng từ header `Host` hay `X-Forwarded-Host` của yêu cầu, nên kẻ gian không thể giả header để link trong thư trỏ về máy của họ.
- **`.send_using(...)`:** tự gửi link thay cho thư mặc định (xem dưới).

Kiểu người dùng phải derive `Authenticatable` trên một model, như `model::Users` của framework: người dùng được tìm theo cột email. Lúc khởi động, Tinoleaf từ chối cấu hình ngoài khoảng, `APP_KEY` đã đặt mà ngắn hơn 32 ký tự, và resource, trang hay cluster có slug `forgot-password` hoặc `reset-password`. Thiếu hẳn `APP_KEY` thì ứng dụng vẫn khởi động để `key:generate` chạy được trên bản cài mới; tới khi có khoá, hai endpoint trả `500` với mọi email.

## Thư gửi link {#thu-gui-link}

Thư mặc định là chữ thuần theo ngôn ngữ của panel, gửi nền qua mailer mặc định của ứng dụng (`MAIL_MAILER`), nên yêu cầu không phải chờ nhà cung cấp. Thư đi tới email đang lưu của tài khoản, không phải email như người dùng gõ. Ở máy phát triển, `MAIL_MAILER=log` ghi cả thư vào nhật ký.

Muốn gửi bằng mẫu thư hay kênh riêng thì dùng `send_using`. Hàm nhận người dùng và link tuyệt đối:

```rust check="PasswordReset,send_using"
PasswordReset::make().send_using(|user: User, url: String| async move {
    mail::to(Address::new(user.email.clone())).send_background(
        Message::new()
            .subject("Đặt lại mật khẩu")
            .text(format!("Chào {}, mở link sau để đặt mật khẩu mới: {url}", user.name)),
    )
})
```

Hàm trả lỗi thì Tinoleaf xoá token, ghi lỗi vào nhật ký và vẫn trả cùng câu `200`. Hãy giữ hàm thật nhanh (đẩy việc gửi vào hàng đợi): gửi chậm làm email có tài khoản trả lời chậm hơn email không có.

## Luồng và bảo vệ {#luong-va-bao-ve}

- **Trang:** `{path}/forgot-password` nhận email. `{path}/reset-password?token=…&email=…` đọc token vào bộ nhớ rồi xoá ngay khỏi thanh địa chỉ để token không nằm trong lịch sử duyệt web.
- **Không lộ tài khoản:** `POST {path}/_forgot-password` trả cùng một câu `200` cho mọi email: không có tài khoản, bị khoá, không được vào panel, vừa xin link trong 60 giây trước, gửi được hay gửi lỗi.
- **Giới hạn lượt:** xin link 10 lần mỗi 15 phút theo IP và 3 lần mỗi 15 phút theo email; đặt lại 5 lần mỗi 15 phút theo IP và theo email. Hết lượt trả `429` kèm `Retry-After`.
- **Token:** 32 byte ngẫu nhiên. Cache mặc định của ứng dụng chỉ giữ bản băm HMAC-SHA256 bằng `APP_KEY` dưới khoá `tinoleaf:pwd_reset:{panel_id}:{user_id}`, không bao giờ giữ token dạng rõ. Link mới thay link cũ của cùng người dùng.
- **Đặt lại:** `POST {path}/_reset-password` so token theo thời gian hằng định và kiểm lại `access` cùng `login_guard`, nên tài khoản bị khoá trong lúc chờ thì link hết hiệu lực. Mọi lỗi của link (sai, hết hạn, đã dùng, của email hay panel khác) đều trả một lỗi `422` duy nhất trên trường `token`.
- **Sau khi đặt lại:** token bị xoá (dùng đúng một lần), mật khẩu mới được băm bằng bộ băm của framework, `remember_token` được đổi, mọi phiên và cookie ghi nhớ cũ của người dùng hết hiệu lực ở mọi driver phiên. Tinoleaf **không** tự đăng nhập: trang chuyển về đăng nhập.

> [!WARNING]
> Token và bộ đếm nằm trong cache mặc định. Khi chạy nhiều tiến trình hoặc nhiều máy, dùng cache dùng chung (`CACHE_STORE=database` hoặc `redis`); cache trong bộ nhớ làm mất link khi khởi động lại và mỗi tiến trình đếm riêng.

Chi tiết từng bước và mã lỗi ở `schema/v1/http-contract.md` §4.

:::cards
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Luồng `_login`, bộ đếm theo IP và theo tài khoản, lệnh `make:tinoleaf-user`.
- access/profile-and-two-factor | Hồ sơ và xác thực hai bước | Đổi mật khẩu khi đang đăng nhập và độ dài tối thiểu dùng chung với trang đặt lại.
- production | Triển khai production | `APP_URL`, `trust_proxies` và cache dùng chung trên máy chủ.
:::
