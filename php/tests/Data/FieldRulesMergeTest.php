<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class FieldRulesMergeTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('frm_articles');
        Schema::create('frm_articles', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('slug');
            $table->text('summary')->nullable();
            $table->double('weight')->nullable();
            $table->bigInteger('price');
            $table->boolean('featured')->default(false);
            $table->string('kind');
            $table->string('tier');
            $table->longText('allergens')->nullable();
            $table->longText('channels')->nullable();
            $table->longText('tags')->nullable();
            $table->string('due_on')->nullable();
            $table->dateTime('published_at')->nullable();
        });

        $panel = Panel::make('admin')
            ->path('/admin')
            ->access(static fn (): bool => true)
            ->resource(FrmArticleResource::class);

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

    public function test_required_is_preserved_when_resource_rules_exist_for_field(): void
    {
        $admin = self::makeAdmin();

        // `title` has `['min:3']` and `slug` has `[Rule::unique(...)]` in Resource::rules() without `'required'`,
        // while `form()` marks both `->required()`. Omitting them on POST must fail with 422 `required`.
        $missing = $this->actingAs($admin)->postJson('/admin/_records/articles', [
            'price' => 50_000,
            'kind' => 'news',
            'tier' => 'pro',
        ]);
        $missing->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $missing->getContent());
        $this->assertSame(['Nhập tiêu đề.'], $missing->json('errors.title'));
        $this->assertSame(['Nhập đường dẫn.'], $missing->json('errors.slug'));

        // Resource::rules() min:3 AND Field::maxLength(10) AND Field::rules('alpha_dash') all merge together.
        $tooShort = $this->actingAs($admin)->postJson('/admin/_records/articles', [
            'title' => 'ab',
            'slug' => 'bad slug!',
            'price' => 50_000,
            'kind' => 'news',
            'tier' => 'pro',
        ]);
        $tooShort->assertStatus(422);
        $this->assertSame(['Tiêu đề cần ít nhất 3 ký tự.'], $tooShort->json('errors.title'));
        $this->assertArrayHasKey('slug', $tooShort->json('errors'));
    }

    public function test_every_field_builder_constraint_is_validated_and_merged_like_go(): void
    {
        $admin = self::makeAdmin();

        // 1. TextInput maxLength(10), Textarea maxLength(20), NumberInput min(0.5)/max(10.5),
        //    MoneyInput min(1000)/max(500000), Toggle boolean, Select options, Radio options.
        $badScalars = $this->actingAs($admin)->postJson('/admin/_records/articles', [
            'title' => 'Tiêu đề quá dài 123',
            'slug' => 'bai-viet-1',
            'summary' => 'Tóm tắt này vượt quá hai mươi ký tự',
            'weight' => 0.1,
            'price' => 500,
            'featured' => 'khong-phai-bool',
            'kind' => 'ngoai-danh-sach',
            'tier' => 'ngoai-hang',
            'due_on' => '2026-02-30',
            'published_at' => '2026-12-21 13:00:00',
        ]);
        $badScalars->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badScalars->getContent());
        $this->assertSame(['Tiêu đề dài tối đa 10 ký tự.'], $badScalars->json('errors.title'));
        $this->assertSame(['Tóm tắt dài tối đa 20 ký tự.'], $badScalars->json('errors.summary'));
        $this->assertSame(['Khối lượng phải lớn hơn hoặc bằng 0.5.'], $badScalars->json('errors.weight'));
        $this->assertSame(['Giá phải lớn hơn hoặc bằng 1000.'], $badScalars->json('errors.price'));
        $this->assertSame(['Nổi bật phải là đúng hoặc sai.'], $badScalars->json('errors.featured'));
        $this->assertSame(['Giá trị đã chọn của phân loại không hợp lệ.'], $badScalars->json('errors.kind'));
        $this->assertSame(['Giá trị đã chọn của hạng mục không hợp lệ.'], $badScalars->json('errors.tier'));
        $this->assertSame(['Hạn chót phải đúng định dạng Y-m-d.'], $badScalars->json('errors.due_on'));
        $this->assertSame(['Xuất bản lúc chưa đúng dạng ngày.'], $badScalars->json('errors.published_at'));

        // Upper bounds on NumberInput & MoneyInput, and MultiSelect / CheckboxList / TagsInput constraints.
        $badArrays = $this->actingAs($admin)->postJson('/admin/_records/articles', [
            'title' => 'Bài viết',
            'slug' => 'bai-viet-2',
            'weight' => 12.0,
            'price' => 600_000,
            'kind' => 'news',
            'tier' => 'basic',
            'allergens' => ['milk'], // minItems(2)
            'channels' => ['web', 'pos', 'app'], // maxItems(2) & 'app' not in static options
            'tags' => ['a', 'b', 'the-qua-dai'], // maxItems(2) & maxTagLength(5)
        ]);
        $badArrays->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badArrays->getContent());
        $this->assertSame(['Khối lượng không được lớn hơn 10.5.'], $badArrays->json('errors.weight'));
        $this->assertSame(['Giá không được lớn hơn 500000.'], $badArrays->json('errors.price'));
        $this->assertSame(['Chất dị ứng cần ít nhất 2 mục.'], $badArrays->json('errors.allergens'));
        $this->assertSame(['Kênh phát hành có tối đa 2 mục.'], $badArrays->json('errors.channels'));
        $this->assertSame(['Giá trị đã chọn của kênh phát hành không hợp lệ.'], $badArrays->json('errors')['channels.2'] ?? null);
        $this->assertSame(['Thẻ có tối đa 2 mục.'], $badArrays->json('errors.tags'));
        $this->assertSame(['Thẻ dài tối đa 5 ký tự.'], $badArrays->json('errors')['tags.2'] ?? null);

        // Valid payload passes all builder + Resource::rules() constraints; PATCH omits required fields cleanly.
        $ok = $this->actingAs($admin)->postJson('/admin/_records/articles', [
            'title' => 'Hợp lệ',
            'slug' => 'hop-le-1',
            'summary' => 'Ngắn gọn',
            'weight' => 2.5,
            'price' => 120_000,
            'featured' => true,
            'kind' => 'guide',
            'tier' => 'pro',
            'allergens' => ['milk', 'egg'],
            'channels' => ['web'],
            'tags' => ['banh', 'moi'],
            'due_on' => '2026-12-25',
            'published_at' => '2026-12-25T09:00:00+07:00',
        ]);
        $ok->assertStatus(201);
        $key = (string) $ok->json('key');

        // Duplicate unique slug from Resource::rules() is still enforced alongside builder rules.
        $dupSlug = $this->actingAs($admin)->postJson('/admin/_records/articles', [
            'title' => 'Bài hai',
            'slug' => 'hop-le-1',
            'price' => 10_000,
            'kind' => 'news',
            'tier' => 'basic',
        ]);
        $dupSlug->assertStatus(422);
        $this->assertSame(['Đường dẫn đã có, hãy dùng giá trị khác.'], $dupSlug->json('errors.slug'));

        // Partial PATCH omitting required fields succeeds, while PATCH with blank required field fails 422.
        $this->actingAs($admin)->patchJson('/admin/_records/articles/'.$key, [
            'summary' => 'Đã cập nhật',
        ])->assertOk();

        $blankRequiredPatch = $this->actingAs($admin)->patchJson('/admin/_records/articles/'.$key, [
            'title' => '',
        ]);
        $blankRequiredPatch->assertStatus(422);
        $this->assertSame(['Nhập tiêu đề.'], $blankRequiredPatch->json('errors.title'));
    }

    private static function makeAdmin(): User
    {
        $user = new User;
        $user->forceFill(['id' => 1, 'name' => 'Admin', 'email' => 'admin@example.vn']);

        return $user;
    }
}

final class FrmArticleModel extends Model
{
    protected $table = 'frm_articles';

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'price' => 'integer',
            'weight' => 'float',
            'featured' => 'boolean',
            'allergens' => 'array',
            'channels' => 'array',
            'tags' => 'array',
            'published_at' => 'datetime',
        ];
    }
}

final class FrmArticlePolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, FrmArticleModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, FrmArticleModel $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, FrmArticleModel $record): bool
    {
        return true;
    }
}

final class FrmArticleResource extends Resource
{
    protected static string $model = FrmArticleModel::class;

    protected static ?string $policy = FrmArticlePolicy::class;

    protected static ?string $slug = 'articles';

    protected static Icon $icon = Icon::Doc;

    protected static string $label = 'bài viết';

    protected static string $pluralLabel = 'Bài viết';

    public static function query(Authenticatable $user): Builder
    {
        return FrmArticleModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title')->label('Tiêu đề'));
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->label('Tiêu đề')->required()->maxLength(10))
            ->field(TextInput::make('slug')->label('Đường dẫn')->required()->maxLength(30)->rules('alpha_dash'))
            ->field(Textarea::make('summary')->label('Tóm tắt')->maxLength(20))
            ->field(NumberInput::make('weight')->label('Khối lượng')->min(0.5)->max(10.5))
            ->field(MoneyInput::make('price')->label('Giá')->required()->min(1000)->max(500_000))
            ->field(Toggle::make('featured')->label('Nổi bật'))
            ->field(Select::make('kind')->label('Phân loại')->required()->options(['news' => 'Tin tức', 'guide' => 'Hướng dẫn']))
            ->field(Radio::make('tier')->label('Hạng mục')->required()->options(['basic' => 'Cơ bản', 'pro' => 'Chuyên nghiệp']))
            ->field(MultiSelect::make('allergens')->label('Chất dị ứng')->options(['milk' => 'Sữa', 'egg' => 'Trứng', 'nut' => 'Hạt'])->minItems(2)->maxItems(3))
            ->field(CheckboxList::make('channels')->label('Kênh phát hành')->options(['web' => 'Web', 'pos' => 'POS'])->minItems(1)->maxItems(2))
            ->field(TagsInput::make('tags')->label('Thẻ')->maxItems(2)->maxTagLength(5))
            ->field(DatePicker::make('due_on')->label('Hạn chót'))
            ->field(DateTimePicker::make('published_at')->label('Xuất bản lúc'));
    }

    public static function rules(?Model $record = null): array
    {
        $slugUnique = Rule::unique('frm_articles', 'slug');
        if ($record !== null) {
            $slugUnique = $slugUnique->ignore($record->getKey());
        }

        // Deliberately omits `required` and omits every builder rule so mergeFieldRules() must supply them.
        return [
            'title' => ['min:3'],
            'slug' => [$slugUnique],
        ];
    }
}
