<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Creates SQLite tables for Console generator test fixtures.
 */
final class SchemaHelper
{
    public static function createShopTables(): void
    {
        Schema::create('categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->timestamps();
        });

        Schema::create('products', static function (Blueprint $table): void {
            $table->id();
            $table->foreignId('category_id');
            $table->string('name');
            $table->string('sku')->unique();
            $table->bigInteger('price');
            $table->bigInteger('compare_price')->nullable();
            $table->integer('stock')->default(0);
            $table->boolean('is_visible')->default(true);
            $table->text('description')->nullable();
            $table->timestamps();
        });

        Schema::create('customers', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('phone')->nullable();
            $table->string('tier')->default('regular');
            $table->timestamps();
        });

        Schema::create('orders', static function (Blueprint $table): void {
            $table->id();
            $table->string('code')->unique();
            $table->foreignId('customer_id')->nullable();
            $table->integer('items_count');
            $table->bigInteger('total');
            $table->string('status')->default('new');
            $table->dateTime('placed_at');
            $table->timestamps();
        });

        Schema::create('users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->rememberToken();
            $table->boolean('is_admin')->default(false);
            $table->timestamps();
        });
    }

    public static function createOddTables(): void
    {
        Schema::create('authors', static function (Blueprint $table): void {
            $table->id();
            $table->string('title')->nullable();
            $table->string('email')->unique();
            $table->timestamps();
        });

        Schema::create('metrics', static function (Blueprint $table): void {
            $table->id();
            $table->integer('count');
            $table->timestamps();
        });

        Schema::create('odd_items', static function (Blueprint $table): void {
            $table->bigIncrements('item_id');
            $table->string('title');
            $table->string('subtitle')->nullable();
            $table->date('due_on');
            $table->dateTime('published_at')->nullable();
            $table->float('rating');
            $table->float('float_price')->nullable();
            $table->bigInteger('fee_vnd');
            $table->bigInteger('amount');
            $table->bigInteger('shipping_amount');
            $table->bigInteger('grand_total');
            $table->bigInteger('vnd');
            $table->text('notes')->nullable();
            $table->text('body')->nullable();
            $table->string('status')->default('new');
            $table->text('meta')->nullable();
            $table->binary('raw_bytes')->nullable();
            $table->string('secret_note');
            $table->boolean('published')->default(false);
            $table->foreignId('creator_id');
            $table->string('reviewer_email')->nullable();
            $table->foreignId('metric_id');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('fallback_titles', static function (Blueprint $table): void {
            $table->id();
            $table->string('password');
            $table->string('api_token');
            $table->string('phone');
        });

        Schema::create('toggle_flags', static function (Blueprint $table): void {
            $table->id();
            $table->boolean('enabled')->default(false);
        });

        Schema::create('secret_only', static function (Blueprint $table): void {
            $table->id();
            $table->string('password');
        });
    }

    public static function createUserVariantTables(): void
    {
        Schema::create('basic_users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('minimal_users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->string('password');
            $table->timestamps();
        });

        Schema::create('guarded_users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->rememberToken();
            $table->boolean('is_admin')->default(false);
            $table->boolean('is_locked')->default(false);
            $table->timestamp('banned_at')->nullable();
            $table->string('two_factor_secret')->nullable();
            $table->timestamps();
        });

        Schema::create('odd_guards_users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->string('password');
            $table->boolean('is_admin')->nullable();
            $table->boolean('locked_at')->default(false);
            $table->timestamps();
        });
    }
}
