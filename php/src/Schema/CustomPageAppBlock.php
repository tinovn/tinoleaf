<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\MapOf;

/** React component of the host application embedded inside a custom page ($defs/CustomPageAppBlock). */
final readonly class CustomPageAppBlock implements CustomPageBlock, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'app';

    public string $type;

    /** @param  array<string, mixed>  $props */
    public function __construct(
        public string $id,
        public string $component,
        #[MapOf('mixed')]
        public array $props,
    ) {
        $this->type = self::TYPE;
    }
}
