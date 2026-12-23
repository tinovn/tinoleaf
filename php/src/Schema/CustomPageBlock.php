<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Custom page block node discriminated by its JSON "type" property ($defs/CustomPageBlock). */
interface CustomPageBlock
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'widgets' => CustomPageWidgetGroup::class,
        'table' => CustomPageTableBlock::class,
        'form' => CustomPageFormBlock::class,
        'app' => CustomPageAppBlock::class,
    ];
}
