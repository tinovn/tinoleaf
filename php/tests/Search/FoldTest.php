<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Search;

use Normalizer;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Search\Fold;

final class FoldTest extends TestCase
{
    /**
     * Every Vietnamese letter with marks, written out here rather than read from Fold::TABLE
     * so a letter missing from or added to the table fails a test.
     *
     * @var array<string, list<string>>
     */
    private const array MARKED_GROUPS = [
        'a' => [
            'à', 'á', 'ạ', 'ả', 'ã', 'â', 'ầ', 'ấ', 'ậ', 'ẩ', 'ẫ', 'ă', 'ằ', 'ắ', 'ặ', 'ẳ', 'ẵ',
            'À', 'Á', 'Ạ', 'Ả', 'Ã', 'Â', 'Ầ', 'Ấ', 'Ậ', 'Ẩ', 'Ẫ', 'Ă', 'Ằ', 'Ắ', 'Ặ', 'Ẳ', 'Ẵ',
        ],
        'e' => [
            'è', 'é', 'ẹ', 'ẻ', 'ẽ', 'ê', 'ề', 'ế', 'ệ', 'ể', 'ễ',
            'È', 'É', 'Ẹ', 'Ẻ', 'Ẽ', 'Ê', 'Ề', 'Ế', 'Ệ', 'Ể', 'Ễ',
        ],
        'i' => [
            'ì', 'í', 'ị', 'ỉ', 'ĩ',
            'Ì', 'Í', 'Ị', 'Ỉ', 'Ĩ',
        ],
        'o' => [
            'ò', 'ó', 'ọ', 'ỏ', 'õ', 'ô', 'ồ', 'ố', 'ộ', 'ổ', 'ỗ', 'ơ', 'ờ', 'ớ', 'ợ', 'ở', 'ỡ',
            'Ò', 'Ó', 'Ọ', 'Ỏ', 'Õ', 'Ô', 'Ồ', 'Ố', 'Ộ', 'Ổ', 'Ỗ', 'Ơ', 'Ờ', 'Ớ', 'Ợ', 'Ở', 'Ỡ',
        ],
        'u' => [
            'ù', 'ú', 'ụ', 'ủ', 'ũ', 'ư', 'ừ', 'ứ', 'ự', 'ử', 'ữ',
            'Ù', 'Ú', 'Ụ', 'Ủ', 'Ũ', 'Ư', 'Ừ', 'Ứ', 'Ự', 'Ử', 'Ữ',
        ],
        'y' => [
            'ỳ', 'ý', 'ỵ', 'ỷ', 'ỹ',
            'Ỳ', 'Ý', 'Ỵ', 'Ỷ', 'Ỹ',
        ],
        'd' => ['đ', 'Đ'],
    ];

    public function test_table_has_134_distinct_non_ascii_letters_and_matches_expected_rows(): void
    {
        $this->assertSame(array_keys(self::MARKED_GROUPS), array_keys(Fold::TABLE));

        $wantSet = [];
        foreach (self::MARKED_GROUPS as $plain => $letters) {
            foreach ($letters as $letter) {
                $wantSet[$letter] = $plain;
            }
        }

        $count = 0;
        $seen = [];
        foreach (Fold::TABLE as $plain => $marked) {
            $expectedLetters = self::MARKED_GROUPS[$plain];
            $this->assertSame(implode('', $expectedLetters), $marked, "Table['{$plain}'] mismatch");

            foreach (mb_str_split($marked, 1, 'UTF-8') as $letter) {
                $count++;
                $this->assertGreaterThan(127, mb_ord($letter, 'UTF-8'), "ASCII letter {$letter} in Table");
                $this->assertArrayNotHasKey($letter, $seen, "Letter {$letter} is in Table twice");
                $seen[$letter] = true;
                $this->assertSame($plain, $wantSet[$letter] ?? null, "Unexpected letter {$letter} mapped to {$plain}");
            }
        }

        $this->assertSame(134, $count);
        $this->assertCount(count($wantSet), $seen);
    }

    public function test_every_marked_letter_folds_to_its_plain_lower_case_letter(): void
    {
        $count = 0;
        foreach (self::MARKED_GROUPS as $plain => $letters) {
            $count += count($letters);
            foreach ($letters as $letter) {
                $this->assertSame($plain, Fold::fold($letter), "Fold('{$letter}')");
            }
        }

        $this->assertSame(134, $count);
    }

    public function test_upper_case_ascii_is_lowered_and_digits_spaces_punctuation_are_kept(): void
    {
        $cases = [
            'Bánh KEM Đặc' => 'banh kem dac',
            'Bánh KEM Đặc biệt 20cm!' => 'banh kem dac biet 20cm!',
            'ĐỒ UỐNG' => 'do uong',
            'ABCDEFGHIJKLMNOPQRSTUVWXYZ' => 'abcdefghijklmnopqrstuvwxyz',
            '0123456789 .,;:!?\'"-+*/=()[]{}<>@#$&|~^`' => '0123456789 .,;:!?\'"-+*/=()[]{}<>@#$&|~^`',
        ];

        foreach ($cases as $input => $want) {
            $this->assertSame($want, Fold::fold($input), "Fold('{$input}')");
        }
    }

    public function test_decomposed_text_folds_like_composed_text(): void
    {
        $nfdDoUong = (string) Normalizer::normalize('ĐỒ UỐNG', Normalizer::FORM_D);
        $cases = [
            ["Ba\u{0301}nh", 'Bánh', 'banh'],
            ["Đo\u{0302}\u{0300}", 'Đồ', 'do'],
            ["Tie\u{0302}\u{0301}ng Vie\u{0323}\u{0302}t", 'Tiếng Việt', 'tieng viet'],
            ["U\u{031B}\u{0301}NG Đa\u{0306}\u{0323}c", 'ỨNG Đặc', 'ung dac'],
            [$nfdDoUong, 'ĐỒ UỐNG', 'do uong'],
        ];

        foreach ($cases as [$decomposed, $composed, $want]) {
            $gotDecomposed = Fold::fold($decomposed);
            $gotComposed = Fold::fold($composed);
            $this->assertSame($gotComposed, $gotDecomposed);
            $this->assertSame($want, $gotDecomposed);
        }
    }

    public function test_every_combining_mark_is_dropped_and_its_neighbours_are_kept(): void
    {
        $marks = '';
        for ($codepoint = 0x0300; $codepoint <= 0x036F; $codepoint++) {
            $marks .= mb_chr($codepoint, 'UTF-8');
        }

        $this->assertSame('ab', Fold::fold('a'.$marks.'b'));
        $this->assertSame("\u{02FF}\u{0371}", Fold::fold("\u{02FF}\u{0371}"));
    }

    public function test_empty_text_stays_empty_and_whitespace_is_not_trimmed(): void
    {
        $cases = [
            '' => '',
            ' ' => ' ',
            "  Bánh \t KEM\n" => "  banh \t kem\n",
        ];

        foreach ($cases as $input => $want) {
            $this->assertSame($want, Fold::fold($input));
        }
    }

    public function test_like_wildcards_and_backslash_are_kept_by_fold(): void
    {
        $this->assertSame('100%_a\\b', Fold::fold('100%_a\\b'));
        $this->assertSame('%d_\\', Fold::fold('%Đ_\\'));
    }

    public function test_letters_of_other_languages_and_scripts(): void
    {
        $cases = [
            'Ñ' => 'ñ',
            'Straße' => 'straße',
            '日本語' => '日本語',
        ];

        foreach ($cases as $input => $want) {
            $this->assertSame($want, Fold::fold($input));
        }
    }

    public function test_contains_escapes_like_wildcards_and_backslash(): void
    {
        $cases = [
            '50%_off\\' => '%50\%\_off\\\\%',
            'banh kem' => '%banh kem%',
            '' => '%%',
            '\\%_' => '%\\\\\%\_%',
            'Bánh' => '%Bánh%',
            Fold::fold('Bánh 50%_off\\') => '%banh 50\%\_off\\\\%',
        ];

        foreach ($cases as $input => $want) {
            $this->assertSame($want, Fold::contains($input), "Contains('{$input}')");
        }
    }
}
