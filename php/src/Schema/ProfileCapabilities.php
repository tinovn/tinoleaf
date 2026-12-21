<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Capabilities offered on the profile page ($defs/ProfileCapabilities). */
final readonly class ProfileCapabilities implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public bool $change_password,
        public int $password_min_length,
        public bool $two_factor,
        public bool $two_factor_enabled,
        public bool $sessions,
        public ?int $recovery_codes_left = null,
    ) {}
}
