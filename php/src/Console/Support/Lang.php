<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

use InvalidArgumentException;

/**
 * Language of console messages and generated code comments.
 */
enum Lang: string
{
    case Vi = 'vi';
    case En = 'en';

    public static function parse(string $value): self
    {
        $lang = self::tryFrom($value);
        if ($lang === null) {
            throw new InvalidArgumentException('--lang must be vi or en');
        }

        return $lang;
    }

    public function pick(string $vi, string $en): string
    {
        return $this === self::En ? $en : $vi;
    }
}
