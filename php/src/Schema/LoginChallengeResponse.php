<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** 200 response of POST {path}/_login when a second factor code is required ($defs/LoginChallengeResponse). */
final readonly class LoginChallengeResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        #[ValueKind('const_true')]
        public bool $two_factor_required,
    ) {}
}
