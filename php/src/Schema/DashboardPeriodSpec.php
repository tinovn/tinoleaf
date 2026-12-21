<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Page-level period picker specification emitted on Page.period ($defs/DashboardPeriodSpec). */
final readonly class DashboardPeriodSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<PeriodPreset>  $presets
     */
    public function __construct(
        #[ListOf(PeriodPreset::class)]
        public array $presets,
        public PeriodPresetKind $default_period,
        #[ValueKind('const_true')]
        public bool $allow_custom = false,
        #[ValueKind('const_true')]
        public bool $allow_compare = false,
        #[ValueKind('const_true')]
        public bool $default_compare = false,
        public ?int $max_days = null,
    ) {}
}
