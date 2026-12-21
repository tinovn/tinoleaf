<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** One-time recovery codes returned after confirming or regenerating 2FA ($defs/RecoveryCodesResponse). */
final readonly class RecoveryCodesResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<string>  $recovery_codes */
    public function __construct(
        #[ListOf('string')]
        public array $recovery_codes,
    ) {}
}
