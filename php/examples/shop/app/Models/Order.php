<?php

declare(strict_types=1);

namespace App\Models;

use Database\Factories\OrderFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class Order extends Model
{
    /** @use HasFactory<OrderFactory> */
    use HasFactory;

    public const string STATUS_NEW = 'new';

    public const string STATUS_SHIP = 'ship';

    public const string STATUS_PAID = 'paid';

    public const string STATUS_CANCEL = 'cancel';

    public const string STATUS_REFUND = 'refund';

    /**
     * @var list<string>
     */
    protected $fillable = [
        'code',
        'customer_id',
        'items_count',
        'total',
        'status',
        'note',
        'placed_at',
    ];

    /**
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => self::STATUS_NEW,
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'customer_id' => 'integer',
            'items_count' => 'integer',
            'total' => 'integer',
            'placed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Customer, $this>
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
