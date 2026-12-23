<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Read-only infolist entry node discriminated by its JSON "type" property ($defs/Entry). */
interface Entry
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'text' => TextEntry::class,
        'number' => NumberEntry::class,
        'money' => MoneyEntry::class,
        'badge' => BadgeEntry::class,
        'boolean' => BooleanEntry::class,
        'date' => DateEntry::class,
        'image' => ImageEntry::class,
        'json' => JsonEntry::class,
        'app' => AppEntry::class,
    ];
}
