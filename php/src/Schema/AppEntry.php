<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** React component of the host application on a record view page ($defs/AppEntry). */
final readonly class AppEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'app';

    public string $type;

    public function __construct(
        public string $name,
        public string $component,
        public ?string $label = null,
    ) {
        $this->type = self::TYPE;
    }
}
