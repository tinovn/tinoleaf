<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Boot payload embedded in the HTML shell's data-boot attribute ($defs/Boot). */
final readonly class Boot implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<DemoLogin>  $demo_logins
     * @param  bool  $password_reset  The panel offers "Forgot password?" (`Panel::passwordReset`); left out when false.
     */
    public function __construct(
        public int $schema,
        public PanelInfo $panel,
        #[ListOf(DemoLogin::class)]
        public array $demo_logins = [],
        public bool $password_reset = false,
    ) {}
}
