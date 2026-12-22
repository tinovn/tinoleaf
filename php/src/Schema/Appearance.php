<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Per-panel appearance defaults and optional user self-customization toggle ($defs/Appearance, schema/v1 1.18). */
final readonly class Appearance implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public ?Palette $palette = null,
        public ?PanelFont $font = null,
        public ?Corners $corners = null,
        #[ValueKind('const_true')]
        public bool $user_choice = false,
    ) {}
}
