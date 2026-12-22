<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\MapOf;

/** Paginated response of GET {path}/_rows/{resource} ($defs/Rows). */
final readonly class Rows implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<Row>  $data
     * @param  list<PaginatorLink>  $links
     * @param  array<string, ColumnSummaryValue>  $summaries
     */
    public function __construct(
        public int $current_page,
        #[ListOf(Row::class)]
        public array $data,
        public ?int $from,
        public ?int $to,
        public int $last_page,
        public int $per_page,
        public int $total,
        public string|null|Omit $path = Omit::Value,
        public string|null|Omit $first_page_url = Omit::Value,
        public string|null|Omit $last_page_url = Omit::Value,
        public string|null|Omit $next_page_url = Omit::Value,
        public string|null|Omit $prev_page_url = Omit::Value,
        #[ListOf(PaginatorLink::class)]
        public array $links = [],
        #[MapOf(ColumnSummaryValue::class)]
        public array $summaries = [],
    ) {}
}
