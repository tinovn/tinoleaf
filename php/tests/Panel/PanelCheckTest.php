<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Panel;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Gate;
use Tinoleaf\ContextPicker;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Http\Controllers\ShellController;
use Tinoleaf\LoginHero;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tests\TestCase;

final class PanelCheckTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Gate::policy(CheckCategoryModel::class, CheckAllowAllPolicy::class);
        Gate::policy(CheckProductModel::class, CheckAllowAllPolicy::class);
    }

    public function test_panel_mistakes_throw_configuration_exception(): void
    {
        $shortPasswordProfile = new class
        {
            public function getPasswordMinLength(): int
            {
                return 6;
            }
        };

        $colonIssuerProfile = new class
        {
            public function getPasswordMinLength(): int
            {
                return 12;
            }

            public function getTwoFactorIssuer(): string
            {
                return 'Tiệm: Lá';
            }
        };

        $validProfile = new class
        {
            public function getPasswordMinLength(): int
            {
                return 12;
            }
        };

        $cases = [
            'no access' => [Panel::make('admin'), 'no access(..)'],
            'bad id' => [self::basePanel()->id('Admin'), 'the id must use lowercase letters'],
            'bad path' => [self::basePanel()->path('/Admin'), 'path `/Admin`'],
            'vendor path' => [self::basePanel()->path('/vendor/tinoleaf'), 'is under `/vendor`'],
            'vendor root' => [self::basePanel()->path('/vendor'), 'is under `/vendor`'],
            'bad brand color' => [self::basePanel()->brandColor('1a40a0'), 'brand colour `1a40a0`'],
            'bad time zone' => [self::basePanel()->timezone('Saigon'), 'time zone `Saigon`'],
            'offset time zone' => [self::basePanel()->timezone('+07:00'), 'time zone `+07:00`'],
            'bad slug' => [self::basePanel()->resource(CheckBadSlugResource::class), 'slug `Products`'],
            'same slug' => [
                self::basePanel()->resource(CheckCategoryResource::class)->resource(CheckDuplicateSlugProductResource::class),
                'two resources use the slug `categories`',
            ],
            'profile slug' => [
                self::basePanel()->profile($validProfile)->resource(CheckProfileSlugResource::class),
                'the slug `profile` is the profile page\'s',
            ],
            'same model' => [
                self::basePanel()->resource(CheckProductResource::class)->resource(CheckDuplicateModelResource::class),
                'a model has one resource in a panel',
            ],
            'environment label too long' => [
                self::basePanel()->environmentLabel(str_repeat('a', 41)),
                'EnvironmentLabel must be 1 to 40 characters',
            ],
            'environment label blank' => [
                self::basePanel()->environmentLabel('   '),
                'EnvironmentLabel must be 1 to 40 characters',
            ],
            'empty global search placeholder' => [
                self::basePanel()->globalSearchPlaceholder('   '),
                'GlobalSearchPlaceholder cannot be empty',
            ],
            'poll seconds without database notifications' => [
                self::basePanel()->notificationsPollSeconds(60),
                'NotificationsPollSeconds without DatabaseNotifications()',
            ],
            'poll seconds out of range' => [
                self::basePanel()->databaseNotifications()->notificationsPollSeconds(5),
                'NotificationsPollSeconds(5) must be 30 to 300',
            ],
            'short password' => [
                self::basePanel()->profile($shortPasswordProfile),
                'PasswordMinLength(6) must be 8 to 128',
            ],
            'issuer colon' => [
                self::basePanel()->profile($colonIssuerProfile),
                'TwoFactor(issuer) needs 1 to 60 characters without `:`',
            ],
            'missing resource policy' => [
                self::basePanel()->resource(CheckMissingPolicyResource::class),
                'no Policy found',
            ],
            'incomplete resource policy' => [
                self::basePanel()->resource(CheckIncompletePolicyResource::class),
                'no `delete` policy method',
            ],
            'global search bad identifier' => [
                self::basePanel()->resource(CheckBadSearchIdentifierResource::class),
                'must have a plain identifier',
            ],
            'global search duplicate column' => [
                self::basePanel()->resource(CheckDuplicateSearchColumnResource::class),
                'duplicate column `name`',
            ],
            'global search sensitive password column' => [
                self::basePanel()->resource(CheckSensitiveSearchColumnResource::class),
                'sensitive column `api_token`',
            ],
            'global search hidden model column' => [
                self::basePanel()->resource(CheckHiddenSearchColumnResource::class),
                'sensitive column `internal_note`',
            ],
        ];

        foreach ($cases as $name => [$panel, $expected]) {
            self::assertPanelFails($panel, $expected, $name);
        }
    }

    public function test_v110_chrome_color_boot_checks(): void
    {
        foreach (['#12345', 'blue', '#12345g', '#1234567', '0f2a6e', '   '] as $badColor) {
            self::assertPanelFails(
                self::basePanel()->chromeColor($badColor),
                'chrome colour',
                "chromeColor({$badColor})",
            );
        }

        self::basePanel()->chromeColor('#0f2a6e')->check();
        $this->addToAssertionCount(1);
    }

    public function test_asset_prefix_validation_and_prefix_asset_url(): void
    {
        foreach (['', '/go', '/app/go', '/v1.0/admin_ui'] as $valid) {
            self::basePanel()->assetPrefix($valid)->check();
        }

        foreach ([
            '/',
            'go',
            '/go/',
            '//evil.com',
            '/go//sub',
            '/\\evil.com',
            '/go?a=1',
            '/go#frag',
            '/go"x',
            '/go admin',
            "/go\n",
            'https://example.com',
        ] as $invalid) {
            self::assertPanelFails(
                self::basePanel()->assetPrefix($invalid),
                'asset prefix',
                "assetPrefix({$invalid})",
            );
        }

        $this->assertSame(
            'https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123',
            ShellController::prefixAssetUrl('', 'https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123'),
        );
        $this->assertSame(
            '/go/vendor/tinoleaf/tinoleaf.js?id=abc123',
            ShellController::prefixAssetUrl('/go', 'https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123'),
        );
        $this->assertSame(
            '/go/vendor/tinoleaf/tinoleaf.css?id=def456',
            ShellController::prefixAssetUrl('/go', 'http://127.0.0.1:8132/vendor/tinoleaf/tinoleaf.css?id=def456'),
        );
        $this->assertSame(
            '/app/go/vendor/tinoleaf/tinoleaf.js?id=abc123',
            ShellController::prefixAssetUrl('/app/go', '/vendor/tinoleaf/tinoleaf.js?id=abc123'),
        );
    }

    public function test_demo_login_validation(): void
    {
        self::basePanel()->demoLogin('Quản trị', 'a@example.com', 'x')->check();

        $six = self::basePanel();
        for ($i = 0; $i < 6; $i++) {
            $six->demoLogin("Tài khoản {$i}", "u{$i}@example.com", 'x');
        }
        self::assertPanelFails($six, 'at most 5', 'six demo logins');

        foreach ([
            ['', 'a@example.com', 'x'],
            ['Quản trị', '', 'x'],
            ['Quản trị', 'a@example.com', ''],
        ] as [$label, $email, $password]) {
            self::assertPanelFails(
                self::basePanel()->demoLogin($label, $email, $password),
                'demo login',
                "demoLogin({$label}, {$email})",
            );
        }
    }

    public function test_v112_cluster_boot_checks(): void
    {
        $cases = [
            'empty cluster slug' => [
                self::basePanel()->cluster('', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `` must use lowercase letters, digits and `-`',
            ],
            'uppercase cluster slug' => [
                self::basePanel()->cluster('CaiDat', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `CaiDat` must use lowercase letters, digits and `-`',
            ],
            'leading hyphen cluster slug' => [
                self::basePanel()->cluster('-cai-dat', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `-cai-dat` must use lowercase letters, digits and `-`',
            ],
            'too long cluster slug' => [
                self::basePanel()->cluster(str_repeat('a', 65), 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'must use lowercase letters, digits and `-`',
            ],
            'reserved cluster slug profile even without profile()' => [
                self::basePanel()->cluster('profile', 'Hồ sơ', Icon::User)->resource(CheckCategoryResource::class),
                'cluster slug `profile` is a reserved panel page',
            ],
            'reserved cluster slug login' => [
                self::basePanel()->cluster('login', 'Đăng nhập', Icon::Lock)->resource(CheckCategoryResource::class),
                'cluster slug `login` is a reserved panel page',
            ],
            'reserved cluster slug logout' => [
                self::basePanel()->cluster('logout', 'Đăng xuất', Icon::Lock)->resource(CheckCategoryResource::class),
                'cluster slug `logout` is a reserved panel page',
            ],
            'reserved underscore prefix cluster slug' => [
                self::basePanel()->cluster('_settings', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster slug `_settings` is reserved',
            ],
            'cluster slug collides with resource before it' => [
                self::basePanel()
                    ->resource(CheckProductResource::class)
                    ->cluster('products', 'Cài đặt', Icon::Gear)
                    ->resource(CheckCategoryResource::class),
                'cluster slug `products` collides with resource `products`',
            ],
            'cluster slug collides with resource inside it' => [
                self::basePanel()->cluster('categories', 'Danh mục', Icon::Tag)->resource(CheckCategoryResource::class),
                'cluster slug `categories` collides with resource `categories`',
            ],
            'duplicate cluster slug' => [
                self::basePanel()
                    ->cluster('cai-dat', 'Cài đặt 1', Icon::Gear)->resource(CheckCategoryResource::class)
                    ->cluster('cai-dat', 'Cài đặt 2', Icon::Gear)->resource(CheckProductResource::class),
                'two clusters use the slug `cai-dat`',
            ],
            'empty cluster at end of panel' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear),
                'cluster `cai-dat` has no resource',
            ],
            'empty cluster closed by navigationGroup' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear)->navigationGroup('Hàng hoá')->resource(CheckCategoryResource::class),
                'cluster `cai-dat` has no resource',
            ],
            'empty cluster closed by another cluster' => [
                self::basePanel()->cluster('mot', 'Một', Icon::Gear)->cluster('hai', 'Hai', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster `mot` has no resource',
            ],
            'empty cluster with section only' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear)->clusterSection('Trống'),
                'cluster `cai-dat` has no resource',
            ],
            'clusterSection at start of panel' => [
                self::basePanel()->clusterSection('Mồ côi')->resource(CheckCategoryResource::class),
                'ClusterSection("Mồ côi") called outside a cluster',
            ],
            'clusterSection after navigationGroup' => [
                self::basePanel()->navigationGroup('Hàng hoá')->clusterSection('Lạc')->resource(CheckCategoryResource::class),
                'ClusterSection("Lạc") called outside a cluster',
            ],
            'clusterSection after navigationGroup closed a cluster' => [
                self::basePanel()
                    ->cluster('cai-dat', 'Cài đặt', Icon::Gear)->resource(CheckCategoryResource::class)
                    ->navigationGroup('Hàng hoá')
                    ->clusterSection('Lạc')->resource(CheckProductResource::class),
                'ClusterSection("Lạc") called outside a cluster',
            ],
            'empty cluster label' => [
                self::basePanel()->cluster('cai-dat', '   ', Icon::Gear)->resource(CheckCategoryResource::class),
                'cluster `cai-dat` label cannot be empty',
            ],
            'empty cluster section label' => [
                self::basePanel()->cluster('cai-dat', 'Cài đặt', Icon::Gear)->clusterSection(" \t ")->resource(CheckCategoryResource::class),
                'cluster `cai-dat` section label cannot be empty',
            ],
        ];

        foreach ($cases as $name => [$panel, $expected]) {
            self::assertPanelFails($panel, $expected, $name);
        }
    }

    public function test_v113_login_hero_and_context_picker_check_rules(): void
    {
        $url2049 = '/'.str_repeat('a', 2048);

        $cases = [
            'login_hero and login_scene together' => [
                self::basePanel()->loginScene()->loginHero(LoginHero::make('/anh/dang-nhap.svg')),
                'cannot combine LoginHero(..) with LoginScene()',
            ],
            'null login_hero' => [
                self::basePanel()->loginHero(null),
                'LoginHero(..) requires non-null',
            ],
            'login_hero protocol-relative url' => [
                self::basePanel()->loginHero(LoginHero::make('//evil.example/hero.svg')),
                'LoginHero image_url',
            ],
            'login_hero relative without leading slash' => [
                self::basePanel()->loginHero(LoginHero::make('anh/hero.svg')),
                'LoginHero image_url',
            ],
            'login_hero backslash url' => [
                self::basePanel()->loginHero(LoginHero::make('/anh\\hero.svg')),
                'LoginHero image_url',
            ],
            'login_hero whitespace url' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/dang nhap.svg')),
                'LoginHero image_url',
            ],
            'login_hero oversized url' => [
                self::basePanel()->loginHero(LoginHero::make($url2049)),
                'LoginHero image_url',
            ],
            'login_hero empty label' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->label('   ')),
                'LoginHero label must be 1 to 40 characters',
            ],
            'login_hero label too long' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->label(str_repeat('đ', 41))),
                'LoginHero label must be 1 to 40 characters',
            ],
            'login_hero empty title' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->title('')),
                'LoginHero title must be 1 to 120 characters',
            ],
            'login_hero title too long' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->title(str_repeat('đ', 121))),
                'LoginHero title must be 1 to 120 characters',
            ],
            'login_hero empty text' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->text("\t")),
                'LoginHero text must be 1 to 240 characters',
            ],
            'login_hero text too long' => [
                self::basePanel()->loginHero(LoginHero::make('/anh/hero.svg')->text(str_repeat('đ', 241))),
                'LoginHero text must be 1 to 240 characters',
            ],
            'null context_picker' => [
                self::basePanel()->contextPicker(null),
                'ContextPicker(..) requires non-null',
            ],
            'context_picker empty label' => [
                self::basePanel()->contextPicker(ContextPicker::make(' ', '/quan-ly/_don-vi')),
                'ContextPicker label must be 1 to 40 characters',
            ],
            'context_picker label too long' => [
                self::basePanel()->contextPicker(ContextPicker::make(str_repeat('đ', 41), '/quan-ly/_don-vi')),
                'ContextPicker label must be 1 to 40 characters',
            ],
            'context_picker unsafe endpoint' => [
                self::basePanel()->contextPicker(ContextPicker::make('Đơn vị làm việc', 'https://evil.example/ctx')),
                'ContextPicker endpoint',
            ],
            'context_picker oversized endpoint' => [
                self::basePanel()->contextPicker(ContextPicker::make('Đơn vị làm việc', $url2049)),
                'ContextPicker endpoint',
            ],
        ];

        foreach ($cases as $name => [$panel, $expected]) {
            self::assertPanelFails($panel, $expected, $name);
        }

        self::basePanel()
            ->compactTopbar()
            ->loginHero(
                LoginHero::make('/anh/dang-nhap.svg')
                    ->label(str_repeat('đ', 40))
                    ->title(str_repeat('đ', 120))
                    ->text(str_repeat('đ', 240)),
            )
            ->contextPicker(ContextPicker::make(str_repeat('đ', 40), '/quan-ly/_don-vi-lam-viec'))
            ->check();

        $this->addToAssertionCount(1);
    }

    private static function basePanel(): Panel
    {
        return Panel::make('admin')->access(static fn (): bool => true);
    }

    private static function assertPanelFails(Panel $panel, string $expectedSubstring, string $caseName): void
    {
        try {
            $panel->check();
            self::fail("Expected PanelConfigurationException for case [{$caseName}] containing [{$expectedSubstring}]");
        } catch (PanelConfigurationException $e) {
            self::assertStringContainsString(
                $expectedSubstring,
                $e->getMessage(),
                "Case [{$caseName}] got unexpected message: {$e->getMessage()}",
            );
        }
    }
}

final class CheckCategoryModel extends Model
{
    protected $table = 'check_categories';
}

final class CheckProductModel extends Model
{
    protected $table = 'check_products';

    protected $hidden = ['internal_note'];
}

final class CheckUnpoliciedModel extends Model
{
    protected $table = 'check_unpolicied';
}

final class CheckAllowAllPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class CheckIncompletePolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class CheckCategoryResource extends Resource
{
    protected static string $model = CheckCategoryModel::class;

    protected static ?string $slug = 'categories';

    public static function query(Authenticatable $user): Builder
    {
        return CheckCategoryModel::query();
    }
}

final class CheckProductResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'products';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckBadSlugResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'Products';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckDuplicateSlugProductResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'categories';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckProfileSlugResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'profile';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckDuplicateModelResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'items';

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckMissingPolicyResource extends Resource
{
    protected static string $model = CheckUnpoliciedModel::class;

    protected static ?string $slug = 'unpolicied';

    public static function query(Authenticatable $user): Builder
    {
        return CheckUnpoliciedModel::query();
    }
}

final class CheckIncompletePolicyResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    protected static ?string $slug = 'incomplete';

    protected static ?string $policy = CheckIncompletePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }
}

final class CheckBadSearchIdentifierResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['odd-name'];
    }
}

final class CheckDuplicateSearchColumnResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['name', 'name'];
    }
}

final class CheckSensitiveSearchColumnResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['name', 'api_token'];
    }
}

final class CheckHiddenSearchColumnResource extends Resource
{
    protected static string $model = CheckProductModel::class;

    public static function query(Authenticatable $user): Builder
    {
        return CheckProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['internal_note'];
    }
}
