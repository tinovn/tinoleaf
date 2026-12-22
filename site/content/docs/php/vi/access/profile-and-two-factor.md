---
title: Hồ sơ, xác thực hai bước và khu nhân viên
navTitle: Hồ sơ và xác thực hai bước
description: Bật trang hồ sơ trong Tinoleaf PHP để đổi mật khẩu, bật xác thực hai bước TOTP, mã hoá khoá bằng TotpSecretCipher, gọi Tinoleaf::verifyTotp và quản lý phiên.
order: 93
---

Trang hồ sơ ở `{path}/profile`, mở từ menu tài khoản. Người dùng tự đổi mật khẩu, bật xác thực hai bước bằng ứng dụng TOTP trên điện thoại và đăng xuất các thiết bị khác. Mọi thao tác làm yếu hoặc đặt lại bảo mật đều hỏi lại mật khẩu hiện tại.

## Bật trang hồ sơ {#bat-trang-ho-so}

{{php-snippet:shop-profile}}

- **`->profile(Profile::make())`:** bật trang hồ sơ với mục đổi mật khẩu.
- **`->passwordMinLength(int $n)`:** độ dài tối thiểu của mật khẩu mới (`8..128`, mặc định `12`; chặn mật khẩu vượt quá 72 byte bcrypt).
- **`->twoFactor(string $issuer)`:** bật xác thực hai bước; `$issuer` dài `1..60` ký tự, không chứa `:`.
- **`->sessions()`:** liệt kê và thu hồi các phiên đăng nhập khác (yêu cầu `SESSION_DRIVER=database`).

`Panel::check()` từ chối cấu hình ngoài khoảng và từ chối resource trùng slug `profile` khi bật trang hồ sơ.

## Đổi mật khẩu {#doi-mat-khau}

`POST {path}/_profile/password` nhận mật khẩu hiện tại, mật khẩu mới và mật khẩu xác nhận. Sai mật khẩu hiện tại quá `5` lần trong `15` phút trả `429`. Đổi xong, phiên hiện tại xoay ID mới; mọi phiên khác và cookie remember của người dùng bị đăng xuất. Người quên mật khẩu tự đặt lại từ trang đăng nhập khi panel bật quên mật khẩu (trang "Quên mật khẩu"); độ dài tối thiểu ở đó không thấp hơn ở đây.

## Xác thực hai bước (TOTP) {#xac-thuc-hai-buoc}

Tạo bảng lưu bằng một migration gọi `TinoleafMigrations::createTwoFactorTable()`:

```php file="database/migrations/2026_12_18_000001_create_tinoleaf_two_factor_table.php" check="TinoleafMigrations"
use Illuminate\Database\Migrations\Migration;
use Tinoleaf\Database\TinoleafMigrations;

return new class extends Migration
{
    public function up(): void
    {
        TinoleafMigrations::createTwoFactorTable();
    }

    public function down(): void
    {
        TinoleafMigrations::dropTwoFactorTable();
    }
};
```

Khoá bí mật TOTP được mã hoá bằng `APP_KEY` (hoặc qua `TotpSecretCipher` riêng); 8 mã khôi phục chỉ lưu bản băm.

- **Bật:** người dùng nhập mật khẩu, quét mã QR (vẽ trực tiếp bằng `bacon/bacon-qr-code` trên máy chủ, không gọi dịch vụ ngoài) hoặc nhập khoá vào ứng dụng, nhập mã 6 số đầu tiên rồi lưu 8 mã khôi phục (chỉ hiện một lần).
- **Đăng nhập:** khi tài khoản đã bật 2FA, `_login` trả `200 {"two_factor_required": true}` và chờ mã trong 5 phút. `POST {path}/_login/2fa` nhận mã 6 số (mỗi bước thời gian dùng một lần) hoặc mã khôi phục (dùng một lần). Sai 5 lần theo tài khoản hoặc IP trả `429` và phải đăng nhập lại từ đầu.
- **Mất điện thoại:** đăng nhập bằng mã khôi phục, hoặc quản trị viên hệ thống tắt giúp bằng `php artisan tinoleaf:reset-2fa <email-hoặc-id>`.

## Mã hoá khoá bí mật bằng khoá riêng (`TotpSecretCipher`) {#ma-hoa-khoa-bi-mat}

Mặc định khoá bí mật TOTP mã hoá bằng `APP_KEY`. Để dùng KMS/Vault riêng, triển khai `Tinoleaf\Contracts\TotpSecretCipher` và đăng ký một lần trong `AppServiceProvider::register()`:

```php file="app/Providers/AppServiceProvider.php" check="Tinoleaf,TotpSecretCipher"
use Tinoleaf\Contracts\TotpSecretCipher;
use Tinoleaf\Tinoleaf;

final class VaultTotpCipher implements TotpSecretCipher
{
    public function encrypt(string $userId, string $secret): string
    {
        return app('vault')->seal('totp', $userId, $secret);
    }

    public function decrypt(string $userId, string $stored): string
    {
        return app('vault')->open('totp', $userId, $stored);
    }
}

// Trong AppServiceProvider::register():
Tinoleaf::useTotpCipher(new VaultTotpCipher());
```

- Lỗi trong `encrypt()` hoặc `decrypt()` luôn dừng thao tác với `500` — Tinoleaf không bao giờ quay về `APP_KEY` hay lưu thô, và từ chối khoá giải mã ngắn hơn 128 bit.

## Xác thực lại trước thao tác nhạy cảm (`Tinoleaf::verifyTotp`) {#xac-thuc-lai}

Trước thao tác nhạy cảm (duyệt chi, hoàn tiền, đổi tài khoản ngân hàng), hỏi mã 6 số mới trong action và gọi `Tinoleaf::verifyTotp($ctx->user, $data['code'])`:

```php check="Tinoleaf,TotpResult,HeaderAction,TextInput,ActionContext,ActionOutcome"
HeaderAction::make('approve-payouts', 'Duyệt chi')
    ->field(TextInput::make('code')->label('Mã xác thực')->required())
    ->canRun(static fn (User $user): bool => (bool) $user->is_admin)
    ->handle(static function (ActionContext $ctx, array $data): ActionOutcome {
        $result = Tinoleaf::verifyTotp($ctx->user, (string) $data['code']);
        if ($result === TotpResult::Locked) {
            throw ValidationException::withMessages(['code' => 'Nhập sai quá nhiều lần. Thử lại sau 5 phút.']);
        }
        if ($result !== TotpResult::Verified) {
            throw ValidationException::withMessages(['code' => 'Mã xác thực không đúng hoặc đã được dùng.']);
        }

        // Thực thi duyệt chi...
        return ActionOutcome::success('Đã duyệt chi');
    });
```

| Giá trị `TotpResult` | Ý nghĩa |
| --- | --- |
| `TotpResult::Verified` | Mã hợp lệ; bước thời gian của mã đã được đánh dấu đã dùng. |
| `TotpResult::Invalid` | Mã sai, không đủ 6 số (không nhận mã khôi phục), hoặc đã dùng rồi. |
| `TotpResult::Locked` | Quá 5 lần thử sai theo tài khoản hoặc IP trong 5 phút. |
| `TotpResult::NotEnrolled` | Người dùng chưa bật 2FA; ứng dụng tự quyết có chặn hay không. |

`verifyTotp` dùng chung bộ đếm 5 lần / 5 phút và trạng thái chống dùng lại bước thời gian với `_login/2fa`, chỉ chấp nhận request trong ngữ cảnh panel (`RequestContext::current()`) và của chính người đang đăng nhập. Khi chạy trong transaction, hãy dùng `CACHE_STORE=redis` để bộ đếm không bị rollback theo transaction CSDL.

## Khu nhân viên và ngữ cảnh yêu cầu {#khu-nhan-vien}

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->staffArea()
    ->environmentLabel('Sản xuất')
    ->userRoles(static fn (User $user): string => StaffResource::roleLabel($user->role));
```

- `->staffArea()` hiện huy hiệu **Nhân viên** ở thanh trên và trang đăng nhập; `->environmentLabel(...)` (`1..40` ký tự) gắn chip môi trường; `->userRoles(...)` hiển thị vai trò dưới tên người dùng trong menu tài khoản.
- Trong handler của action hay `createRecord`/`updateRecord`/`deleteRecord`, gọi `Tinoleaf\RequestContext::current()` để lấy `panelId`, `userId`, `userRoles`, `ip`, `port` và `requestId` phục vụ ghi nhật ký kiểm toán.

Trong `php/examples/shop`, `StaffResource::lockAction()` khoá tài khoản nhân viên và xoá ngay các phiên trong bảng `sessions` để `loginGuard` chặn mọi phiên đang mở ở request kế tiếp:

{{php-snippet:staff-lock-action}}
