<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

final class OddModel extends Model
{
    use SoftDeletes;

    protected $table = 'odd_items';

    protected $primaryKey = 'item_id';

    /** @var list<string> */
    protected $hidden = ['secret_note'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'status' => OrderStatus::class,
            'meta' => 'array',
            'due_on' => 'date',
            'published_at' => 'datetime',
            'published' => 'boolean',
        ];
    }

    /** @return BelongsTo<Author, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(Author::class, 'creator_id');
    }

    /** @return BelongsTo<Author, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(Author::class, 'reviewer_email', 'email');
    }

    /** @return BelongsTo<Metric, $this> */
    public function metric(): BelongsTo
    {
        return $this->belongsTo(Metric::class);
    }
}
