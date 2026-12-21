<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Support\Facades\Validator;
use Tinoleaf\Console\MakeResourceCommand;
use Tinoleaf\Console\Stubs\ResourceStubRenderer;
use Tinoleaf\Console\Support\FieldKind;
use Tinoleaf\Console\Support\InspectedColumn;
use Tinoleaf\Console\Support\InspectedModel;
use Tinoleaf\Console\Support\Lang;
use Tinoleaf\Forms\Form;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Console\Fixtures\Category;
use Tinoleaf\Tests\Console\Fixtures\OddModel;
use Tinoleaf\Tests\Console\Fixtures\Product;
use Tinoleaf\Tests\Console\Fixtures\SchemaHelper;
use Tinoleaf\Tests\Console\Fixtures\User;

/**
 * Ports go/internal/commands/make_resource_test.go: deny-by-default policies, sensitive filtering,
 * column-to-builder mapping, non-overwrite, reserved names, and php -l syntax verification.
 */
final class MakeResourceCommandTest extends ConsoleTestCase
{
    private const string FIXTURE_NS = 'Tinoleaf\\Tests\\Console\\Fixtures';

    protected function setUp(): void
    {
        parent::setUp();

        SchemaHelper::createShopTables();
        SchemaHelper::createOddTables();
    }

    public function test_product_maps_each_kind_of_field_and_passes_php_lint(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--generate' => true])
            ->assertSuccessful()
            ->expectsOutputToContain('Đã tạo app/Tinoleaf/Admin/Resources/ProductResource.php')
            ->expectsOutputToContain('Đã tạo app/Policies/ProductPolicy.php')
            ->expectsOutputToContain('Kiểm lại sku: rules() kiểm unique')
            ->expectsOutputToContain('Quan hệ category_id cần resource của Category trong panel')
            ->expectsOutputToContain('->resource(ProductResource::class)')
            ->expectsOutputToContain('Policy của Product đang từ chối mọi việc');

        $resourcePath = $base.'/app/Tinoleaf/Admin/Resources/ProductResource.php';
        $policyPath = $base.'/app/Policies/ProductPolicy.php';
        $this->assertPhpLintPasses($resourcePath);
        $this->assertPhpLintPasses($policyPath);

        $raw = (string) file_get_contents($resourcePath);
        $code = self::codeOnly($raw);

        foreach ([
            'final class ProductResource extends Resource',
            'protected static string $model = Product::class;',
            "protected static ?string \$slug = 'products';",
            'protected static Icon $icon = Icon::Doc;',
            "protected static string \$label = 'product';",
            "protected static string \$pluralLabel = 'Products';",
            "->column(TextColumn::make('category_id')->relationship(Category::class, 'name'))",
            "->column(TextColumn::make('name')->searchable()->sortable())",
            "->column(TextColumn::make('sku')->searchable()->sortable())",
            "->column(MoneyColumn::make('price')->sortable())",
            "->column(MoneyColumn::make('compare_price')->sortable())",
            "->column(NumberColumn::make('stock'))",
            "->column(ToggleColumn::make('is_visible'))",
            "->field(Select::make('category_id')->relationship(Category::class, 'name')->required())",
            "->field(TextInput::make('name')->required())",
            "->field(TextInput::make('sku')->required())",
            "->field(MoneyInput::make('price')->required())",
            "->field(MoneyInput::make('compare_price'))",
            "->field(NumberInput::make('stock'))",
            "->field(Toggle::make('is_visible'))",
            "->field(Textarea::make('description'))",
            "'category_id' => ['required', Rule::exists('categories', 'id')],",
            "'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore(\$record)],",
            "'price' => ['required', 'integer', 'min:0'],",
            "'compare_price' => ['nullable', 'integer', 'min:0'],",
            "'description' => ['nullable', 'string', 'max:10000'],",
        ] as $expected) {
            $this->assertStringContainsString($expected, $code);
        }

        // Description is long text: must NOT appear as a table column.
        $this->assertStringNotContainsString("TextColumn::make('description')", $code);
        // App-managed columns stay out of code and appear in header left-out list.
        $this->assertStringContainsString(' * - id: app tự đặt', $raw);
        $this->assertStringContainsString(' * - created_at: app tự đặt', $raw);
        $this->assertStringContainsString(' * - updated_at: app tự đặt', $raw);
    }

    public function test_policy_refuses_all_five_abilities_statically_and_at_runtime(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--generate' => true])->assertSuccessful();

        $raw = (string) file_get_contents($base.'/app/Policies/ProductPolicy.php');
        $code = self::codeOnly($raw);

        $this->assertSame(5, substr_count($code, 'return false;'));
        $this->assertStringNotContainsString('return true;', $code);
        $this->assertSame(5, substr_count($raw, '// TODO(tinoleaf):'));

        // Load generated policy class at runtime and verify every ability returns false.
        $uniqueClass = 'ProductPolicyRuntime'.bin2hex(random_bytes(4));
        $evalSource = str_replace(
            ['<?php', 'namespace App\\Policies;', 'final class ProductPolicy'],
            ['', 'namespace Tinoleaf\\Tests\\Console\\Generated;', 'final class '.$uniqueClass],
            $raw,
        );
        eval($evalSource);

        $fqcn = 'Tinoleaf\\Tests\\Console\\Generated\\'.$uniqueClass;
        $policy = new $fqcn;
        $user = new User;
        $user->is_admin = true;
        $record = new Product;

        $this->assertFalse($policy->viewAny($user));
        $this->assertFalse($policy->view($user, $record));
        $this->assertFalse($policy->create($user));
        $this->assertFalse($policy->update($user, $record));
        $this->assertFalse($policy->delete($user, $record));
    }

    public function test_soft_deletes_model_generates_seven_false_policy_methods_and_trash_actions(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'OddModel', '--generate' => true, '--lang' => 'en'])
            ->assertSuccessful()
            ->expectsOutputToContain('Check reviewer_email:')
            ->expectsOutputToContain('Check metric_id:');

        $resourcePath = $base.'/app/Tinoleaf/Admin/Resources/OddModelResource.php';
        $policyPath = $base.'/app/Policies/OddModelPolicy.php';
        $this->assertPhpLintPasses($resourcePath);
        $this->assertPhpLintPasses($policyPath);

        $resourceRaw = (string) file_get_contents($resourcePath);
        $resourceCode = self::codeOnly($resourceRaw);

        // Soft delete table actions included.
        $this->assertStringContainsString('->restoreAction()', $resourceCode);
        $this->assertStringContainsString('->forceDeleteAction()', $resourceCode);
        $this->assertStringContainsString('->bulkRestoreAction()', $resourceCode);
        $this->assertStringContainsString('->bulkForceDeleteAction()', $resourceCode);

        // Date, datetime, relation with title (creator_id -> Author::title), fallback without title (metric_id), custom owner_key (reviewer_email).
        $this->assertStringContainsString("DateColumn::make('due_on')->date()->sortable()", $resourceCode);
        $this->assertStringContainsString("DatePicker::make('due_on')->required()", $resourceCode);
        $this->assertStringContainsString("DateTimePicker::make('published_at')", $resourceCode);
        $this->assertStringContainsString("Select::make('creator_id')->relationship(Author::class, 'title')->required()", $resourceCode);
        $this->assertStringContainsString("NumberInput::make('metric_id')->required()", $resourceCode);
        $this->assertStringContainsString("TextInput::make('reviewer_email')", $resourceCode);

        // Hidden, enum, array, binary, primary key, timestamps stayed out of code.
        foreach (['secret_note', 'status', 'meta', 'raw_bytes', 'item_id', 'deleted_at'] as $omitted) {
            $this->assertStringNotContainsString("'{$omitted}'", $resourceCode);
            $this->assertStringContainsString(" * - {$omitted}:", $resourceRaw);
        }

        // Policy has all 7 methods returning false (verified statically and at runtime).
        $policyRaw = (string) file_get_contents($policyPath);
        $policyCode = self::codeOnly($policyRaw);
        $this->assertSame(7, substr_count($policyCode, 'return false;'));
        $this->assertStringNotContainsString('return true;', $policyCode);

        $uniqueClass = 'OddModelPolicyRuntime'.bin2hex(random_bytes(4));
        $evalSource = str_replace(
            ['<?php', 'namespace App\\Policies;', 'final class OddModelPolicy'],
            ['', 'namespace Tinoleaf\\Tests\\Console\\Generated;', 'final class '.$uniqueClass],
            $policyRaw,
        );
        eval($evalSource);

        $fqcn = 'Tinoleaf\\Tests\\Console\\Generated\\'.$uniqueClass;
        $policy = new $fqcn;
        $user = new User;
        $user->is_admin = true;
        $record = new OddModel;

        $this->assertFalse($policy->viewAny($user));
        $this->assertFalse($policy->view($user, $record));
        $this->assertFalse($policy->create($user));
        $this->assertFalse($policy->update($user, $record));
        $this->assertFalse($policy->delete($user, $record));
        $this->assertFalse($policy->restore($user, $record));
        $this->assertFalse($policy->forceDelete($user, $record));
    }

    public function test_sensitive_fields_of_user_never_leak_into_generated_code(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'User', '--generate' => true])
            ->assertSuccessful()
            ->expectsOutputToContain('Kiểm lại mutateFormDataBeforeCreate(): password bắt buộc');

        $resourcePath = $base.'/app/Tinoleaf/Admin/Resources/UserResource.php';
        $policyPath = $base.'/app/Policies/UserPolicy.php';
        $this->assertPhpLintPasses($resourcePath);
        $this->assertPhpLintPasses($policyPath);

        $raw = (string) file_get_contents($resourcePath);
        $code = self::codeOnly($raw);

        foreach (['password', 'remember_token', 'is_admin', 'email_verified_at'] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $code, "Sensitive field {$forbidden} leaked into code");
            $this->assertStringContainsString(" * - {$forbidden}:", $raw);
        }
        $this->assertStringContainsString("TextColumn::make('email')->searchable()->sortable()", $code);
        $this->assertStringContainsString("Rule::unique('users', 'email')->ignore(\$record)", $code);
        $this->assertStringContainsString('public static function mutateFormDataBeforeCreate(', $code);

        // Extended synthetic User with tokens, 2FA, lock, active flags: none leak into code.
        $extended = new InspectedModel(
            className: User::class,
            shortName: 'User',
            table: 'users',
            primaryKey: 'id',
            usesSoftDeletes: false,
            deletedAtColumn: null,
            columns: [
                new InspectedColumn('id', FieldKind::Int, 'integer', primaryKey: true, autoIncrement: true),
                new InspectedColumn('name', FieldKind::String, 'varchar'),
                new InspectedColumn('email', FieldKind::String, 'varchar'),
                new InspectedColumn('email_verified_at', FieldKind::DateTime, 'datetime', nullable: true),
                new InspectedColumn('password', FieldKind::String, 'varchar', hidden: true),
                new InspectedColumn('remember_token', FieldKind::String, 'varchar', nullable: true, hidden: true),
                new InspectedColumn('is_admin', FieldKind::Bool, 'boolean'),
                new InspectedColumn('is_locked', FieldKind::Bool, 'boolean'),
                new InspectedColumn('is_active', FieldKind::Bool, 'boolean'),
                new InspectedColumn('api_token', FieldKind::String, 'varchar', nullable: true),
                new InspectedColumn('two_factor_secret', FieldKind::String, 'varchar', nullable: true, hidden: true),
            ],
        );

        $rendered = ResourceStubRenderer::render('User', 'admin', $extended, [], Lang::Vi, self::FIXTURE_NS, User::class);
        $extCode = self::codeOnly($rendered->resourceSource);
        foreach ([
            'is_admin', 'is_locked', 'is_active', 'password', 'remember_token',
            'api_token', 'two_factor_secret', 'email_verified_at',
        ] as $forbidden) {
            $this->assertStringNotContainsString($forbidden, $extCode, "Extended sensitive {$forbidden} leaked");
        }
    }

    public function test_second_run_never_overwrites_files(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--generate' => true])->assertSuccessful();

        $resourcePath = $base.'/app/Tinoleaf/Admin/Resources/ProductResource.php';
        $policyPath = $base.'/app/Policies/ProductPolicy.php';
        $wantResource = (string) file_get_contents($resourcePath);
        $wantPolicy = (string) file_get_contents($policyPath);

        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--generate' => true, '--lang' => 'en'])
            ->assertSuccessful()
            ->expectsOutputToContain('app/Tinoleaf/Admin/Resources/ProductResource.php exists and was not overwritten.')
            ->expectsOutputToContain('app/Policies/ProductPolicy.php exists and was not overwritten.')
            ->expectsOutputToContain('Tinoleaf resource for Product, from make:tinoleaf-resource.')
            ->expectsOutputToContain('Who may do what with Product.')
            ->expectsOutputToContain('->resource(ProductResource::class)');

        $this->assertSame($wantResource, (string) file_get_contents($resourcePath));
        $this->assertSame($wantPolicy, (string) file_get_contents($policyPath));
    }

    public function test_plain_resource_without_generate_does_not_require_model_and_passes_lint(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'Invoice'])
            ->assertSuccessful();

        $resourcePath = $base.'/app/Tinoleaf/Admin/Resources/InvoiceResource.php';
        $policyPath = $base.'/app/Policies/InvoicePolicy.php';
        $this->assertPhpLintPasses($resourcePath);
        $this->assertPhpLintPasses($policyPath);
        $this->assertPintPasses($base);

        $raw = (string) file_get_contents($resourcePath);
        $this->assertStringContainsString('final class InvoiceResource extends Resource', $raw);
        $this->assertStringContainsString("protected static ?string \$slug = 'invoices';", $raw);
        $this->assertStringContainsString('// TODO(tinoleaf):', $raw);
        $this->assertStringContainsString('return $form;', $raw);
        $this->assertStringContainsString('return [];', $raw);
    }

    public function test_panel_option_places_resource_in_panel_folder_and_keeps_shared_policy(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--generate' => true, '--panel' => 'warehouse'])
            ->assertSuccessful()
            ->expectsOutputToContain('Đã tạo app/Tinoleaf/Warehouse/Resources/ProductResource.php')
            ->expectsOutputToContain('app/Providers/WarehousePanelProvider.php')
            ->expectsOutputToContain('use App\\Tinoleaf\\Warehouse\\Resources\\ProductResource;');

        $this->assertPhpLintPasses($base.'/app/Tinoleaf/Warehouse/Resources/ProductResource.php');
        $this->assertPhpLintPasses($base.'/app/Policies/ProductPolicy.php');
        $this->assertDirectoryDoesNotExist($base.'/app/Tinoleaf/Admin');

        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--panel' => 'back-office', '--lang' => 'en'])
            ->assertSuccessful()
            ->expectsOutputToContain('Created app/Tinoleaf/BackOffice/Resources/ProductResource.php')
            ->expectsOutputToContain('app/Policies/ProductPolicy.php exists and was not overwritten.')
            ->expectsOutputToContain('app/Providers/BackOfficePanelProvider.php');

        $this->assertPhpLintPasses($base.'/app/Tinoleaf/BackOffice/Resources/ProductResource.php');
    }

    public function test_all_shop_and_edge_models_generate_valid_php(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        foreach (['Category', 'Customer', 'Order', 'Product', 'User', 'Author', 'Metric', 'OddModel', 'ToggleFlag', 'SecretOnly'] as $model) {
            $this->artisan('make:tinoleaf-resource', ['model' => $model, '--generate' => true])
                ->assertSuccessful();
            $this->assertPhpLintPasses($base."/app/Tinoleaf/Admin/Resources/{$model}Resource.php");
            $this->assertPhpLintPasses($base."/app/Policies/{$model}Policy.php");
        }
        $this->assertPintPasses($base);

        // ToggleFlag should not import unused Illuminate\Validation\Rule.
        $toggleSrc = (string) file_get_contents($base.'/app/Tinoleaf/Admin/Resources/ToggleFlagResource.php');
        $this->assertStringNotContainsString('use Illuminate\\Validation\\Rule;', $toggleSrc);

        // SecretOnly has zero mapped fields -> empty form and empty rules.
        $secretSrc = (string) file_get_contents($base.'/app/Tinoleaf/Admin/Resources/SecretOnlyResource.php');
        $this->assertStringContainsString('return $form;', self::codeOnly($secretSrc));
        $this->assertStringContainsString('return [];', self::codeOnly($secretSrc));
    }

    public function test_errors_write_nothing(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        // Bad model names.
        foreach (['product', 'order_item', '1Product', 'Order-Item'] as $bad) {
            $this->artisan('make:tinoleaf-resource', ['model' => $bad])
                ->assertExitCode(1)
                ->expectsOutputToContain('Tên model viết như tên lớp');
        }

        // Reserved model names (every imported class or PHP keyword).
        foreach (['Resource', 'Table', 'Form', 'Rule', 'Builder', 'Model', 'Select', 'Self', 'Admin', 'Icon'] as $reserved) {
            $this->artisan('make:tinoleaf-resource', ['model' => $reserved])
                ->assertExitCode(1)
                ->expectsOutputToContain("{$reserved} trùng một tên mà tệp sinh ra đã dùng");
        }

        // Generate without existing model class.
        $this->artisan('make:tinoleaf-resource', ['model' => 'Invoice', '--generate' => true])
            ->assertExitCode(1)
            ->expectsOutputToContain('Không đọc được model');

        $this->artisan('make:tinoleaf-resource', ['model' => 'Invoice', '--generate' => true, '--lang' => 'en'])
            ->assertExitCode(1)
            ->expectsOutputToContain('Cannot inspect model');

        // Invalid lang.
        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--lang' => 'fr'])
            ->assertExitCode(1)
            ->expectsOutputToContain('--lang must be vi or en');

        // Invalid panel slugs.
        foreach (['Warehouse', '../evil', '/warehouse', 'my_panel', '-warehouse', ''] as $badSlug) {
            $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--panel' => $badSlug])
                ->assertExitCode(1)
                ->expectsOutputToContain('--panel phải là slug');
        }

        $this->assertDirectoryDoesNotExist($base.'/app');
    }

    public function test_generated_product_resource_table_form_and_rules_execute_cleanly(): void
    {
        $base = $this->makeTempDir();
        $this->registerConsoleCommand(new MakeResourceCommand($base, self::FIXTURE_NS, User::class));

        $this->artisan('make:tinoleaf-resource', ['model' => 'Product', '--generate' => true])
            ->assertSuccessful();

        $raw = (string) file_get_contents($base.'/app/Tinoleaf/Admin/Resources/ProductResource.php');
        $uniqueClass = 'ProductResourceRuntime'.bin2hex(random_bytes(4));
        $evalSource = str_replace(
            [
                '<?php',
                'namespace App\\Tinoleaf\\Admin\\Resources;',
                "use Tinoleaf\\Resource;\n",
                'final class ProductResource extends Resource',
            ],
            [
                '',
                'namespace Tinoleaf\\Tests\\Console\\Generated;',
                '',
                'final class '.$uniqueClass,
            ],
            $raw,
        );
        eval($evalSource);

        $fqcn = 'Tinoleaf\\Tests\\Console\\Generated\\'.$uniqueClass;
        $tableSchema = $fqcn::table(Table::make())->toSchema();
        $formSchema = $fqcn::form(Form::make())->toSchema();

        $this->assertCount(7, $tableSchema->columns);
        $this->assertCount(1, $formSchema->sections);
        $this->assertCount(8, $formSchema->sections[0]->fields);

        // Verify generated rules() with Laravel Validator (create + update unique ignore).
        $category = new Category;
        $category->forceFill(['name' => 'Cakes', 'slug' => 'cakes'])->save();

        $createValidator = Validator::make([
            'category_id' => $category->id,
            'name' => 'Matcha Cake',
            'sku' => 'CAKE-01',
            'price' => 120000,
            'stock' => 5,
            'is_visible' => true,
        ], $fqcn::rules());
        $this->assertTrue($createValidator->passes(), json_encode($createValidator->errors()->toArray()) ?: '');

        // Persist product and verify unique rule rejects duplicate on create, but allows same sku on update.
        $product = new Product;
        $product->forceFill([
            'category_id' => $category->id,
            'name' => 'Matcha Cake',
            'sku' => 'CAKE-01',
            'price' => 120000,
            'stock' => 5,
            'is_visible' => true,
        ])->save();

        $dupValidator = Validator::make([
            'category_id' => $category->id,
            'name' => 'Other Cake',
            'sku' => 'CAKE-01',
            'price' => 100000,
            'stock' => 1,
            'is_visible' => true,
        ], $fqcn::rules());
        $this->assertTrue($dupValidator->fails());
        $this->assertTrue($dupValidator->errors()->has('sku'));

        $updateValidator = Validator::make([
            'category_id' => $category->id,
            'name' => 'Matcha Cake Updated',
            'sku' => 'CAKE-01',
            'price' => 150000,
            'stock' => 10,
            'is_visible' => true,
        ], $fqcn::rules($product));
        $this->assertTrue($updateValidator->passes(), json_encode($updateValidator->errors()->toArray()) ?: '');
    }
}
