<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

final class AdminCsvTest extends TestCase
{
    use RefreshDatabase;

    private function requireCsvController(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\CsvController')) {
            $this->markTestSkipped('Chờ gộp W3 phần 2 (CsvController: _export / _import).');
        }
    }

    public function test_an_admin_exports_filtered_paid_orders_as_utf8_bom_csv(): void
    {
        $this->requireCsvController();

        $boss = $this->createAdmin();
        $lan = Customer::query()->create(['name' => 'Lê Thị Lan', 'email' => 'lan@example.vn', 'tier' => 'vip']);
        $minh = Customer::query()->create(['name' => 'Trần Minh', 'email' => 'minh@example.vn', 'tier' => 'regular']);

        $placedPaid = CarbonImmutable::create(2026, 12, 10, 9, 15, 0, 'Asia/Ho_Chi_Minh')->setTimezone('UTC');
        $placedNew = CarbonImmutable::create(2026, 12, 11, 14, 0, 0, 'Asia/Ho_Chi_Minh')->setTimezone('UTC');

        Order::query()->create([
            'code' => 'DH-PAID-01',
            'customer_id' => $lan->id,
            'items_count' => 2,
            'total' => 450_000,
            'status' => Order::STATUS_PAID,
            'placed_at' => $placedPaid,
        ]);
        Order::query()->create([
            'code' => 'DH-NEW-02',
            'customer_id' => $minh->id,
            'items_count' => 1,
            'total' => 120_000,
            'status' => Order::STATUS_NEW,
            'placed_at' => $placedNew,
        ]);
        Order::query()->create([
            'code' => 'DH-CANCEL-03',
            'customer_id' => null,
            'items_count' => 3,
            'total' => 890_000,
            'status' => Order::STATUS_CANCEL,
            'placed_at' => $placedNew,
        ]);

        $res = $this->actingAs($boss)
            ->get('/admin/_export/orders?filter[status]=paid')
            ->assertOk()
            ->assertDownload('don-hang.csv');
        $this->assertSame('text/csv; charset=utf-8', strtolower((string) $res->headers->get('Content-Type')));
        $this->assertSecurityHeaders($res);

        $body = $res->streamedContent() !== '' ? $res->streamedContent() : (string) $res->getContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $body);

        $lines = explode("\r\n", substr($body, 3));
        $this->assertSame('Đơn,Khách,Số món,Tổng,Trạng thái,Lúc đặt', $lines[0]);
        $this->assertCount(3, $lines);
        $this->assertStringStartsWith('DH-PAID-01,Lê Thị Lan,2,450000,Đã thanh toán,', $lines[1]);
        $this->assertStringNotContainsString('DH-NEW-02', $body);
        $this->assertStringNotContainsString('DH-CANCEL-03', $body);

        $custCsv = $this->actingAs($boss)->get('/admin/_export/customers')->assertOk()->assertDownload('khach-hang.csv');
        $this->assertSame('text/csv; charset=utf-8', strtolower((string) $custCsv->headers->get('Content-Type')));

        $prodCsv = $this->actingAs($boss)->get('/admin/_export/products')->assertOk()->assertDownload('san-pham.csv');
        $this->assertSame('text/csv; charset=utf-8', strtolower((string) $prodCsv->headers->get('Content-Type')));
    }

    public function test_an_admin_downloads_the_product_import_template(): void
    {
        $this->requireCsvController();

        $boss = $this->createAdmin();
        $res = $this->actingAs($boss)->get('/admin/_import/products/template')->assertOk();
        $this->assertSame('text/csv; charset=utf-8', strtolower((string) $res->headers->get('Content-Type')));
        $this->assertSecurityHeaders($res);

        $body = $res->streamedContent() !== '' ? $res->streamedContent() : (string) $res->getContent();
        $this->assertSame("\xEF\xBB\xBFTên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n", $body);
    }

    public function test_an_admin_imports_products_atomically_with_row_errors_then_succeeds(): void
    {
        $this->requireCsvController();

        $boss = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');

        $badCsv = sprintf(
            "\xEF\xBB\xBFTên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n"
            ."Bánh kem dâu,CSV-01,%d,320000,15\r\n"
            .",CSV-02,%d,180000,8\r\n"
            ."Bánh su kem,CSV-03,%d,95000,\r\n",
            $cakes->id,
            $cakes->id,
            $cakes->id,
        );

        $failed = $this->actingAs($boss)
            ->withHeader('Accept', 'application/json')
            ->post('/admin/_import/products', [
                'file' => UploadedFile::fake()->createWithContent('san-pham.csv', $badCsv),
            ])
            ->assertUnprocessable();
        $this->assertSchema('CsvImportFailed', $failed);
        $this->assertSecurityHeaders($failed);
        $failed->assertJsonPath('total_errors', 1)
            ->assertJsonPath('row_errors.0.line', 3);
        $this->assertStringContainsString('"name"', (string) $failed->getContent());
        $this->assertSame([], Product::query()->orderBy('sku')->pluck('sku')->all());

        $goodCsv = sprintf(
            "\xEF\xBB\xBFTên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n"
            ."Bánh kem dâu,CSV-01,%d,320000,15\r\n"
            ."Bánh bông lan cam,CSV-02,%d,180000,8\r\n"
            ."Bánh su kem,CSV-03,%d,95000,\r\n",
            $cakes->id,
            $cakes->id,
            $cakes->id,
        );

        $done = $this->actingAs($boss)
            ->withHeader('Accept', 'application/json')
            ->post('/admin/_import/products', [
                'file' => UploadedFile::fake()->createWithContent('san-pham.csv', $goodCsv),
            ])
            ->assertOk();
        $this->assertSchema('CsvImportResult', $done);
        $this->assertSecurityHeaders($done);
        $done->assertJsonPath('imported', 3)
            ->assertJsonPath('notification.status', 'success')
            ->assertJsonPath('notification.title', 'Đã nhập 3 sản phẩm');

        $this->assertSame(['CSV-01', 'CSV-02', 'CSV-03'], Product::query()->orderBy('sku')->pluck('sku')->all());
        $third = Product::query()->where('sku', 'CSV-03')->firstOrFail();
        $this->assertSame('Bánh su kem', $third->name);
        $this->assertSame(95_000, $third->price);
        $this->assertSame($cakes->id, $third->category_id);
    }

    public function test_a_non_admin_is_forbidden_from_csv_endpoints(): void
    {
        $this->requireCsvController();

        $user = $this->createShopper();
        foreach ([
            '/admin/_export/orders',
            '/admin/_export/customers',
            '/admin/_export/products',
            '/admin/_import/products/template',
        ] as $path) {
            $res = $this->actingAs($user)->getJson($path)->assertForbidden();
            $this->assertSchema('Error', $res);
            $this->assertSecurityHeaders($res);
        }

        $res = $this->actingAs($user)
            ->withHeader('Accept', 'application/json')
            ->post('/admin/_import/products', [
                'file' => UploadedFile::fake()->createWithContent('san-pham.csv', "name\nA\n"),
            ])
            ->assertForbidden();
        $this->assertSchema('Error', $res);
        $this->assertSecurityHeaders($res);
    }
}
