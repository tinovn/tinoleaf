<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Boot payload embedded in the HTML shell's data-boot attribute ($defs/Boot). */
final readonly class Boot implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<DemoLogin>  $demo_logins */
    public function __construct(
        public int $schema,
        public PanelInfo $panel,
        #[ListOf(DemoLogin::class)]
        public array $demo_logins = [],
    ) {}
}
