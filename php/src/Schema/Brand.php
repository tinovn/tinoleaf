<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Panel brand identity, colors, and sign-in hero configuration ($defs/Brand). */
final readonly class Brand implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $name,
        public ?string $logo_url = null,
        public ?string $color = null,
        public ?string $chrome_color = null,
        #[ValueKind('const_true')]
        public bool $login_scene = false,
        public ?LoginHero $login_hero = null,
        /** Line at the bottom of the sign-in pages (schema/v1 1.22): null is the default line, '' none. */
        public ?string $login_footer = null,
    ) {}
}
