<?php

declare(strict_types=1);

namespace App\Models;

use Database\Factories\ProductFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;

final class Product extends Model
{
    /** @use HasFactory<ProductFactory> */
    use HasFactory, SoftDeletes;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'category_id',
        'name',
        'sku',
        'price',
        'compare_price',
        'on_sale',
        'sale_price',
        'stock',
        'position',
        'is_visible',
        'hidden_reason',
        'image_path',
        'description',
        'specs',
        'option_groups',
        'options',
        'allergens',
        'channels',
    ];

    /**
     * @var array<string, mixed>
     */
    protected $attributes = [
        'on_sale' => false,
        'stock' => 0,
        'position' => 0,
        'is_visible' => true,
        'options' => '[]',
        'allergens' => '[]',
        'channels' => '[]',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'category_id' => 'integer',
            'price' => 'integer',
            'compare_price' => 'integer',
            'on_sale' => 'boolean',
            'sale_price' => 'integer',
            'stock' => 'integer',
            'position' => 'integer',
            'is_visible' => 'boolean',
            'specs' => 'array',
            'option_groups' => 'array',
            'options' => 'array',
            'allergens' => 'array',
            'channels' => 'array',
        ];
    }

    /**
     * @return BelongsTo<Category, $this>
     */
    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    /**
     * @return BelongsToMany<Tag, $this>
     */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class);
    }
}
