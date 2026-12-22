<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Panel;

use Illuminate\Foundation\Auth\User;
use Tinoleaf\Appearance;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\Corners;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\Palette;
use Tinoleaf\Schema\PanelFont;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class AppearanceTest extends TestCase
{
    public function test_v118_appearance_matches_fixture_and_omits_when_unset(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->brand('Shop')
                ->locale(Locale::Vi)
                ->appearance(
                    Appearance::make()
                        ->palette(Palette::Ocean)
                        ->font(PanelFont::Nunito)
                        ->corners(Corners::Soft)
                        ->userChoice(),
                )
                ->access(static fn (): bool => true),
            Panel::make('branded-choice')
                ->path('/branded-choice')
                ->brand('Bếp & Kho')
                ->brandColor('#0f766e')
                ->chromeColor('#134e4a')
                ->appearance(
                    Appearance::make()
                        ->font(PanelFont::Plex)
                        ->corners(Corners::Round)
                        ->userChoice(),
                )
                ->access(static fn (): bool => true),
            Panel::make('plain')
                ->path('/plain')
                ->brand('Tiệm bánh Lá')
                ->access(static fn (): bool => true),
        );

        $boss = self::makeUser(1, 'boss@example.vn', isAdmin: true);

        // 1. Full appearance matches boot.shop-appearance.json and emits identically in Page.
        $wantFixture = (string) file_get_contents(JsonSchema::schemaDirectory().'/fixtures/boot.shop-appearance.json');
        $bootRaw = $this->extractBootJson((string) $this->get('/admin')->assertOk()->getContent());
        JsonSchema::assert('Boot', $bootRaw);
        $this->assertEquals(
            json_decode($wantFixture, true, 512, JSON_THROW_ON_ERROR),
            json_decode($bootRaw, true, 512, JSON_THROW_ON_ERROR),
        );

        $pageRaw = (string) $this->actingAs($boss)->getJson('/admin/_schema?page=')->assertOk()->getContent();
        JsonSchema::assert('Page', $pageRaw);
        $this->assertEquals(
            json_decode($bootRaw, true, 512, JSON_THROW_ON_ERROR)['panel'],
            json_decode($pageRaw, true, 512, JSON_THROW_ON_ERROR)['panel'],
        );

        // 2. brandColor + chromeColor with appearance (without palette) succeeds.
        $brandedRaw = $this->extractBootJson((string) $this->get('/branded-choice')->assertOk()->getContent());
        JsonSchema::assert('Boot', $brandedRaw);
        $branded = json_decode($brandedRaw, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame(
            ['font' => 'plex', 'corners' => 'round', 'user_choice' => true],
            $branded['panel']['appearance'],
        );

        // 3. Plain panel without appearance() omits appearance in both Boot and Page.
        $plainRaw = $this->extractBootJson((string) $this->get('/plain')->assertOk()->getContent());
        JsonSchema::assert('Boot', $plainRaw);
        $this->assertStringNotContainsString('"appearance"', $plainRaw);

        $plainPageRaw = (string) $this->actingAs($boss)->getJson('/plain/_schema?page=')->assertOk()->getContent();
        JsonSchema::assert('Page', $plainPageRaw);
        $this->assertStringNotContainsString('"appearance"', $plainPageRaw);
    }

    public function test_boot_check_rejects_palette_combined_with_brand_color(): void
    {
        $panel = Panel::make('admin')
            ->brandColor('#1a40a0')
            ->appearance(Appearance::make()->palette(Palette::Ocean))
            ->access(static fn (): bool => true);

        $this->expectException(PanelConfigurationException::class);
        $this->expectExceptionMessage('cannot combine appearance palette with brand_color or chrome_color; remove one of them.');
        $panel->check();
    }

    public function test_boot_check_rejects_palette_combined_with_chrome_color(): void
    {
        $panel = Panel::make('admin')
            ->chromeColor('#0f2a6e')
            ->appearance(Appearance::make()->palette(Palette::Slate))
            ->access(static fn (): bool => true);

        $this->expectException(PanelConfigurationException::class);
        $this->expectExceptionMessage('cannot combine appearance palette with brand_color or chrome_color; remove one of them.');
        $panel->check();
    }

    public function test_boot_check_allows_brand_and_chrome_color_with_appearance_without_palette(): void
    {
        $panel = Panel::make('admin')
            ->brandColor('#1a40a0')
            ->chromeColor('#0f2a6e')
            ->appearance(Appearance::make()->font(PanelFont::Source)->userChoice())
            ->access(static fn (): bool => true);

        $panel->check();
        $this->assertTrue($panel->toPanelInfo()->appearance?->user_choice);
    }

    private function extractBootJson(string $html): string
    {
        $matched = preg_match('/<div id="tinoleaf" data-boot="([^"]*)"><\/div>/', $html, $matches);
        $this->assertSame(1, $matched, "Missing data-boot attribute in HTML:\n{$html}");

        return html_entity_decode($matches[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    private function registerPanels(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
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
    }

    private static function makeUser(int $id, string $email, bool $isAdmin): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }
}
