<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/**
 * Body of `POST {path}/_reset-password` ($defs/ResetPasswordRequest): the email and token of the reset link,
 * and the new password twice.
 */
final readonly class ResetPasswordRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $email,
        public string $token,
        public string $password,
        public string $password_confirmation,
    ) {}
}
