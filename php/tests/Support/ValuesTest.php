<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Support;

use Carbon\Carbon;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Support\Collection;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use stdClass;
use Tinoleaf\Support\BelongsToSpec;
use Tinoleaf\Support\Values;

enum SampleStringStatus: string
{
    case Pending = 'pending';
    case Done = 'done';
}

enum SampleIntPriority: int
{
    case High = 3;
}

enum SampleUnitFlag
{
    case Active;
}

final class ValuesTest extends TestCase
{
    public function test_belongs_to_spec_builds_row_key_and_validates_inputs(): void
    {
        $spec = new BelongsToSpec(stdClass::class, 'name');
        $this->assertSame(stdClass::class, $spec->target);
        $this->assertSame('name', $spec->titleColumn);
        $this->assertTrue($spec->isModelClass());
        $this->assertSame('category.name', $spec->rowKey('category_id'));
        $this->assertSame('owner.email', (new BelongsToSpec('owner', 'email'))->rowKey('owner'));
        $this->assertFalse((new BelongsToSpec('category'))->isModelClass());

        $this->expectException(InvalidArgumentException::class);
        new BelongsToSpec('   ');
    }

    public function test_belongs_to_spec_rejects_empty_title_column(): void
    {
        $this->expectException(InvalidArgumentException::class);
        new BelongsToSpec('category', '');
    }

    public function test_scalar_normalizes_primitives_enums_and_datetimes(): void
    {
        $this->assertNull(Values::scalar(null));
        $this->assertSame('Bánh kem', Values::scalar('Bánh kem'));
        $this->assertSame(42, Values::scalar(42));
        $this->assertSame(12.5, Values::scalar(12.5));
        $this->assertTrue(Values::scalar(true));
        $this->assertFalse(Values::scalar(false));
        $this->assertSame('done', Values::scalar(SampleStringStatus::Done));
        $this->assertSame(3, Values::scalar(SampleIntPriority::High));
        $this->assertSame('Active', Values::scalar(SampleUnitFlag::Active));

        $utc = CarbonImmutable::create(2026, 12, 14, 5, 33, 43, 'UTC')->setMicroseconds(984424);
        $this->assertSame('2026-12-14T05:33:43.984424Z', Values::scalar($utc));

        $vn = Carbon::create(2026, 12, 14, 12, 33, 43, 'Asia/Ho_Chi_Minh');
        $this->assertSame('2026-12-14T12:33:43+07:00', Values::scalar($vn));

        $this->assertNull(Values::scalar(['not', 'scalar']));
        $this->assertNull(Values::scalar(new stdClass));
    }

    public function test_scalar_rejects_non_finite_float(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::scalar(NAN);
    }

    public function test_date_formats_carbon_datetime_and_strings(): void
    {
        $this->assertNull(Values::date(null));
        $this->assertNull(Values::date('   '));
        $this->assertSame('2026-12-14', Values::date(CarbonImmutable::create(2026, 12, 14, 15, 0, 0, 'Asia/Ho_Chi_Minh')));
        $this->assertSame('2026-12-14', Values::date(new DateTimeImmutable('2026-12-14 08:00:00', new DateTimeZone('UTC'))));
        $this->assertSame('2026-12-14', Values::date('2026-12-14'));
        $this->assertSame('2026-12-14', Values::date('2026-12-14T05:33:43Z'));
    }

    public function test_date_rejects_invalid_calendar_date(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::date('2026-02-30');
    }

    public function test_datetime_formats_rfc3339_with_timezone(): void
    {
        $this->assertNull(Values::datetime(null));
        $this->assertNull(Values::datetime(''));

        $utc = CarbonImmutable::create(2026, 12, 14, 5, 33, 43, 'UTC');
        $this->assertSame('2026-12-14T05:33:43Z', Values::datetime($utc));

        $withMicros = CarbonImmutable::create(2026, 12, 14, 5, 33, 43, 'UTC')->setMicroseconds(500000);
        $this->assertSame('2026-12-14T05:33:43.5Z', Values::datetime($withMicros));

        $this->assertSame('2026-12-14T12:33:43+07:00', Values::datetime('2026-12-14 12:33:43', 'Asia/Ho_Chi_Minh'));
        $this->assertSame('2026-12-14T05:33:43Z', Values::datetime('2026-12-14T05:33:43+00:00', 'Asia/Ho_Chi_Minh'));
    }

    public function test_money_normalizes_safe_integers_and_rejects_out_of_range_or_fraction(): void
    {
        $this->assertNull(Values::money(null));
        $this->assertNull(Values::money(''));
        $this->assertSame(0, Values::money(0));
        $this->assertSame(0, Values::money('-0'));
        $this->assertSame(450_000, Values::money(450_000));
        $this->assertSame(450_000, Values::money('450000'));
        $this->assertSame(-500, Values::money('-500'));
        $this->assertSame(3, Values::money(SampleIntPriority::High));
        $this->assertSame(100, Values::money(100.0));
        $this->assertSame(Values::MAX_SAFE_INTEGER, Values::money(Values::MAX_SAFE_INTEGER));
        $this->assertSame(-Values::MAX_SAFE_INTEGER, Values::money(-Values::MAX_SAFE_INTEGER));
        $this->assertSame(Values::MAX_SAFE_INTEGER, Values::money('9007199254740991'));
        $this->assertSame(-Values::MAX_SAFE_INTEGER, Values::money('-9007199254740991'));
    }

    public function test_money_rejects_above_max_safe_integer(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::money(Values::MAX_SAFE_INTEGER + 1);
    }

    public function test_money_rejects_string_overflow(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::money('9007199254740992');
    }

    public function test_money_rejects_fractional_float(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::money(12.5);
    }

    public function test_money_rejects_decimal_string(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::money('12.50');
    }

    public function test_json_for_read_indents_with_two_spaces_and_returns_null_when_empty(): void
    {
        $this->assertNull(Values::jsonForRead(null));
        $this->assertNull(Values::jsonForRead(''));
        $this->assertNull(Values::jsonForRead("  \n\t "));

        $raw = '{"weight":"500g","note":"Bánh / dâu","tags":["kem","dâu"],"empty_obj":{},"empty_arr":[]}';
        $expected = <<<'JSON'
{
  "weight": "500g",
  "note": "Bánh / dâu",
  "tags": [
    "kem",
    "dâu"
  ],
  "empty_obj": {},
  "empty_arr": []
}
JSON;
        $this->assertSame($expected, Values::jsonForRead($raw));

        // Arrays from Eloquent 'array' cast also format with 2-space indent.
        $this->assertSame("{\n  \"diameter\": \"20 cm\"\n}", Values::jsonForRead(['diameter' => '20 cm']));
        $this->assertSame('[]', Values::jsonForRead([]));

        // Invalid raw JSON string falls back unchanged.
        $this->assertSame('{not-valid', Values::jsonForRead('{not-valid'));
    }

    public function test_string_list_accepts_arrays_collections_json_and_enforces_max_100(): void
    {
        $this->assertSame([], Values::stringList(null));
        $this->assertSame([], Values::stringList(''));
        $this->assertSame([], Values::stringList('[]'));
        $this->assertSame(['web', 'pos'], Values::stringList(['web', 'pos']));
        $this->assertSame(['web', 'pos'], Values::stringList('["web","pos"]'));
        $this->assertSame(['pending', 'done'], Values::stringList(new Collection([SampleStringStatus::Pending, SampleStringStatus::Done])));

        $hundred = array_fill(0, 100, 'tag');
        $this->assertCount(100, Values::stringList($hundred));

        Values::validateStringList(['Ghi chữ', 'Nến'], minItems: 1, maxItems: 6, maxTagLength: 32);
    }

    public function test_string_list_rejects_more_than_100_items(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::stringList(array_fill(0, 101, 'tag'));
    }

    public function test_string_list_rejects_non_string_element(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::stringList('["ok", 123]');
    }

    public function test_string_list_rejects_json_object(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Values::stringList('{"a":"b"}');
    }

    public function test_validate_string_list_checks_utf8_character_length(): void
    {
        // "Bánh" is 4 UTF-8 characters (5 bytes) — fits maxTagLength = 4.
        Values::validateStringList(['Bánh'], maxTagLength: 4);

        $this->expectException(InvalidArgumentException::class);
        Values::validateStringList(['Bánh!'], maxTagLength: 4);
    }

    public function test_key_always_returns_string(): void
    {
        $this->assertSame('12', Values::key(12));
        $this->assertSame('abc-123', Values::key('abc-123'));
        $this->assertSame('done', Values::key(SampleStringStatus::Done));
    }
}
