---
title: Đăng nhập và giới hạn thử
navTitle: Đăng nhập và giới hạn thử
description: Thứ tự xử lý đăng nhập dựng sẵn của Tinoleaf Rust, ba tầng giới hạn thử nguyên tử, phản hồi 422 đồng nhất, xoay mã phiên và lệnh make:tinoleaf-user.
order: 91
---

Tinoleaf tích hợp sẵn màn hình đăng nhập (vẽ trực tiếp từ `data-boot` trong khung HTML mà không cần mở `_schema` cho khách), kết nối với hai endpoint `POST {path}/_login` và `POST {path}/_logout`.

## Sáu bước thực thi của `_login` {#thu-tu-login}

`POST {path}/_login` kiểm tra thông tin đăng nhập theo đúng sáu bước chặt chẽ:

1. **Cắt khoảng trắng email:** bỏ khoảng trắng hai đầu; truy vấn tìm người dùng giữ nguyên hoa/thường như nhập, còn khoá bộ đếm chuyển về chữ thường. (Thiếu email hoặc mật khẩu sẽ trả `422` theo trường mà không trừ lượt thử.)
2. **Lấy lượt nguyên tử trên ba bộ đếm trước khi băm mật khẩu:** Tinoleaf gọi `laravel::rate_limit::attempt` **trước** bước kiểm mật khẩu để các request song song không lọt qua:
   - **Theo IP:** `20` lần / `15` phút (địa chỉ IPv6 gom theo dải `/64`). `Panel::login_ip_limit(n)` đổi con số `20`.
   - **Theo email và IP kết hợp:** `5` lần / `15` phút—giống bộ khởi tạo của Laravel, giúp kẻ lạ chỉ biết email quản trị viên không dễ khoá tài khoản đó từ IP khác.
   - **Theo email trên mọi IP:** `50` lần / `60` phút nhằm chặn dò mật khẩu rải qua nhiều IP.
   - Trình duyệt mà tài khoản này từng đăng nhập được thì đếm riêng, không tính theo email: xem [Trình duyệt quen](#trinh-duyet-quen).
   Hết lượt ở bất kỳ bộ đếm nào sẽ trả ngay `429` kèm header `Retry-After` mà không kiểm mật khẩu.
3. **Kiểm mật khẩu không giữ phiên:** gọi `Auth::validate` để xác thực mật khẩu mà chưa mở phiên.
4. **Kiểm cổng panel:** chạy `access(user)` và `login_guard(user)`.
5. **Trả cùng một lỗi `422` cho mọi lý do từ chối:** sai email, sai mật khẩu hay bị chặn bởi `access`/`login_guard` đều trả chung một thông báo `422` và **không** gọi `logout()`—tránh làm mất phiên đang đăng nhập sẵn ở khu cửa hàng của cùng trình duyệt.
6. **Xoay mã phiên khi thành công:** đổi ID phiên mới, chỉ gắn cookie ghi nhớ khi `remember: true`, xoá hai bộ đếm gắn với email và trả `204`.

> [!WARNING]
> Bộ đếm đăng nhập lưu trong cache mặc định của ứng dụng. Khi chạy sau reverse proxy, bắt buộc cấu hình `trust_proxies` để mọi khách không bị gom chung vào IP `127.0.0.1`, đồng thời dùng cache dùng chung (`database` hoặc `redis`) khi chạy nhiều tiến trình.

## Trình duyệt quen {#trinh-duyet-quen}

Trần theo tài khoản chặn được dò mật khẩu, nhưng nếu chỉ có vậy thì ai biết email cũng dùng hết lượt được và khoá chủ tài khoản: đồng nghiệp chung địa chỉ văn phòng chỉ cần gõ sai năm lần. Vì vậy mỗi lần đăng nhập xong, trình duyệt nhận cookie `tinoleaf_{panel}_known`, và những lần thử sau từ trình duyệt đó có bộ đếm riêng.

| | Trình duyệt tài khoản từng đăng nhập được | Trình duyệt khác |
| --- | --- | --- |
| Mật khẩu sai | `10` lần / `15` phút, cho trình duyệt và tài khoản này | `5` lần / `15` phút theo email và IP, `50` lần / `60` phút theo email |
| Mã sai | `10` lần / `15` phút, cho trình duyệt và tài khoản này | `5` lần / `5` phút theo tài khoản |
| Trần theo IP | Áp dụng | Áp dụng |

- **Cookie không đăng nhập cho ai.** Nó chỉ chọn bộ đếm. Đăng xuất không xoá nó.
- **Cookie không để lộ tài khoản.** Chỉ có khi đăng nhập xong, không bao giờ kèm lời từ chối hay lúc còn chờ mã; nội dung được mã hoá, có `HttpOnly` và `SameSite=Lax`.
- **Giữ năm tài khoản gần nhất trong 180 ngày.** Tài khoản thứ sáu thay tài khoản cũ nhất.
- **Đừng đưa nó vào `EncryptCookies::except`.** Khi đó ai cũng viết được cookie này và thoát trần theo tài khoản.

Có ở bản Rust. Go và PHP tính mọi trình duyệt theo tài khoản.

## Tạo quản trị viên bằng `make:tinoleaf-user` {#tao-quan-tri-vien}

Khi model `User` khớp bộ khởi tạo, `tinoleaf:install` sinh sẵn `src/console/make_tinoleaf_user.rs`:

```sh
cargo run -- make:tinoleaf-user
```

Lệnh tự cắt khoảng trắng email, yêu cầu có ký tự `@`, bắt buộc mật khẩu dài ít nhất 12 ký tự, gắn `is_admin: true` cùng `email_verified_at: laravel::now()` và lưu mật khẩu đã băm.

## Kiểm đăng nhập bằng dịch vụ khác {#sign-in-provider}

Khi tài khoản nằm ở nơi khác, như danh bạ công ty hay một hệ thống cũ, truyền một `SignInProvider<U>` vào `Panel::sign_in`. Nó trả lời thay cho mật khẩu đã băm trong cơ sở dữ liệu, các phần còn lại vẫn do Tinoleaf giữ. Chỉ có ở bản Rust, từ `0.4`.

```rust check="Panel,SignInProvider,SignIn,SignInRequest,Password,sign_in,login_ip_limit,password,two_factor,signed_out,TwoFactor,Refused"
struct Directory;

impl SignInProvider<User> for Directory {
    async fn password(&self, email: &str, password: &Password, request: &SignInRequest) -> laravel::Result<SignIn<User>> {
        match directory::check(email, password.as_str()).await? {
            Answer::Token(token) => {
                request.session()?.put("directory.token", &token);
                Ok(SignIn::User(User::from_directory(email).await?))
            }
            Answer::NeedsCode(ticket) => Ok(SignIn::TwoFactor(json!({ "ticket": ticket }))),
            Answer::Locked => Ok(SignIn::Refused(Some("Tài khoản này đang bị khoá.".to_owned()))),
            Answer::Wrong => Ok(SignIn::Refused(None)),
        }
    }
}

Panel::make("admin")
    .access(AdminPolicy::view_panel)
    .sign_in(Directory)
    .login_ip_limit(60)
```

| Phương thức | Chạy khi nào | Mặc định |
| --- | --- | --- |
| `password(email, password, request)` | Sau khi lấy lượt ở bước 2 | Bắt buộc viết |
| `two_factor(pending, code, request)` | Khi người dùng gõ mã sau `SignIn::TwoFactor(pending)`, trong 5 phút kể từ bước mật khẩu | Từ chối mọi mã |
| `signed_out(user, request)` | Khi đăng xuất, lúc phiên còn dữ liệu | Không làm gì |

- **Câu trả lời:** `SignIn::User(user)` cho vào; `SignIn::TwoFactor(pending)` hỏi mã và giữ `pending` trong phiên; `SignIn::Refused(None)` hiện câu báo lỗi thường dùng, `Refused(Some(text))` hiện câu của bạn.
- **Provider không bỏ qua được:** giới hạn số lần thử, mã phiên mới, `access` và `login_guard`. Người bị khoá vẫn không vào được dù provider đồng ý.
- **Phiên và cookie:** dữ liệu ghi vào `request.session()` còn nguyên sau khi đổi mã phiên. `request.with_cookie(..)` và `request.without_cookie(..)` thêm cookie vào câu trả lời. Khi bị từ chối hoặc lỗi, phần đã ghi vào phiên được hoàn lại và không gửi cookie.
- **Ghi nhớ đăng nhập** bị ẩn và bỏ qua, vì cookie đó cho người dùng vào lại mà không hỏi provider. Cookie ghi nhớ đã cấp trước khi gắn provider vẫn dùng được: khi chuyển sang, hãy đổi `remember_token` của mọi người dùng.
- **Lỗi:** `Err` trả `500` và câu lỗi vào nhật ký, nên không đưa mật khẩu, mã hay `pending` vào đó. Lỗi trong `signed_out` chỉ ghi nhật ký, người dùng vẫn được đăng xuất.
- **Không dùng cùng `Profile::two_factor(..)`** ở bất kỳ panel nào có cùng kiểu người dùng: ứng dụng không khởi động, vì đăng nhập qua provider sẽ bỏ qua mã đó. Một panel khác cùng kiểu người dùng mà không gắn provider thì vẫn nhận mật khẩu trong cơ sở dữ liệu.

> [!NOTE]
> `login_ip_limit` cũng là trần theo địa chỉ của bước nhập mã. Trước `0.4` trần đó là `5` lần / `5` phút, nên sáu người chung một địa chỉ văn phòng có thể chặn nhau. Trần `5` mã / `5` phút theo tài khoản vẫn giữ với trình duyệt mà tài khoản chưa từng đăng nhập.

:::cards
- access/password-reset | Quên mật khẩu | Link đặt lại mật khẩu dùng một lần qua email, không lộ email nào có tài khoản, có giới hạn lượt.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Xem chi tiết CSP, header chống nhúng khung và cơ chế CSRF của panel.
- production | Triển khai production | Cấu hình `trust_proxies` và `CACHE_STORE` dùng chung trên máy chủ.
:::
