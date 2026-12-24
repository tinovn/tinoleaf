<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Panel;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\KeyParser;

final class KeyParserTest extends TestCase
{
    public function test_integer_keys_accept_canonical_non_negative_integers_up_to_php_int_max(): void
    {
        $this->assertSame(0, KeyParser::parseInt('0'));
        $this->assertSame(12, KeyParser::parseInt('12'));
        $this->assertSame(PHP_INT_MAX, KeyParser::parseInt((string) PHP_INT_MAX));

        foreach (['', '012', '+12', '-1', '12.0', '12abc', ' 12', '12 ', '9223372036854775808'] as $bad) {
            $this->assertNull(KeyParser::parseInt($bad), "Expected null for {$bad}");
        }
    }

    public function test_string_keys_reject_empty_slash_controls_and_invalid_utf8(): void
    {
        $this->assertSame('a1b2-c3', KeyParser::parseString('a1b2-c3'));

        foreach (['', 'a/b', "a\0b", "a\nb", "a\tb", "a\x7fb", "\xFF"] as $bad) {
            $this->assertNull(KeyParser::parseString($bad));
        }
    }

    public function test_parse_for_model_respects_int_string_uuid_and_ulid_models(): void
    {
        $intModel = new class extends Model {};
        $this->assertSame(42, KeyParser::parseForModel($intModel, '42'));
        $this->assertNull(KeyParser::parseForModel($intModel, '042'));

        $stringModel = new class extends Model
        {
            protected $keyType = 'string';

            public $incrementing = false;
        };
        $this->assertSame('ORD-10482', KeyParser::parseForModel($stringModel, 'ORD-10482'));
        $this->assertNull(KeyParser::parseForModel($stringModel, 'ORD/10482'));

        $uuidModel = new class extends Model
        {
            use HasUuids;
        };
        $uuid = (string) Str::uuid();
        $this->assertSame($uuid, KeyParser::parseForModel($uuidModel, $uuid));
        $this->assertNull(KeyParser::parseForModel($uuidModel, 'not-a-uuid'));

        $ulidModel = new class extends Model
        {
            use HasUlids;
        };
        $ulid = (string) Str::ulid();
        $this->assertSame($ulid, KeyParser::parseForModel($ulidModel, $ulid));
        $this->assertNull(KeyParser::parseForModel($ulidModel, 'not-a-ulid'));
    }

    public function test_bilingual_i18n_messages_match_go_contract(): void
    {
        $this->assertSame('Tổng quan', I18n::dashboard(Locale::Vi));
        $this->assertSame('Dashboard', I18n::dashboard(Locale::En));
        $this->assertSame('Thêm', I18n::create(Locale::Vi));
        $this->assertSame('New', I18n::create(Locale::En));
        $this->assertSame('Đã xóa 10 bản ghi', I18n::deletedTitle(Locale::Vi, 10, 10));
        $this->assertSame('Đã xóa 8 trong 10 bản ghi', I18n::deletedTitle(Locale::Vi, 8, 10));
        $this->assertSame('Deleted 8 of 10 records', I18n::deletedTitle(Locale::En, 8, 10));
        $this->assertSame('Đã chuyển 3 bản ghi vào thùng rác', I18n::trashedTitle(Locale::Vi, 3, 3));
        $this->assertSame('Cần ít nhất 1 mục.', I18n::repeaterMinItems(Locale::Vi, 1));
        $this->assertSame('At least 1 item is required.', I18n::repeaterMinItems(Locale::En, 1));
        $this->assertSame('At least 3 items are required.', I18n::repeaterMinItems(Locale::En, 3));
    }
}
