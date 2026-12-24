<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class ValidationTextTest extends TestCase
{
    /** @var list<string> */
    private const array FRAMEWORK_DEFAULT_TEMPLATES = [
        'The :attribute failed to upload.',
        'The :attribute field and :other must be different.',
        'The :attribute field confirmation does not match.',
        'The :attribute field contains an unauthorized value.',
        'The :attribute field format is invalid.',
        'The :attribute field has a duplicate value.',
        'The :attribute field has invalid image dimensions.',
        'The :attribute field is invalid.',
        'The :attribute field is missing a required value.',
        'The :attribute field is prohibited unless :other is in :values.',
        'The :attribute field is prohibited when :other is :value.',
        'The :attribute field is prohibited when :other is accepted.',
        'The :attribute field is prohibited when :other is declined.',
        'The :attribute field is prohibited.',
        'The :attribute field is required unless :other is in :values.',
        'The :attribute field is required when :other is :value.',
        'The :attribute field is required when :other is accepted.',
        'The :attribute field is required when :other is declined.',
        'The :attribute field is required when :values are present.',
        'The :attribute field is required when :values is not present.',
        'The :attribute field is required when :values is present.',
        'The :attribute field is required when none of :values are present.',
        'The :attribute field is required.',
        'The :attribute field must be :digits digits.',
        'The :attribute field must be :size characters.',
        'The :attribute field must be :size kilobytes.',
        'The :attribute field must be :size.',
        'The :attribute field must be a date after :date.',
        'The :attribute field must be a date after or equal to :date.',
        'The :attribute field must be a date after or equal to today.',
        'The :attribute field must be a date after today.',
        'The :attribute field must be a date before :date.',
        'The :attribute field must be a date before or equal to :date.',
        'The :attribute field must be a date before or equal to today.',
        'The :attribute field must be a date before today.',
        'The :attribute field must be a date equal to :date.',
        'The :attribute field must be a file of type: :values.',
        'The :attribute field must be a file.',
        'The :attribute field must be a finite number.',
        'The :attribute field must be a list.',
        'The :attribute field must be a multiple of :value.',
        'The :attribute field must be a number.',
        'The :attribute field must be a single character.',
        'The :attribute field must be a string.',
        'The :attribute field must be a valid Base64 string.',
        'The :attribute field must be a valid IP address.',
        'The :attribute field must be a valid IPv4 address.',
        'The :attribute field must be a valid IPv6 address.',
        'The :attribute field must be a valid JSON string.',
        'The :attribute field must be a valid MAC address.',
        'The :attribute field must be a valid ULID.',
        'The :attribute field must be a valid URL.',
        'The :attribute field must be a valid UUID.',
        'The :attribute field must be a valid date.',
        'The :attribute field must be a valid email address.',
        'The :attribute field must be a valid hexadecimal color.',
        'The :attribute field must be a valid timezone.',
        'The :attribute field must be accepted when :other is :value.',
        'The :attribute field must be accepted.',
        'The :attribute field must be an array.',
        'The :attribute field must be an image.',
        'The :attribute field must be an integer.',
        'The :attribute field must be at least :min characters.',
        'The :attribute field must be at least :min kilobytes.',
        'The :attribute field must be at least :min.',
        'The :attribute field must be between :min and :max characters.',
        'The :attribute field must be between :min and :max digits.',
        'The :attribute field must be between :min and :max kilobytes.',
        'The :attribute field must be between :min and :max.',
        'The :attribute field must be declined when :other is :value.',
        'The :attribute field must be declined.',
        'The :attribute field must be encoded in :encoding.',
        'The :attribute field must be greater than :value characters.',
        'The :attribute field must be greater than :value kilobytes.',
        'The :attribute field must be greater than :value.',
        'The :attribute field must be greater than or equal to :value characters.',
        'The :attribute field must be greater than or equal to :value kilobytes.',
        'The :attribute field must be greater than or equal to :value.',
        'The :attribute field must be less than :value characters.',
        'The :attribute field must be less than :value kilobytes.',
        'The :attribute field must be less than :value.',
        'The :attribute field must be less than or equal to :value characters.',
        'The :attribute field must be less than or equal to :value kilobytes.',
        'The :attribute field must be less than or equal to :value.',
        'The :attribute field must be lowercase.',
        'The :attribute field must be missing unless :other is :value.',
        'The :attribute field must be missing when :other is :value.',
        'The :attribute field must be missing when :values are present.',
        'The :attribute field must be missing when :values is present.',
        'The :attribute field must be missing.',
        'The :attribute field must be present unless :other is :value.',
        'The :attribute field must be present when :other is :value.',
        'The :attribute field must be present when :values are present.',
        'The :attribute field must be present when :values is present.',
        'The :attribute field must be present.',
        'The :attribute field must be true or false.',
        'The :attribute field must be uppercase.',
        'The :attribute field must contain :size items.',
        'The :attribute field must contain at least one letter.',
        'The :attribute field must contain at least one number.',
        'The :attribute field must contain at least one of the following keys: :values.',
        'The :attribute field must contain at least one symbol.',
        'The :attribute field must contain at least one uppercase and one lowercase letter.',
        'The :attribute field must contain entries for: :values.',
        'The :attribute field must end with one of the following: :values.',
        'The :attribute field must exist in :other.',
        'The :attribute field must have :decimal decimal places.',
        'The :attribute field must have :value items or more.',
        'The :attribute field must have a value.',
        'The :attribute field must have at least :min digits.',
        'The :attribute field must have at least :min items.',
        'The :attribute field must have between :min and :max items.',
        'The :attribute field must have less than :value items.',
        'The :attribute field must have more than :value items.',
        'The :attribute field must have one of the following extensions: :values.',
        'The :attribute field must match :other.',
        'The :attribute field must match the format :format.',
        'The :attribute field must not be greater than :max bytes.',
        'The :attribute field must not be greater than :max characters.',
        'The :attribute field must not be greater than :max kilobytes.',
        'The :attribute field must not be greater than :max.',
        'The :attribute field must not contain any of the following: :values.',
        'The :attribute field must not end with one of the following: :values.',
        'The :attribute field must not have more than :max digits.',
        'The :attribute field must not have more than :max items.',
        'The :attribute field must not have more than :value items.',
        'The :attribute field must not start with one of the following: :values.',
        'The :attribute field must only contain letters and numbers.',
        'The :attribute field must only contain letters, numbers, dashes, and underscores.',
        'The :attribute field must only contain letters.',
        'The :attribute field must only contain single-byte alphanumeric characters and symbols.',
        'The :attribute field must only contain the following keys: :values.',
        'The :attribute field must start with one of the following: :values.',
        'The :attribute field prohibits :other from being present.',
        'The :attribute has already been taken.',
        'The given :attribute has appeared in a data leak. Please choose a different :attribute.',
        'The password is incorrect.',
        'The selected :attribute is invalid.',
    ];

    public function test_every_framework_default_template_has_vietnamese_translation(): void
    {
        $this->assertCount(138, self::FRAMEWORK_DEFAULT_TEMPLATES);

        $placeholders = [
            ':attribute', ':Attribute', ':min', ':max', ':size', ':values', ':value',
            ':other', ':date', ':digits', ':decimal', ':format', ':encoding',
        ];
        $substitutions = [
            [':min', '3'],
            [':max', '12'],
            [':size', '5'],
            [':values', 'a, b'],
            [':value', '8'],
            [':other', 'status'],
            [':date', '2026-01-01'],
            [':digits', '6'],
            [':decimal', '2'],
            [':format', 'Y-m-d'],
            [':encoding', 'utf-8'],
        ];

        foreach (self::FRAMEWORK_DEFAULT_TEMPLATES as $tmpl) {
            $sample = self::renderSample($tmpl);
            $this->assertSame($sample, ValidationText::message(Locale::En, 'Tiêu đề', $sample));

            $got = ValidationText::message(Locale::Vi, 'Tiêu đề', $sample);
            $this->assertNotSame($sample, $got, "Untranslated template: {$tmpl}");

            foreach ($placeholders as $ph) {
                $this->assertStringNotContainsString($ph, $got, "Unresolved placeholder {$ph} in {$got}");
            }

            if (str_contains($tmpl, ':attribute')) {
                $this->assertTrue(
                    str_contains($got, 'Tiêu đề') || str_contains($got, 'tiêu đề'),
                    "Missing label in {$got} for {$tmpl}",
                );
            }

            foreach ($substitutions as [$token, $val]) {
                if (self::hasPlaceholder($tmpl, $token)) {
                    $this->assertStringContainsString($val, $got, "Missing {$token}={$val} in {$got} for {$tmpl}");
                }
            }
        }
    }

    public function test_validation_message_edge_cases(): void
    {
        $cases = [
            [Locale::Vi, 'Tên sản phẩm', 'The name field is required.', 'Nhập tên sản phẩm.'],
            [Locale::Vi, 'SKU', 'The sku field is required.', 'Nhập SKU.'],
            [Locale::Vi, 'SKU', 'The sku has already been taken.', 'SKU đã có, hãy dùng giá trị khác.'],
            [Locale::Vi, 'Đường dẫn', 'The slug field is required.', 'Nhập đường dẫn.'],
            [Locale::Vi, 'Đường dẫn', 'The slug has already been taken.', 'Đường dẫn đã có, hãy dùng giá trị khác.'],
            [Locale::Vi, '', 'The sku has already been taken.', 'Sku đã có, hãy dùng giá trị khác.'],
            [Locale::Vi, 'Lý do hủy', 'The reason field must be at least 10 characters.', 'Lý do hủy cần ít nhất 10 ký tự.'],
            [Locale::Vi, 'Lý do hủy', 'The reason field must not be greater than 500 characters.', 'Lý do hủy dài tối đa 500 ký tự.'],
            [Locale::Vi, 'Email', 'The email field must be a valid email address.', 'Email chưa đúng dạng email.'],
            [Locale::Vi, 'Giá bán', 'The price field must be a number.', 'Giá bán phải là số.'],
            [Locale::Vi, 'Tuỳ chọn', 'The options field must not have more than limit items.', 'Tuỳ chọn có tối đa limit mục.'],
            [Locale::Vi, 'Ghi chú', 'The ghi chú field must start with one of the following: Bánh, :attribute.', 'Ghi chú phải bắt đầu bằng một trong các giá trị: Bánh, :attribute.'],
            [Locale::Vi, 'Mật khẩu', 'The given password has appeared in a data leak. Please choose a different password.', 'Mật khẩu này từng xuất hiện trong vụ lộ dữ liệu, hãy chọn mật khẩu khác.'],
            [Locale::Vi, 'SKU', 'Mã sản phẩm đã có.', 'Mã sản phẩm đã có.'],
            [Locale::Vi, 'Danh mục', 'Lựa chọn này không có trong danh sách.', 'Lựa chọn này không có trong danh sách.'],
            [Locale::Vi, 'SKU', 'The sku field must be a slug.', 'The sku field must be a slug.'],
            [Locale::Vi, 'Mật khẩu', 'The password is too common.', 'The password is too common.'],
            [Locale::Vi, 'Màu', 'The color field must be between red and blue.', 'The color field must be between red and blue.'],
            [Locale::En, 'SKU', 'The sku has already been taken.', 'The sku has already been taken.'],
        ];

        foreach ($cases as [$locale, $label, $in, $want]) {
            $this->assertSame($want, ValidationText::message($locale, $label, $in));
        }
    }

    public function test_panel_validation_locale_vi(): void
    {
        [$admin, $staff, $cakesId, $internalId, $secondProductId] = $this->seedValidationShop(Locale::Vi);

        $missing = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'category_id' => $cakesId,
            'price' => 100,
        ]);
        $missing->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $missing->getContent());
        $this->assertSame(['Nhập tên sản phẩm.'], $errs['name'] ?? null);
        $this->assertSame(['Nhập SKU.'], $errs['sku'] ?? null);

        $taken = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh mới',
            'sku' => 'BK-01',
            'category_id' => $cakesId,
            'price' => 100,
        ]);
        $taken->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $taken->getContent());
        $this->assertSame(['SKU đã có, hãy dùng giá trị khác.'], $errs['sku'] ?? null);

        $bounds = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'ab',
            'sku' => 'BK-02',
            'category_id' => $cakesId,
            'price' => -5,
            'note' => 'quá dài rồi',
            'options' => ['123456'],
        ]);
        $bounds->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $bounds->getContent());
        $this->assertSame(['Tên sản phẩm cần ít nhất 3 ký tự.'], $errs['name'] ?? null);
        $this->assertSame(['Giá bán phải lớn hơn hoặc bằng 0.'], $errs['price'] ?? null);
        $this->assertSame(['Ghi chú riêng của app tối đa 5 ký tự.'], $errs['note'] ?? null);
        $this->assertSame(['Tuỳ chọn dài tối đa 5 ký tự.'], $errs['options.0'] ?? null);

        $upper = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh kem rất dài',
            'sku' => 'BK-03',
            'category_id' => $cakesId,
            'price' => 2000,
        ]);
        $upper->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $upper->getContent());
        $this->assertSame(['Tên sản phẩm dài tối đa 12 ký tự.'], $errs['name'] ?? null);
        $this->assertSame(['Giá bán không được lớn hơn 1000.'], $errs['price'] ?? null);

        $patchDup = $this->actingAs($admin)->patchJson('/admin/_records/products/'.$secondProductId, [
            'sku' => 'BK-01',
        ]);
        $patchDup->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $patchDup->getContent());
        $this->assertSame(['SKU đã có, hãy dùng giá trị khác.'], $errs['sku'] ?? null);

        // Staff cannot select internal category outside CategoryResource::query($staff).
        $choice = $this->actingAs($staff)->postJson('/admin/_records/products', [
            'name' => 'Bánh mới',
            'sku' => 'ST-01',
            'category_id' => $internalId,
            'price' => 100,
        ]);
        $choice->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $choice->getContent());
        $this->assertSame(['Lựa chọn này không có trong danh sách.'], $errs['category_id'] ?? null);

        // Action dialog & nested error paths with stripDataPrefix = true.
        $dialogLabels = ValidationText::fieldLabels([
            Textarea::make('reason')->label('Lý do hủy')->required(),
            TextInput::make('items')->label('Danh sách món'),
        ]);
        $translatedDialog = ValidationText::translateErrors(
            Locale::Vi,
            [
                'data.reason' => [
                    'The data.reason field is required.',
                    'The data.reason field must be at least 10 characters.',
                ],
                'items.0.name' => ['The items.0.name field is required.'],
                'data.items.1.price' => ['The data.items.1.price field must be at least 5.'],
            ],
            $dialogLabels,
            stripDataPrefix: true,
        );
        $this->assertSame([
            'Nhập lý do hủy.',
            'Lý do hủy cần ít nhất 10 ký tự.',
        ], $translatedDialog['data.reason']);
        $this->assertSame(['Nhập danh sách món.'], $translatedDialog['items.0.name']);
        $this->assertSame(['Danh sách món phải lớn hơn hoặc bằng 5.'], $translatedDialog['data.items.1.price']);
    }

    public function test_panel_validation_locale_en(): void
    {
        [$admin, $staff, $cakesId, $internalId] = $this->seedValidationShop(Locale::En);

        $missing = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'category_id' => $cakesId,
            'price' => 100,
        ]);
        $missing->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $missing->getContent());
        $this->assertSame(['The name field is required.'], $errs['name'] ?? null);
        $this->assertSame(['The sku field is required.'], $errs['sku'] ?? null);

        $taken = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh mới',
            'sku' => 'BK-01',
            'category_id' => $cakesId,
            'price' => 100,
        ]);
        $taken->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $taken->getContent());
        $this->assertSame(['The sku has already been taken.'], $errs['sku'] ?? null);

        $short = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'ab',
            'sku' => 'BK-02',
            'category_id' => $cakesId,
            'price' => 100,
            'note' => 'quá dài rồi',
        ]);
        $short->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $short->getContent());
        $this->assertSame(['The name field must be at least 3 characters.'], $errs['name'] ?? null);
        $this->assertSame(['Ghi chú riêng của app tối đa 5 ký tự.'], $errs['note'] ?? null);

        $choice = $this->actingAs($staff)->postJson('/admin/_records/products', [
            'name' => 'Bánh mới',
            'sku' => 'ST-01',
            'category_id' => $internalId,
            'price' => 100,
        ]);
        $choice->assertStatus(422);
        $errs = $this->decodeValidationErrors((string) $choice->getContent());
        $this->assertSame(['This choice is not in the list.'], $errs['category_id'] ?? null);
    }

    /**
     * @return array{0: User, 1: User, 2: int, 3: int, 4: int}
     */
    private function seedValidationShop(Locale $locale): array
    {
        Schema::create('vt_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('vt_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku')->unique();
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price');
            $table->string('note')->nullable();
            $table->json('options')->nullable();
            $table->timestamps();
        });

        $panel = Panel::make('admin')
            ->path('/admin')
            ->brand('Tiệm bánh Lá')
            ->locale($locale)
            ->access(static fn (Authenticatable $u): bool => in_array((string) ($u->role ?? ''), ['admin', 'staff'], true))
            ->resources([VtProductResource::class, VtCategoryResource::class]);

        $this->registerPanel($panel);

        $cakes = VtCategoryModel::query()->create(['name' => 'Bánh kem']);
        $internal = VtCategoryModel::query()->create(['name' => 'Nội bộ']);

        VtProductModel::query()->create([
            'name' => 'Bánh kem dâu',
            'sku' => 'BK-01',
            'category_id' => $cakes->getKey(),
            'price' => 100,
        ]);
        $secondProduct = VtProductModel::query()->create([
            'name' => 'Bánh mì',
            'sku' => 'BM-01',
            'category_id' => $cakes->getKey(),
            'price' => 50,
        ]);

        return [
            self::makeUser(1, 'admin@example.vn', 'admin'),
            self::makeUser(2, 'staff@example.vn', 'staff'),
            (int) $cakes->getKey(),
            (int) $internal->getKey(),
            (int) $secondProduct->getKey(),
        ];
    }

    private function registerPanel(Panel $panel): void
    {
        $provider = new class($this->app, $panel) extends PanelProvider
        {
            public function __construct($app, private readonly Panel $given)
            {
                parent::__construct($app);
            }

            public function panel(Panel $panel): Panel
            {
                return $this->given;
            }
        };

        $this->app->register($provider, true);
    }

    /**
     * @return array<string, list<string>>
     */
    private function decodeValidationErrors(string $body): array
    {
        JsonSchema::assert('ValidationError', $body);
        /** @var array{errors: array<string, list<string>>} $payload */
        $payload = json_decode($body, true, 512, JSON_THROW_ON_ERROR);

        return $payload['errors'];
    }

    private static function makeUser(int $id, string $email, string $role): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'role' => $role,
        ]);

        return $user;
    }

    private static function renderSample(string $template): string
    {
        return strtr($template, [
            ':attribute' => 'name',
            ':min' => '3',
            ':max' => '12',
            ':size' => '5',
            ':values' => 'a, b',
            ':value' => '8',
            ':other' => 'status',
            ':date' => '2026-01-01',
            ':digits' => '6',
            ':decimal' => '2',
            ':format' => 'Y-m-d',
            ':encoding' => 'utf-8',
        ]);
    }

    private static function hasPlaceholder(string $template, string $token): bool
    {
        $rest = $template;
        while (($idx = strpos($rest, $token)) !== false) {
            $after = substr($rest, $idx + strlen($token));
            if ($after === '' || preg_match('/\A[A-Za-z0-9_]/', $after) !== 1) {
                return true;
            }
            $rest = $after;
        }

        return false;
    }
}

final class VtCategoryModel extends Model
{
    protected $table = 'vt_categories';

    protected $guarded = [];
}

final class VtProductModel extends Model
{
    protected $table = 'vt_products';

    protected $guarded = [];

    protected $casts = [
        'options' => 'array',
    ];
}

final class VtCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array((string) ($user->role ?? ''), ['admin', 'staff'], true);
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->role ?? '') === 'admin';
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }
}

final class VtProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array((string) ($user->role ?? ''), ['admin', 'staff'], true);
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return $this->viewAny($user);
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }
}

final class VtCategoryResource extends Resource
{
    protected static string $model = VtCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = VtCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = VtCategoryModel::query();
        if (($user->role ?? '') === 'staff') {
            $query->where('name', '!=', 'Nội bộ');
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class VtProductResource extends Resource
{
    protected static string $model = VtProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = VtProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return VtProductModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên sản phẩm'))
            ->column(TextColumn::make('sku')->label('SKU'))
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên sản phẩm')->required())
            ->field(TextInput::make('sku')->label('SKU')->required())
            ->field(Select::make('category_id')->label('Danh mục')->relationship(VtCategoryModel::class, 'name')->required())
            ->field(MoneyInput::make('price')->label('Giá bán')->required())
            ->field(TextInput::make('note')->label('Ghi chú'))
            ->field(TextInput::make('options')->label('Tuỳ chọn'));
    }

    public static function rules(?Model $record = null): array
    {
        $uniqueSku = Rule::unique('vt_products', 'sku');
        if ($record !== null) {
            $uniqueSku = $uniqueSku->ignore($record->getKey());
        }

        return [
            'name' => ['required', 'string', 'min:3', 'max:12'],
            'sku' => ['required', 'string', $uniqueSku],
            'category_id' => ['required'],
            'price' => ['required', 'integer', 'min:0', 'max:1000'],
            'note' => [
                'nullable',
                static function (string $attribute, mixed $value, Closure $fail): void {
                    if (is_string($value) && mb_strlen($value, 'UTF-8') > 5) {
                        $fail('Ghi chú riêng của app tối đa 5 ký tự.');
                    }
                },
            ],
            'options' => ['nullable', 'array'],
            'options.*' => ['string', 'max:5'],
        ];
    }
}
