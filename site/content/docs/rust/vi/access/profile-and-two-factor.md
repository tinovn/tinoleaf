---
title: Hồ sơ, xác thực hai bước và khu nhân viên
navTitle: Hồ sơ và xác thực hai bước
description: Bật trang hồ sơ của Tinoleaf Rust để đổi mật khẩu, bật xác thực hai bước bằng ứng dụng, xem và đăng xuất các phiên đăng nhập, cùng khung khu nhân viên có vai trò trong menu tài khoản.
order: 93
---

Trang hồ sơ ở `{path}/profile`, mở từ menu tài khoản. Người dùng tự đổi mật khẩu, bật xác thực hai bước bằng ứng dụng trên điện thoại và đăng xuất các thiết bị khác. Mọi thao tác làm yếu hoặc đặt lại bảo mật tài khoản đều hỏi lại mật khẩu hiện tại.

## Bật trang hồ sơ {#bat-trang-ho-so}

{{snippet:shop-profile}}

- **`Panel::profile(Profile::new())`:** bật trang hồ sơ với phần đổi mật khẩu. Kiểu người dùng phải là model có khoá chính là auth id, như `model::Users` của framework.
- **`.password_min_length(n)`:** độ dài tối thiểu của mật khẩu mới, từ 8 đến 128 ký tự, mặc định 12. Mật khẩu dài quá 72 byte bị từ chối (chữ có dấu tính 2 đến 3 byte).
- **`.two_factor(issuer)`:** bật xác thực hai bước; `issuer` là tên hiện trong ứng dụng xác thực, 1 đến 60 ký tự, không có dấu `:`.
- **`.sessions()`:** liệt kê các phiên đăng nhập. Chỉ hiện khi ứng dụng lưu phiên trong cơ sở dữ liệu (`SESSION_DRIVER=database`).

Lúc khởi động, Tinoleaf từ chối cấu hình sai (độ dài ngoài khoảng, `issuer` rỗng) và từ chối resource có slug `profile` khi panel có trang hồ sơ.

## Đổi mật khẩu {#doi-mat-khau}

`POST {path}/_profile/password` nhận mật khẩu hiện tại, mật khẩu mới và mật khẩu nhập lại. Sai mật khẩu hiện tại quá 5 lần trong 15 phút thì trả `429`. Đổi xong, phiên đang dùng nhận mã mới; các phiên khác và cookie ghi nhớ của người dùng bị đăng xuất. Người quên mật khẩu tự đặt lại từ trang đăng nhập khi panel bật quên mật khẩu (trang "Quên mật khẩu"); độ dài tối thiểu ở đó không thấp hơn ở đây.

## Xác thực hai bước {#xac-thuc-hai-buoc}

Tạo bảng lưu bằng một migration:

```rust check="create_table"
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::two_factor::create_table(tx).await
}
```

Khoá bí mật được mã hoá bằng `APP_KEY`, hoặc bằng bộ mã hoá riêng của ứng dụng (xem phần dưới); 8 mã khôi phục chỉ lưu bản băm.

- **Bật:** người dùng nhập mật khẩu, quét mã QR (máy chủ tự vẽ, không gọi dịch vụ bên ngoài) hoặc gõ khoá vào ứng dụng, nhập mã 6 số đầu tiên rồi lưu 8 mã khôi phục. Mã khôi phục chỉ hiện một lần.
- **Đăng nhập:** khi tài khoản đã bật, `_login` trả `200 {"two_factor_required": true}` thay cho `204` và chờ mã trong 5 phút. `POST {path}/_login/2fa` nhận mã 6 số (mỗi bước thời gian dùng một lần) hoặc một mã khôi phục (mỗi mã dùng một lần). Sai 5 lần theo tài khoản hoặc theo IP thì trả `429` và phải đăng nhập lại từ đầu.
- **Nhiều panel:** một phiên dùng chung cho mọi panel, nên khi một panel bật xác thực hai bước thì mọi panel cùng kiểu người dùng đều hỏi mã.
- **Mất điện thoại:** đăng nhập bằng một mã khôi phục. Mất cả mã khôi phục thì người quản trị máy chủ tắt giúp bằng `tinoleaf:reset-2fa <email hoặc id>`.

Trang hồ sơ hiện ứng dụng đã liên kết hay chưa và số mã khôi phục còn lại; nút "Tạo lại mã khôi phục" thay cả 8 mã.

## Mã hoá khoá bí mật bằng khoá riêng {#ma-hoa-khoa-bi-mat}

Mặc định khoá bí mật TOTP của mỗi người dùng được mã hoá bằng `APP_KEY`. Ứng dụng muốn giữ khoá bí mật bằng khoá riêng, KMS hoặc Vault thì đăng ký một `TotpSecretCipher` một lần trên service provider. Bộ mã hoá áp dụng cho mọi panel, vì mỗi người dùng chỉ có một khoá bí mật dù đăng nhập vào panel nào:

```rust check="TotpSecretCipher,CipherFuture,encrypt,decrypt,TinoleafServiceProvider,totp_cipher,panel"
struct VaultCipher;

impl TotpSecretCipher for VaultCipher {
    fn encrypt<'a>(&'a self, user_id: &'a str, secret: &'a str) -> CipherFuture<'a> {
        Box::pin(async move { vault::seal("totp", user_id, secret).await })
    }

    fn decrypt<'a>(&'a self, user_id: &'a str, stored: &'a str) -> CipherFuture<'a> {
        Box::pin(async move { vault::open("totp", user_id, stored).await })
    }
}

providers.add(
    TinoleafServiceProvider::<tinoleaf_react::React>::new()
        .totp_cipher(VaultCipher)
        .panel(crate::admin::panel),
);
```

- **Khi nào chạy:** `encrypt` khi người dùng cài xác thực hai bước, trước khi lưu bất cứ thứ gì; `decrypt` mỗi lần kiểm mã (đăng nhập, xác nhận lúc cài, xác thực lại). `user_id` là auth id của người dùng dạng chữ: gắn giá trị lưu với nó (làm dữ liệu kèm khi mã hoá chẳng hạn) để bản ghi chép sang người khác không mở được.
- **Lỗi là từ chối:** một trong hai hàm trả lỗi thì yêu cầu đó trả `500`. Lúc cài thì không lưu gì, lúc đăng nhập thì mã bị từ chối và bước thời gian chưa bị dùng. Tinoleaf không bao giờ quay về `APP_KEY` hay khoá bí mật dạng thô, từ chối bộ mã hoá trả lại chính khoá bí mật, và từ chối khoá giải mã ra ngắn hơn 128 bit.
- **Không đăng ký bộ mã hoá:** không có gì thay đổi. Khoá bí mật vẫn dùng `APP_KEY`, không cần chuyển dữ liệu.
- **Thêm bộ mã hoá về sau:** các bản ghi cũ vẫn mã hoá bằng `APP_KEY`. Bộ mã hoá mới phải mở được cả chúng (ví dụ gọi `laravel::crypt::decrypt_string` cho giá trị không có tiền tố của nó), nếu không thì những người dùng đó phải bật lại xác thực hai bước sau `tinoleaf:reset-2fa`.

## Xác thực lại trước thao tác nhạy cảm {#xac-thuc-lai}

Trước một thao tác nhạy cảm (chi tiền, hoàn tiền, đổi tài khoản ngân hàng), hỏi người dùng đang đăng nhập một mã mới trong ứng dụng xác thực rồi kiểm bằng `tinoleaf::two_factor::verify_totp`:

```rust check="verify_totp,TotpVerification,Verified,Locked,HeaderAction,with_input,TextInput,make_untyped,field,can_run,handle,ActionOutcome"
#[laravel::input]
#[validate(authenticated)]
pub struct ApproveInput {
    #[validate(required)]
    pub code: String,
}

HeaderAction::<User>::with_input::<ApproveInput>("approve-payouts", "Duyệt chi")
    .field(TextInput::make_untyped("code").label("Mã xác thực").required())
    .can_run(|user| user.is_admin)
    .handle(|ctx, input: ApproveInput| async move {
        match tinoleaf::two_factor::verify_totp(&*ctx.user, &input.code).await? {
            TotpVerification::Verified => {}
            TotpVerification::Locked => invalid!(code => "Nhập sai quá nhiều lần. Thử lại sau 5 phút."),
            _ => invalid!(code => "Mã xác thực không đúng hoặc đã được dùng."),
        }
        // ... duyệt các khoản chi
        Ok(ActionOutcome::success("Đã duyệt chi"))
    })
```

| Kết quả | Ý nghĩa |
|---|---|
| `Verified` | Mã đúng; bước thời gian của mã đã được dùng. |
| `Invalid` | Mã sai, sai dạng, không đủ 6 số (không nhận mã khôi phục ở đây), hoặc đã dùng rồi. |
| `Locked` | Đã thử quá nhiều mã cho tài khoản này hoặc từ địa chỉ IP này trong 5 phút qua. |
| `NotEnrolled` | Người dùng chưa bật xác thực hai bước; ứng dụng tự quyết có chặn thao tác hay không. |

- **Chung trạng thái với đăng nhập:** bước thời gian đã dùng khi xác thực lại thì bị từ chối lúc đăng nhập, và ngược lại. Mã thử khi xác thực lại tính chung giới hạn với `_login/2fa` của panel (5 lần theo tài khoản và theo IP trong 5 phút): nhập sai khi xác thực lại cũng khoá bước đăng nhập, nhập sai lúc đăng nhập cũng khoá xác thực lại. Mã đúng xoá bộ đếm của tài khoản.
- **Chỉ trong yêu cầu của panel:** gọi trong handler của action, trong `create`, `update`, `delete` của resource hoặc `before_reorder`. Giới hạn thuộc về panel đó và địa chỉ IP của yêu cầu đó (ngữ cảnh yêu cầu ở trang Custom actions). Gọi ở nơi khác (lệnh console, job trong hàng đợi, task tách riêng) thì trả lỗi.
- **Chỉ cho người đang đăng nhập:** `verify_totp` kiểm mã của chính người đăng nhập trong yêu cầu đó; tài khoản khác thì báo lỗi, nên quản trị viên này không dùng hay khoá được mã của quản trị viên khác. Duyệt hai người thì mỗi người tự xác nhận bằng mã của mình trong yêu cầu của mình.
- **Lỗi không phải câu trả lời:** cơ sở dữ liệu hay cache lỗi, hoặc `TotpSecretCipher` lỗi, thì trả `Err`; coi như chưa xác thực. Khoá bí mật không bao giờ ra khỏi Tinoleaf.
- **Giao dịch:** action và hàm ghi của resource chạy trong một giao dịch cơ sở dữ liệu, handler lỗi thì giao dịch bị huỷ. Bộ đếm mã đã thử nằm trong cache: với `CACHE_STORE=database` bộ đếm cũng bị huỷ theo, nên `verify_totp` từ chối store này bên trong giao dịch và trả lỗi (dùng `redis`, hoặc `memory` khi chỉ chạy một tiến trình). Bước thời gian của mã đúng được đánh dấu đã dùng lại khi yêu cầu kết thúc, nên mã vẫn tính là đã dùng dù giao dịch bị huỷ.

## Phiên đăng nhập {#phien-dang-nhap}

Bảng phiên hiện thiết bị (trình duyệt và hệ điều hành), IP và lần hoạt động cuối của từng phiên, đánh dấu phiên hiện tại. Máy chủ không bao giờ gửi mã phiên ra ngoài. Nút "Đăng xuất các phiên khác" hỏi mật khẩu rồi đăng xuất mọi phiên và cookie ghi nhớ khác của người dùng.

## Khu nhân viên {#khu-nhan-vien}

```rust check="staff_area,environment_label,user_roles"
Panel::make("admin")
    .staff_area()
    .environment_label("Sản xuất")
    .user_roles(|user: &User| role_label(&user.role).map(str::to_owned))
```

- **`staff_area()`:** khung khu nhân viên, có huy hiệu "Nhân viên" trên thanh trên và trang đăng nhập.
- **`hide_staff_badge()`:** bỏ huy hiệu trên thanh trên; khung khu nhân viên và huy hiệu ở trang đăng nhập vẫn giữ.
- **`environment_label(..)`:** nhãn môi trường trên thanh trên (hoặc trong menu tài khoản khi bật `.compact_topbar()`, đồng thời giữ ở chân ngăn kéo dưới `768 px`), 1 đến 40 ký tự, như "Sản xuất" hoặc "Thử nghiệm".
- **`user_roles(..)`:** vai trò hiện trong menu tài khoản; trả `None` thì không hiện.

## Ví dụ Shop: bảng Nhân viên {#vi-du-shop}

Bảng Nhân viên của Shop chỉ chủ cửa hàng xem được. Thao tác "Khoá tài khoản" bắt buộc ghi lý do:

{{snippet:staff-lock-action}}

- `login_guard` của Shop từ chối tài khoản có `locked_at`, và Tinoleaf hỏi `login_guard` ở mọi request, nên phiên đang mở bị chặn ngay.
- Khoá xong, Shop xoá các phiên của tài khoản đó, nên mở khoá cũng không làm sống lại phiên cũ.
- `can_run` không cho ai tự khoá chính mình.

Demo công khai dùng chung tài khoản cho mọi khách. Shop bật trang hồ sơ cho cả hai panel (`/admin` và `/warehouse`), trừ khi đặt `DEMO_LOGINS` hoặc `WAREHOUSE_DEMO_LOGINS`: khi đó không có trang hồ sơ và nút khoá bị tắt: một khách đổi mật khẩu hay bật mã thì khách sau không vào được.
