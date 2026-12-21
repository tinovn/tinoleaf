<?php

declare(strict_types=1);

namespace Tinoleaf\Search;

/**
 * Folds Vietnamese search text for accent-insensitive matching and formats SQL LIKE patterns.
 *
 * Keeps the exact semantics of schema/v1/http-contract.md §5 and go/fold: drops combining marks in
 * U+0300–U+036F, maps all 134 Vietnamese marked letters (132 vowels plus đ/Đ) to their plain ASCII
 * lower-case letter, and lower-cases the remaining characters without trimming whitespace or
 * altering non-Vietnamese letters or LIKE wildcards.
 */
final class Fold
{
    /**
     * Vietnamese letters with diacritics (132 marked vowels plus đ and Đ, in lower and upper case)
     * grouped by the plain lower-case ASCII letter they fold to.
     *
     * @var array<string, string>
     */
    public const array TABLE = [
        'a' => 'àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴ',
        'e' => 'èéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄ',
        'i' => 'ìíịỉĩÌÍỊỈĨ',
        'o' => 'òóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠ',
        'u' => 'ùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮ',
        'y' => 'ỳýỵỷỹỲÝỴỶỸ',
        'd' => 'đĐ',
    ];

    /**
     * Combining marks of Vietnamese for text stored decomposed (NFD): grave, acute, circumflex,
     * tilde, breve, hook above, horn, dot below (U+0300..U+0323).
     *
     * @var list<string>
     */
    public const array COMBINING_MARKS = [
        "\u{0300}",
        "\u{0301}",
        "\u{0302}",
        "\u{0303}",
        "\u{0306}",
        "\u{0309}",
        "\u{031B}",
        "\u{0323}",
    ];

    /** @var array<string, string>|null */
    private static ?array $markedToPlain = null;

    /**
     * Folds text for Vietnamese accent-insensitive, case-insensitive search.
     *
     * Combining marks in U+0300–U+036F are dropped, every Vietnamese letter in TABLE is mapped to
     * its plain ASCII letter, and every character is lower-cased.
     */
    public static function fold(string $text): string
    {
        if ($text === '') {
            return '';
        }

        $stripped = preg_replace('/[\x{0300}-\x{036F}]+/u', '', $text);
        if ($stripped !== null) {
            $text = $stripped;
        }

        return mb_strtolower(strtr($text, self::markedToPlain()), 'UTF-8');
    }

    /**
     * Formats a SQL LIKE pattern for "contains" matching (`LIKE ? ESCAPE '\'`): wraps text in `%`
     * with `\`, `%`, and `_` each escaped by `\`.
     *
     * Does not fold text; callers fold search input with Fold::fold() first.
     */
    public static function contains(string $text): string
    {
        return '%'.strtr($text, [
            '\\' => '\\\\',
            '%' => '\%',
            '_' => '\_',
        ]).'%';
    }

    /** @return array<string, string> */
    private static function markedToPlain(): array
    {
        if (self::$markedToPlain !== null) {
            return self::$markedToPlain;
        }

        $map = [];
        foreach (self::TABLE as $plain => $marked) {
            foreach (mb_str_split($marked, 1, 'UTF-8') as $letter) {
                $map[$letter] = $plain;
            }
        }

        return self::$markedToPlain = $map;
    }
}
