<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Forms;

use Illuminate\Contracts\Auth\Authenticatable;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\OptionsContext;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tests\Support\JsonSchema;

final class SelectOptionsAndUploadTest extends TestCase
{
    public function test_select_static_options_relationship_and_server_options(): void
    {
        $sel = Select::make('state')->option('on', 'Bật')->option('off', 'Tắt');
        $this->assertSame(['on', 'off'], $sel->getStaticChoices());

        $sel->relationship('Category', 'name');
        $this->assertSame([], $sel->getStaticChoices());
        $this->assertSame(['target' => 'Category', 'titleColumn' => 'name'], $sel->getRelationship());
        $relJson = Json::encode($sel->toSchema());
        JsonSchema::assert('SelectField', $relJson);
        $this->assertArrayNotHasKey('options', json_decode($relJson, true, 512, JSON_THROW_ON_ERROR));

        $sel->options(['1' => 'Một', '2' => 'Hai']);
        $this->assertNull($sel->getRelationship());
        $this->assertSame(['1', '2'], $sel->getStaticChoices());

        $selChoices = Select::make('kind')->options([new Choice('a', 'A'), new Choice('b', 'B')]);
        $this->assertSame(['a', 'b'], $selChoices->getStaticChoices());

        $serverSel = Select::make('sub_state')
            ->searchable()
            ->optionsUsing(static fn (OptionsContext $ctx): array => [new Choice('x', 'X')])
            ->dependsOn('state');
        $serverJson = Json::encode($serverSel->toSchema());
        JsonSchema::assert('SelectField', $serverJson);
        $decoded = json_decode($serverJson, true, 512, JSON_THROW_ON_ERROR);
        $this->assertTrue($decoded['options_from_server']);
        $this->assertSame(['state'], $decoded['depends_on']);
        $this->assertArrayNotHasKey('options', $decoded);
    }

    public function test_select_forbids_mixing_options_using_with_static_option(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Select::make('sub')->option('a', 'A')->optionsUsing(static fn (OptionsContext $ctx): array => []);
    }

    public function test_select_forbids_mixing_options_using_with_relationship(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Select::make('cat_id')->relationship('Category', 'name')->optionsUsing(static fn (OptionsContext $ctx): array => []);
    }

    public function test_select_forbids_depends_on_without_options_using(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Select::make('sub')->option('a', 'A')->dependsOn('state')->toSchema();
    }

    public function test_select_forbids_depends_on_self(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Select::make('sub')->optionsUsing(static fn (OptionsContext $ctx): array => [])->dependsOn('sub');
    }

    public function test_select_forbids_duplicate_depends_on(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Select::make('sub')->optionsUsing(static fn (OptionsContext $ctx): array => [])->dependsOn('state', 'state');
    }

    public function test_select_forbids_more_than_ten_depends_on(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Select::make('sub')
            ->optionsUsing(static fn (OptionsContext $ctx): array => [])
            ->dependsOn('f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11');
    }

    public function test_multi_select_sources_and_validation(): void
    {
        $pivot = MultiSelect::make('tag_ids')->belongsToMany('tags', 'name')->searchable();
        $this->assertSame(['relation' => 'tags', 'titleColumn' => 'name'], $pivot->getBelongsToMany());
        $this->assertNull($pivot->getRelationship());
        JsonSchema::assert('MultiSelectField', Json::encode($pivot->toSchema()));

        $server = MultiSelect::make('codes')
            ->optionsUsing(static fn (OptionsContext $ctx): array => [])
            ->dependsOn('state');
        $serverJson = Json::encode($server->toSchema());
        JsonSchema::assert('MultiSelectField', $serverJson);
        $this->assertTrue(json_decode($serverJson, true, 512, JSON_THROW_ON_ERROR)['options_from_server']);
    }

    public function test_multi_select_rejects_empty_source(): void
    {
        $this->expectException(InvalidArgumentException::class);
        MultiSelect::make('allergens')->toSchema();
    }

    public function test_multi_select_forbids_mixing_belongs_to_many_with_options_using(): void
    {
        $this->expectException(InvalidArgumentException::class);
        MultiSelect::make('tag_ids')->belongsToMany('tags', 'name')->optionsUsing(static fn (OptionsContext $ctx): array => []);
    }

    public function test_multi_select_forbids_depends_on_without_options_using(): void
    {
        $this->expectException(InvalidArgumentException::class);
        MultiSelect::make('codes')->option('a', 'A')->dependsOn('state')->toSchema();
    }

    public function test_multi_select_rejects_min_exceeding_max(): void
    {
        $this->expectException(InvalidArgumentException::class);
        MultiSelect::make('allergens')->option('milk', 'Sữa')->minItems(4)->maxItems(2)->toSchema();
    }

    public function test_options_context_holds_readonly_inputs(): void
    {
        $user = new class implements Authenticatable
        {
            public function getAuthIdentifierName(): string
            {
                return 'id';
            }

            public function getAuthIdentifier(): mixed
            {
                return 1;
            }

            public function getAuthPasswordName(): string
            {
                return 'password';
            }

            public function getAuthPassword(): string
            {
                return '';
            }

            public function getRememberToken(): string
            {
                return '';
            }

            public function setRememberToken($value): void {}

            public function getRememberTokenName(): string
            {
                return 'remember_token';
            }
        };

        $ctx = new OptionsContext(
            user: $user,
            locale: Locale::Vi,
            record: '42',
            form: ['kind' => 'drink'],
            item: ['name' => 'Size'],
            itemIndex: [1],
            q: 'tra',
        );

        $this->assertSame($user, $ctx->user);
        $this->assertSame(Locale::Vi, $ctx->locale);
        $this->assertSame('42', $ctx->record);
        $this->assertSame(['kind' => 'drink'], $ctx->form);
        $this->assertSame(['name' => 'Size'], $ctx->item);
        $this->assertSame([1], $ctx->itemIndex);
        $this->assertSame('tra', $ctx->q);
    }

    public function test_file_upload_defaults_and_image_inference(): void
    {
        $upload = FileUpload::make('image_path')->image()->placeholder('ignored');
        $this->assertSame('local', $upload->getDisk());
        $this->assertSame(5120, $upload->getMaxKb());
        $this->assertSame(FileUpload::RASTER_IMAGE_TYPES, $upload->getAcceptedTypes());
        $this->assertSame('tinoleaf/products/image_path', $upload->resolveDirectory('products'));

        $json = Json::encode($upload->toSchema());
        JsonSchema::assert('FileUploadField', $json);
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $this->assertArrayNotHasKey('placeholder', $decoded);
        $this->assertSame(5120, $decoded['max_kb']);
        $this->assertSame(FileUpload::RASTER_IMAGE_TYPES, $decoded['accept']);

        $doc = FileUpload::make('invoice')
            ->acceptedTypes('application/pdf', 'application/zip')
            ->disk('private')
            ->directory('orders/invoices')
            ->maxKb(10240);
        JsonSchema::assert('FileUploadField', Json::encode($doc->toSchema()));
        $this->assertSame('orders/invoices', $doc->resolveDirectory('orders'));
    }

    /** @return iterable<string, array{string}> */
    public static function dangerousMimeTypes(): iterable
    {
        foreach (FileUpload::REFUSED_TYPES as $mime) {
            yield $mime => [$mime];
        }
        yield 'text/csv (unrecognised)' => ['text/csv'];
        yield 'text/plain (unrecognised)' => ['text/plain'];
    }

    #[DataProvider('dangerousMimeTypes')]
    public function test_file_upload_immediately_refuses_dangerous_or_unknown_mimes(string $mime): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('doc')->acceptedTypes($mime);
    }

    public function test_file_upload_rejects_no_types_on_to_schema(): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('doc')->toSchema();
    }

    public function test_file_upload_rejects_pdf_on_image_field(): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('cover')->image()->acceptedTypes('application/pdf');
    }

    public function test_file_upload_rejects_image_after_pdf(): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('cover')->acceptedTypes('application/pdf')->image();
    }

    public function test_file_upload_rejects_max_files_without_multiple(): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('gallery')->image()->maxFiles(3)->toSchema();
    }

    public function test_file_upload_rejects_max_files_above_20(): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('gallery')->image()->multiple()->maxFiles(21);
    }

    public function test_file_upload_rejects_max_kb_above_20480(): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('cover')->image()->maxKb(20481);
    }

    /** @return iterable<string, array{string}> */
    public static function invalidDirectories(): iterable
    {
        foreach (['', '/products', 'products/', '../etc', 'a/../b', 'a//b', 'Products', 'a b', 'a\\b', "products\n"] as $dir) {
            yield $dir === '' ? 'empty' : $dir => [$dir];
        }
    }

    #[DataProvider('invalidDirectories')]
    public function test_file_upload_rejects_unsafe_directories(string $directory): void
    {
        $this->expectException(InvalidArgumentException::class);
        FileUpload::make('cover')->image()->directory($directory);
    }

    public function test_file_upload_accepts_safe_directories(): void
    {
        foreach (['products', 'shop/products-2026', 'a_b/c'] as $dir) {
            $this->assertTrue(FileUpload::isValidDirectory($dir), $dir);
        }
    }
}
