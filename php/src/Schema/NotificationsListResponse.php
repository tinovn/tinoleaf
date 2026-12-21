<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** JSON response of GET {path}/_notifications ($defs/NotificationsListResponse). */
final readonly class NotificationsListResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<PanelNotificationItem>  $items */
    public function __construct(
        public int $unread_count,
        #[ListOf(PanelNotificationItem::class)]
        public array $items,
    ) {}
}
