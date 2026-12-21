<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** 200 response of POST {path}/_profile/2fa/setup carrying SVG QR data URL and base32 secret ($defs/TwoFactorSetupResponse). */
final readonly class TwoFactorSetupResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $qr_svg_data_url,
        public string $secret,
    ) {}
}
