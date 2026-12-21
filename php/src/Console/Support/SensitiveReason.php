<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Why a model column stays out of generated resources (tables, forms, validation rules, and search).
 */
enum SensitiveReason: string
{
    case None = 'none';
    case Hidden = 'hidden';
    case SetByApp = 'set_by_app';
    case Credential = 'credential';
    case GrantsAccess = 'grants_access';
    case Money = 'money';
    case Personal = 'personal';

    public function text(Lang $lang): string
    {
        return match ($this) {
            self::None => '',
            self::Hidden => $lang->pick('ẩn trong $hidden', 'hidden in $hidden'),
            self::SetByApp => $lang->pick('app tự đặt', 'set by the app'),
            self::Credential => $lang->pick('thông tin đăng nhập hoặc bí mật', 'credential or secret'),
            self::GrantsAccess => $lang->pick('cấp quyền', 'grants access'),
            self::Money => $lang->pick('tiền hoặc điểm của người dùng', 'money or credit the user holds'),
            self::Personal => $lang->pick('dữ liệu cá nhân', 'personal data'),
        };
    }
}
