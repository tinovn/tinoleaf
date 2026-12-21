<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

final class AdminV113Test extends TestCase
{
    use RefreshDatabase;

    public function test_shop_v113_compact_topbar_login_hero_and_working_store_picker(): void
    {
        $boss = $this->createAdmin('owner');
        $guestShopper = $this->createShopper();

        // 1. /admin Boot and Page emit compact_topbar, login_hero, and context_picker; /warehouse omits them.
        $adminShell = $this->get('/admin/login')->assertOk();
        $boot = $this->extractBootPayload($adminShell);
        $this->assertTrue((bool) ($boot['panel']['compact_topbar'] ?? false));
        $this->assertSame('/login-hero.svg', $boot['panel']['brand']['login_hero']['image_url'] ?? null);
        $this->assertSame('Không gian cửa hàng', $boot['panel']['brand']['login_hero']['label'] ?? null);
        $this->assertSame('Cửa hàng làm việc', $boot['panel']['context_picker']['label'] ?? null);
        $this->assertSame('/shop/working-store', $boot['panel']['context_picker']['endpoint'] ?? null);

        $adminPage = $this->actingAs($boss)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertSchema('Page', $adminPage);
        $this->assertTrue((bool) $adminPage->json('panel.compact_topbar'));
        $this->assertNotNull($adminPage->json('panel.brand.login_hero'));
        $this->assertNotNull($adminPage->json('panel.context_picker'));

        $whShell = $this->get('/warehouse/login')->assertOk();
        $whBoot = $this->extractBootPayload($whShell);
        $this->assertArrayNotHasKey('compact_topbar', $whBoot['panel']);
        $this->assertArrayNotHasKey('login_hero', $whBoot['panel']['brand']);
        $this->assertArrayNotHasKey('context_picker', $whBoot['panel']);

        // 2. public/login-hero.svg is a neutral animated SVG with prefers-reduced-motion.
        $heroPath = public_path('login-hero.svg');
        $this->assertFileExists($heroPath);
        $svg = (string) file_get_contents($heroPath);
        $this->assertStringContainsString('<svg', $svg);
        $this->assertStringContainsString('prefers-reduced-motion: reduce', $svg);

        // 3. /shop/working-store enforces auth & admin policy, persists session selection, and rejects invalid input.
        Auth::forgetGuards();
        $unauth = $this->getJson('/shop/working-store')->assertUnauthorized();
        $this->assertSchema('Error', $unauth);

        $forbidden = $this->actingAs($guestShopper)->getJson('/shop/working-store')->assertForbidden();
        $this->assertSchema('Error', $forbidden);

        $initial = $this->actingAs($boss)->getJson('/shop/working-store')->assertOk();
        $this->assertSchema('ContextChoices', $initial);
        $this->assertNull($initial->json('value'));
        $this->assertSame('Tất cả cửa hàng', $initial->json('all_label'));
        $this->assertCount(3, $initial->json('options'));

        $this->actingAs($boss)->putJson('/shop/working-store', ['value' => 'quan-1'])->assertNoContent();

        $afterPick = $this->actingAs($boss)->getJson('/shop/working-store')->assertOk();
        $this->assertSchema('ContextChoices', $afterPick);
        $this->assertSame('quan-1', $afterPick->json('value'));

        foreach ([['value' => 'khong-ton-tai'], ['value' => ''], []] as $bad) {
            $badRes = $this->actingAs($boss)->putJson('/shop/working-store', $bad)->assertStatus(422);
            $this->assertSchema('Error', $badRes);
        }

        $stillQuan1 = $this->actingAs($boss)->getJson('/shop/working-store')->assertOk();
        $this->assertSame('quan-1', $stillQuan1->json('value'));

        $this->actingAs($boss)->putJson('/shop/working-store', ['value' => null])->assertNoContent();
        $afterClear = $this->actingAs($boss)->getJson('/shop/working-store')->assertOk();
        $this->assertSchema('ContextChoices', $afterClear);
        $this->assertNull($afterClear->json('value'));
    }
}
