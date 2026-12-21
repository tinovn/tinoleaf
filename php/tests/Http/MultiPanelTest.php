<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Foundation\Auth\User;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class MultiPanelTest extends TestCase
{
    public function test_panels_of_one_guard_each_check_their_own_access_and_emit_switcher_only_when_at_least_two(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh <Lá>')
                ->userRoles(static fn (Authenticatable $u): string => ($u->is_admin ?? false) ? 'Chủ cửa hàng' : '')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->loginGuard(static fn (Authenticatable $u): bool => ! (bool) ($u->is_locked ?? false)),
            Panel::make('warehouse')
                ->brand('Bếp & Kho')
                ->brandColor('#1a40a0')
                ->access(static fn (Authenticatable $u): bool => ! (bool) ($u->is_locked ?? false)),
        );

        $owner = self::makeUser(1, 'owner@example.vn', isAdmin: true);
        $clerk = self::makeUser(2, 'clerk@example.vn', isAdmin: false);

        // Owner can open both panels -> Page.panels lists both with current marked on active panel.
        $adminRes = $this->actingAs($owner)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $adminRes->getContent());
        $adminDecoded = json_decode((string) $adminRes->getContent(), true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame([
            ['id' => 'admin', 'name' => 'Tiệm bánh <Lá>', 'path' => '/admin', 'current' => true],
            ['id' => 'warehouse', 'name' => 'Bếp & Kho', 'path' => '/warehouse'],
        ], $adminDecoded['panels']);

        $warehouseRes = $this->actingAs($owner)->getJson('/warehouse/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $warehouseRes->getContent());
        $warehouseDecoded = json_decode((string) $warehouseRes->getContent(), true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame([
            ['id' => 'admin', 'name' => 'Tiệm bánh <Lá>', 'path' => '/admin'],
            ['id' => 'warehouse', 'name' => 'Bếp & Kho', 'path' => '/warehouse', 'current' => true],
        ], $warehouseDecoded['panels']);
        $this->assertSame('#1a40a0', $warehouseDecoded['panel']['brand']['color']);

        // Owner _me includes roles on /admin and omits empty roles on /warehouse.
        $ownerMe = $this->actingAs($owner)->getJson('/admin/_me')->assertOk();
        JsonSchema::assert('Me', (string) $ownerMe->getContent());
        $this->assertSame('Chủ cửa hàng', $ownerMe->json('roles'));

        $warehouseMe = $this->actingAs($owner)->getJson('/warehouse/_me')->assertOk();
        JsonSchema::assert('Me', (string) $warehouseMe->getContent());
        $this->assertArrayNotHasKey('roles', $warehouseMe->json());

        // Clerk opens only warehouse -> panels key omitted completely, and /admin stays closed (403).
        $clerkWarehouse = $this->actingAs($clerk)->getJson('/warehouse/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $clerkWarehouse->getContent());
        $this->assertArrayNotHasKey('panels', $clerkWarehouse->json());

        $deniedSchema = $this->actingAs($clerk)->getJson('/admin/_schema')->assertForbidden();
        JsonSchema::assert('Error', (string) $deniedSchema->getContent());

        $deniedMe = $this->actingAs($clerk)->getJson('/admin/_me')->assertForbidden();
        JsonSchema::assert('Error', (string) $deniedMe->getContent());

        $clerkMe = $this->actingAs($clerk)->getJson('/warehouse/_me')->assertOk();
        JsonSchema::assert('Me', (string) $clerkMe->getContent());
    }

    public function test_one_panel_lists_no_panels(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh Lá')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false)),
        );

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $res = $this->actingAs($admin)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $res->getContent());
        $this->assertArrayNotHasKey('panels', $res->json());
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

    private static function makeUser(int $id, string $email, bool $isAdmin, bool $isLocked = false): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'is_admin' => $isAdmin,
            'is_locked' => $isLocked,
        ]);

        return $user;
    }
}
