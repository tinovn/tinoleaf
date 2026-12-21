<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Table column node discriminated by its JSON "type" property ($defs/Column). */
interface Column
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'text' => TextColumn::class,
        'number' => NumberColumn::class,
        'money' => MoneyColumn::class,
        'badge' => BadgeColumn::class,
        'toggle' => ToggleColumn::class,
        'date' => DateColumn::class,
        'image' => ImageColumn::class,
    ];
}
