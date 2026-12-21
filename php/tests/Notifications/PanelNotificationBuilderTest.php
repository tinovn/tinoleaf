<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Notifications;

use Illuminate\Auth\GenericUser;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Tests\TestCase;

final class PanelNotificationBuilderTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create(PanelNotification::TABLE, static function (Blueprint $table): void {
            $table->id();
            $table->string('panel_id');
            $table->string('recipient_id');
            $table->string('status');
            $table->text('title');
            $table->text('body')->nullable();
            $table->text('href')->nullable();
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
            $table->index(['panel_id', 'recipient_id', 'read_at']);
        });
    }

    public function test_send_inserts_notification_row_into_tinoleaf_notifications(): void
    {
        $user = new GenericUser(['id' => 42]);

        PanelNotification::make(NotificationStatus::Success, 'Đơn 10467 đã thanh toán')
            ->body('Khách Bùi Bảo, 190.000 đ')
            ->href('/admin/orders/10467/edit')
            ->send('admin', $user);

        PanelNotification::make(NotificationStatus::Info, 'Thông báo tối giản')
            ->send('warehouse', $user);

        $rows = DB::table(PanelNotification::TABLE)->orderBy('id')->get();
        $this->assertCount(2, $rows);

        $this->assertSame('admin', $rows[0]->panel_id);
        $this->assertSame('42', $rows[0]->recipient_id);
        $this->assertSame('success', $rows[0]->status);
        $this->assertSame('Đơn 10467 đã thanh toán', $rows[0]->title);
        $this->assertSame('Khách Bùi Bảo, 190.000 đ', $rows[0]->body);
        $this->assertSame('/admin/orders/10467/edit', $rows[0]->href);
        $this->assertNull($rows[0]->read_at);
        $this->assertNotNull($rows[0]->created_at);
        $this->assertNotNull($rows[0]->updated_at);

        $this->assertSame('warehouse', $rows[1]->panel_id);
        $this->assertSame('info', $rows[1]->status);
        $this->assertNull($rows[1]->body);
        $this->assertNull($rows[1]->href);
    }

    /** @return iterable<string, array{string}> */
    public static function unsafeHrefCases(): iterable
    {
        yield 'https' => ['https://evil.example/phish'];
        yield 'protocol relative' => ['//evil.example'];
        yield 'backslash' => ['/\\evil.example'];
        yield 'javascript' => ['javascript:alert(1)'];
        yield 'newline' => ["/admin\n/x"];
        yield 'space' => ['/admin/orders 1'];
        yield 'too long' => ['/'.str_repeat('a', 2048)];
    }

    #[DataProvider('unsafeHrefCases')]
    public function test_send_rejects_unsafe_href_and_writes_nothing(string $href): void
    {
        $user = new GenericUser(['id' => 1]);

        try {
            PanelNotification::make(NotificationStatus::Info, 'Xem')
                ->href($href)
                ->send('admin', $user);
            $this->fail("Expected InvalidArgumentException for href: {$href}");
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('must be a path inside the app', $e->getMessage());
        }

        $this->assertSame(0, DB::table(PanelNotification::TABLE)->count());
    }

    public function test_send_rejects_empty_title_or_panel_id_and_writes_nothing(): void
    {
        $user = new GenericUser(['id' => 1]);

        try {
            PanelNotification::make(NotificationStatus::Warning, '   ')->send('admin', $user);
            $this->fail('Expected InvalidArgumentException for empty title');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('needs a title', $e->getMessage());
        }

        try {
            PanelNotification::make(NotificationStatus::Danger, 'Cảnh báo')->send('  ', $user);
            $this->fail('Expected InvalidArgumentException for empty panel id');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('needs a panel id', $e->getMessage());
        }

        $this->assertSame(0, DB::table(PanelNotification::TABLE)->count());
    }
}
