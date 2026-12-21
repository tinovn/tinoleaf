<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

final class AdminV112Test extends TestCase
{
    use RefreshDatabase;

    public function test_shop_v112_settings_cluster_owner_and_manager(): void
    {
        $owner = $this->createStaff('owner');
        $boss = $this->createAdmin('manager');
        $user = $this->createShopper();

        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $cakesId = (string) $cakes->id;
        $this->createProduct($cakes, 'Bánh kem dâu', 'BK-1201', 390_000, 10);

        $rootRes = $this->actingAs($owner)->getJson('/admin/_schema?page=cai-dat')->assertOk();
        $this->assertSchema('Page', $rootRes);
        $this->assertSecurityHeaders($rootRes);

        $this->assertSame('cluster', $rootRes->json('page.kind'));
        $this->assertSame('Cài đặt', $rootRes->json('page.title'));
        $this->assertNull($rootRes->json('page.resource'));
        $this->assertNull($rootRes->json('table'));
        $this->assertNull($rootRes->json('form'));
        $this->assertNull($rootRes->json('infolist'));

        $wantNav = [
            ['items' => [['label' => 'Tổng quan', 'page' => '', 'icon' => 'gauge']]],
            [
                'label' => 'Bán hàng',
                'items' => [
                    ['label' => 'Đơn hàng', 'page' => 'orders', 'icon' => 'clipboard', 'badge' => 0],
                    ['label' => 'Khách hàng', 'page' => 'customers', 'icon' => 'users'],
                    ['label' => 'Vận hành ca', 'page' => 'shift-ops', 'icon' => 'activity'],
                ],
            ],
            [
                'label' => 'Hàng hoá',
                'items' => [
                    ['label' => 'Sản phẩm', 'page' => 'products', 'icon' => 'cube'],
                ],
            ],
            [
                'items' => [
                    ['label' => 'Cài đặt', 'page' => 'cai-dat', 'icon' => 'gear'],
                ],
            ],
        ];
        $this->assertEquals($wantNav, $rootRes->json('navigation'));

        $wantOwnerCluster = [
            'slug' => 'cai-dat',
            'label' => 'Cài đặt',
            'icon' => 'gear',
            'sections' => [
                [
                    'label' => 'Hàng hoá',
                    'items' => [
                        ['label' => 'Danh mục', 'page' => 'categories', 'icon' => 'tag'],
                    ],
                ],
                [
                    'label' => 'Cửa hàng',
                    'items' => [
                        ['label' => 'Nhân viên', 'page' => 'staff', 'icon' => 'users'],
                    ],
                ],
            ],
        ];
        $this->assertEquals($wantOwnerCluster, $rootRes->json('cluster'));

        foreach (['categories', 'categories/create', "categories/{$cakesId}/edit", 'staff'] as $pageParam) {
            $res = $this->actingAs($owner)->getJson("/admin/_schema?page={$pageParam}")->assertOk();
            $this->assertSchema('Page', $res);
            $this->assertEquals($wantOwnerCluster, $res->json('cluster'));
        }

        foreach (['', 'products', 'tags'] as $pageParam) {
            $res = $this->actingAs($owner)->getJson("/admin/_schema?page={$pageParam}")->assertOk();
            $this->assertSchema('Page', $res);
            $this->assertStringNotContainsString('"cluster"', (string) $res->getContent());
        }

        $wantBossCluster = [
            'slug' => 'cai-dat',
            'label' => 'Cài đặt',
            'icon' => 'gear',
            'sections' => [
                [
                    'label' => 'Hàng hoá',
                    'items' => [
                        ['label' => 'Danh mục', 'page' => 'categories', 'icon' => 'tag'],
                    ],
                ],
            ],
        ];
        foreach (['cai-dat', 'categories'] as $pageParam) {
            $res = $this->actingAs($boss)->getJson("/admin/_schema?page={$pageParam}")->assertOk();
            $this->assertSchema('Page', $res);
            $this->assertEquals($wantBossCluster, $res->json('cluster'));
        }
        $this->actingAs($boss)->getJson('/admin/_schema?page=staff')->assertForbidden();

        Auth::forgetGuards();
        $this->getJson('/admin/_schema?page=cai-dat')->assertUnauthorized();
        $this->actingAs($user)->getJson('/admin/_schema?page=cai-dat')->assertForbidden();

        $shell = $this->get('/admin/cai-dat')->assertOk();
        $this->assertSecurityHeaders($shell);
        $this->extractBootPayload($shell);
    }
}
