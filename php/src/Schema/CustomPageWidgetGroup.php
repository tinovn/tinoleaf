<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\OneOf;

/** Group of widgets embedded inside a custom page ($defs/CustomPageWidgetGroup). */
final readonly class CustomPageWidgetGroup implements CustomPageBlock, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'widgets';

    public string $type;

    /**
     * @param  list<Widget>  $widgets
     */
    public function __construct(
        public string $id,
        #[OneOf(Widget::class)]
        public array $widgets,
        public ?string $title = null,
    ) {
        $this->type = self::TYPE;
    }
}
