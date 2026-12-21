<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\MapOf;

/** Response of POST {path}/_action/{resource}/{action} ($defs/ActionResult). */
final readonly class ActionResult implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  array<string, mixed>  $fill_form */
    public function __construct(
        public Notification $notification,
        public ?string $redirect = null,
        #[MapOf('field_value')]
        public array $fill_form = [],
    ) {}
}
