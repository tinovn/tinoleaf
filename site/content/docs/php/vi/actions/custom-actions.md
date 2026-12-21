---
title: Thao tác tự định nghĩa
navTitle: Custom actions
groupTitle: Thao tác tự định nghĩa
description: Khai báo Action (dòng và đầu trang sửa), HeaderAction (đầu trang danh sách) và BulkAction (hàng loạt) với canRun bắt buộc và kiểm tra lúc khởi động trong PHP.
order: 60.4
---

Tinoleaf cung cấp ba lớp builder thao tác tự định nghĩa trong `Tinoleaf\Actions` dùng chung hợp đồng `POST {path}/_action/{resource}/{action}`:

- **`Action::make($name, $label)`** — gắn vào thực đơn từng dòng qua `Table::action(...)` và/hoặc đầu trang sửa/xem qua `Resource::headerActions()`.
- **`HeaderAction::make($name, $label)`** — gắn vào đầu trang danh sách qua `Table::headerAction(...)` (không gắn bản ghi).
- **`BulkAction::make($name, $label)`** — gắn vào thanh chọn nhiều dòng qua `Table::bulkAction(...)` (`1` đến `100` khoá `ids`).

Trong bản PHP, cả ba lớp đều hỗ trợ trực tiếp `->field(...)`, `->fields([...])` và `->rules([...])` khi cần hộp thoại nhập liệu.

:::showcase action-custom

## Ví dụ thực tế trên `OrderResource` {#vi-du-shop}

Ứng dụng mẫu Shop PHP khai báo ba thao tác trên đơn hàng (`confirm-order`, `cancel-order`, `mark-paid`), tái sử dụng cùng builder cho cả dòng bảng và đầu trang sửa:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="Action,BulkAction,ActionContext,ActionOutcome,PanelNotification,NotificationStatus,Textarea,Toggle,Icon,Color"
use App\Models\Order;
use App\Models\User;
use App\Policies\OrderPolicy;
use Illuminate\Database\Eloquent\Collection;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\NotificationStatus;

$confirmOrder = Action::make('confirm-order', 'Xác nhận & giao')
    ->icon(Icon::Check)
    ->color(Color::Success)
    ->confirm('Xác nhận đơn hàng?', 'Đơn sẽ chuyển sang trạng thái Đang giao.')
    ->canRun(static fn (User $user, Order $order): bool =>
        app(OrderPolicy::class)->update($user, $order) && $order->status === 'new'
    )
    ->handle(static function (ActionContext $ctx, Order $order): ActionOutcome {
        $order->update(['status' => 'ship']);

        foreach (User::query()->where('is_admin', true)->get() as $admin) {
            PanelNotification::make(NotificationStatus::Success, "Đơn #{$order->code} đã chuyển sang Đang giao")
                ->href("/admin/orders/{$order->id}")
                ->send('admin', $admin);
        }

        return ActionOutcome::success("Đã xác nhận đơn #{$order->code}");
    });

$cancelOrder = Action::make('cancel-order', 'Huỷ đơn')
    ->icon(Icon::Warning)
    ->color(Color::Danger)
    ->confirm('Huỷ đơn hàng', 'Nhập lý do huỷ đơn tối thiểu 10 ký tự để lưu lịch sử xử lý.')
    ->confirmLabel('Huỷ đơn')
    ->field(Textarea::make('reason')->label('Lý do huỷ')->required()->maxLength(500)->rows(3))
    ->field(Toggle::make('restock')->label('Hoàn tồn kho')->default(true))
    ->rules([
        'reason' => ['required', 'string', 'min:10', 'max:500'],
        'restock' => ['sometimes', 'boolean'],
    ])
    ->canRun(static fn (User $user, Order $order): bool =>
        app(OrderPolicy::class)->update($user, $order)
        && ! in_array($order->status, ['cancel', 'refund'], true)
    )
    ->handle(static function (ActionContext $ctx, Order $order, array $data): ActionOutcome {
        $order->update(['status' => 'cancel']);

        $outcome = ActionOutcome::warning("Đã huỷ đơn #{$order->code}");
        if (! empty($data['restock'])) {
            $outcome = $outcome->withBody('Đã ghi nhận hoàn tồn kho cho đơn hàng.');
        }

        return $outcome;
    });

$markPaid = BulkAction::make('mark-paid', 'Đánh dấu đã thanh toán')
    ->icon(Icon::Check)
    ->color(Color::Success)
    ->confirm('Đánh dấu đã thanh toán?', 'Các đơn đang Chờ xử lý hoặc Đang giao sẽ chuyển sang Đã thanh toán.')
    ->canRun(static fn (User $user, Order $order): bool =>
        app(OrderPolicy::class)->update($user, $order)
        && in_array($order->status, ['new', 'ship'], true)
    )
    ->handle(static function (ActionContext $ctx, Collection $orders): ActionOutcome {
        foreach ($orders as $order) {
            $order->update(['status' => 'paid']);
        }

        return ActionOutcome::success('Đã đánh dấu ' . $orders->count() . ' đơn hàng đã thanh toán');
    });
```

## Đăng ký vào `Table` và `Resource` {#dang-ky}

```php check="Table,action,headerAction,bulkAction"
public static function table(Table $table): Table
{
    return $table
        ->headerAction(self::recalculateStockAction())
        ->action(self::confirmOrderAction())
        ->action(self::cancelOrderAction())
        ->bulkAction(self::markPaidAction());
}

public static function headerActions(): array
{
    return [
        self::confirmOrderAction(),
        self::cancelOrderAction(),
    ];
}
```

## Thao tác đầu trang danh sách (`HeaderAction`) {#header-action}

Dùng `HeaderAction::make($name, $label)` cho thao tác cấp bảng không gắn một bản ghi cụ thể. Nếu `canRun` từ chối người dùng hiện tại, nút sẽ bị bỏ khỏi `table.header_actions` khi phát `GET _schema`:

```php check="HeaderAction,Icon,Color,confirmTypeName,canRun,handle,ActionContext,ActionOutcome,success"
HeaderAction::make('recalculate-stock', 'Đồng bộ tồn kho')
    ->icon(Icon::Bolt)
    ->color(Color::Info)
    ->confirmTypeName(
        'Đồng bộ tồn kho toàn cửa hàng',
        'Hành động sẽ tính lại tồn kho từ toàn bộ đơn hàng.',
    )
    ->canRun(static fn (User $user): bool => (bool) $user->is_admin)
    ->handle(static fn (ActionContext $ctx, array $data): ActionOutcome => ActionOutcome::success('Đã đồng bộ tồn kho'));
```

## Quy tắc `canRun` bắt buộc và kiểm tra lúc khởi động {#kiem-tra-boot}

`Panel::check()` từ chối khởi động ứng dụng nếu một action vi phạm bất kỳ quy tắc an toàn nào:

1. **Bắt buộc khai báo `canRun` và `handle` (hoặc `url`):** không có mặc định cho phép chạy; bỏ sót `canRun` luôn dừng khởi động. Action thực thi cần `handle`; action liên kết dùng `->url(..)` không cần `handle` nhưng không được đi cùng `handle`, `field`, `rules` hay `confirm*`, còn `->newTab()` bắt buộc đi cùng `->url(..)`.
2. **Tên slug hợp lệ, không trùng, không lấy tên dành riêng:** tên phải khớp quy tắc slug (chữ thường, số, `-`) và không được trùng `bulk_delete`, `edit`, `delete`, `view`, `restore`, `force_delete`, `bulk_restore`, `bulk_force_delete`.
3. **Dùng lại trên dòng và đầu trang sửa:** chỉ cho phép cùng tên giữa `Table::action` và `Resource::headerActions()` khi lược đồ sinh ra hoàn toàn trùng khớp.
4. **Ràng buộc hộp thoại và quan hệ:** `minReason` nằm trong `1..500`, và mọi trường `Select::relationship` trong hộp thoại phải trỏ tới model đã đăng ký resource trong panel.

## Máy chủ kiểm gì khi chạy action {#tren-may-chu}

`POST {path}/_action/{resource}/{action}` kiểm theo thứ tự sau, dừng ở bước đầu tiên không đạt:

1. Tên action có trên resource (`404` nếu không), người dùng qua `Policy::viewAny` (`403`).
2. Action một bản ghi: `key` phải là bản ghi trong `Resource::query($user)` (`404`). Action hàng loạt: `ids` từ 1 đến 100 khoá (`422`), một khoá ngoài `Resource::query($user)` thì cả lô `404`.
3. `canRun` chạy **trước** mọi bước kiểm dữ liệu: người không có quyền nhận `403`, không bao giờ nhận `422`. Với action hàng loạt, bản ghi `canRun` từ chối bị bỏ qua và thông báo ghi số bản ghi đã bỏ qua; nếu cả lô bị từ chối thì không chạy gì và trả thông báo cảnh báo.
4. Lý do được cắt khoảng trắng hai đầu, dài tối đa 1.000 ký tự và ít nhất `minReason` ký tự khi action dùng `->confirmReason(..)`; rồi đến Laravel `Validator` chạy trên các luật `->rules([...])`. Khoá của trường quan hệ phải là bản ghi người dùng được xem ở resource đích. Sai thì `422` trên đúng trường.
5. Handler chạy trong một giao dịch `DB::transaction`. Handler ném ngoại lệ thì mọi thay đổi bị huỷ. Với action một bản ghi, nếu sau khi chạy bản ghi không còn trong `Resource::query($user)` (đổi chủ, bị xoá) thì giao dịch bị huỷ và trả `403`.

Mỗi dòng của bảng có `_can.actions` cho biết người dùng chạy được action dòng nào, nên nút không được phép không hiện.

## Action dạng liên kết (`url` và `newTab`) {#action-lien-ket}

Khi nút hành động chỉ cần mở một đường dẫn tính từ bản ghi thay vì gọi `POST _action`, dùng `->url(fn (Model $record): ?string)` (trả `''` hoặc `null` để ẩn nút trên bản ghi đó) và tuỳ chọn `->newTab()` trên `Action`. Action liên kết dùng được ở cả đầu trang xem/sửa (`Resource::headerActions()`) lẫn thực đơn dòng (`Table::action()`), không áp dụng cho `HeaderAction` hay `BulkAction`.

Ví dụ nút đầu trang **"Xem danh mục"** trên sản phẩm trong Shop PHP:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Action,Icon,canRun,url"
Action::make('view-category', 'Xem danh mục')
    ->icon(Icon::Tag)
    ->canRun(static fn (Authenticatable $user): bool => app(CategoryPolicy::class)->viewAny($user))
    ->url(static fn (Product $product): string => $product->category_id > 0 ? "/admin/categories/{$product->category_id}/edit" : '');
```

Ví dụ nút trên từng dòng **"Xem khách hàng"** mở trong thẻ mới trên bảng đơn hàng (ẩn khi là đơn khách vãng lai không có `customer_id`):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="Action,Icon,newTab,canRun,url"
Action::make('view-customer', 'Xem khách hàng')
    ->icon(Icon::User)
    ->newTab()
    ->canRun(static fn (Authenticatable $user): bool => app(CustomerPolicy::class)->viewAny($user))
    ->url(static fn (Order $order): string => $order->customer_id !== null ? "/admin/customers/{$order->customer_id}" : '');
```

Quy tắc máy chủ, bảo mật và khởi động:

- **Quan hệ với `canRun`:** `canRun` vẫn là bắt buộc và chạy **trước**; hàm `url` chỉ được gọi **sau khi** `canRun` đã trả `true` (và không chạy với dòng đang trong thùng rác).
- **Lược đồ và dữ liệu dòng:** `Table.actions` phát `link: true` (cùng `new_tab: true` nếu khai), không phát `url`. Trên mỗi dòng, `_can.actions[tên]` chỉ `true` khi `canRun` cho phép, dòng không nằm trong thùng rác và URL hợp lệ; `_action_urls[tên]` chỉ có mặt khi `_can.actions[tên]` là `true`. Trên đầu trang xem/sửa (`Page.actions`), action liên kết chỉ có mặt (kèm `url`) khi `canRun` cho phép và URL hợp lệ.
- **Luật URL:** dùng chung quy tắc URL tương đối an toàn (bắt đầu bằng `/`, ký tự thứ hai không phải `/`, không `\`, không khoảng trắng hay ký tự điều khiển, tối đa `2048` ký tự). URL sai luật coi như không có và ghi `warn` tối đa một lần cho mỗi action trong một request.
- **Chặn `POST _action`:** gửi `POST {path}/_action/{resource}/{tên}` tới action liên kết luôn trả `404` như action không tồn tại, trước khi đọc thân request hay kiểm quyền resource.
- **Khởi động dừng khi:** `->url(..)` đi cùng `->handle(..)`, `->field(..)`, `->rules(..)` hoặc bất kỳ `->confirm*(..)` nào; hoặc gọi `->newTab()` mà không có `->url(..)`.
- **Hiển thị:** bộ hiển thị vẽ thẻ `<a href>` tải cả trang (không qua router SPA), giữ nguyên màu và biểu tượng như nút; `->newTab()` thêm `target="_blank" rel="noopener noreferrer"` và chữ ẩn cho trình đọc màn hình.

## Ngữ cảnh yêu cầu cho nhật ký kiểm toán {#ngu-canh-yeu-cau}

`Tinoleaf\RequestContext::current()` cho biết yêu cầu panel đang xử lý: panel, id và vai trò của người dùng đang đăng nhập, địa chỉ IP và cổng nguồn của máy khách, mã yêu cầu. Dùng được bên trong `Action::handle`, các phương thức `createRecord`, `updateRecord`, `deleteRecord` của `Resource`, hook `beforeReorder` và mọi dịch vụ được gọi từ chúng:

```php check="Action,ActionContext,ActionOutcome,canRun,handle,success"
Action::make('approve-payout', 'Duyệt chi trả')
    ->canRun([PayoutPolicy::class, 'update'])
    ->handle(static function (ActionContext $ctx, Payout $payout): ActionOutcome {
        $request = \Tinoleaf\RequestContext::current();
        if ($request !== null) {
            AuditLog::record('payout.approve', $request->userId, $request->ip, $request->port, $request->requestId);
        }

        $payout->update(['approved' => true]);

        return ActionOutcome::success('Đã duyệt chi trả');
    });
```

| Trường | Giá trị |
|---|---|
| `panelId` | Id của panel, ví dụ `admin`. |
| `userId` | `getAuthIdentifier()` dạng chuỗi của người dùng đang đăng nhập, giống `GET _me`. |
| `userRoles` | Giá trị `Panel::userRoles` trả cho người dùng; `''` khi không khai. |
| `ip` | Địa chỉ máy khách theo Laravel `$request->ip()` (tôn trọng cấu hình proxy tin cậy `TrustProxies`). |
| `port` | Cổng nguồn của máy khách (`?int`), lấy từ kết nối hoặc chặng trong `X-Forwarded-For` của proxy tin cậy; không lấy `X-Forwarded-Port`. |
| `requestId` | Mã theo dõi yêu cầu trả về trong `X-Request-Id`, dùng để nối các dòng nhật ký. |

- **Sau nginx:** muốn ghi cổng nguồn thì cho proxy ghi cổng kèm địa chỉ, ví dụ `proxy_set_header X-Forwarded-For "$remote_addr:$remote_port";`.
- **Có ở đâu:** mọi yêu cầu đã đăng nhập của panel, sau `access` và `loginGuard`; không có ở `_login`. Ngoài yêu cầu của panel, `RequestContext::current()` trả `null`.
- **Phân quyền:** handler của action có sẵn người dùng ở `$ctx->user`, nên ứng dụng tự kiểm luật riêng (vai trò, hạn mức số tiền) và từ chối trước khi làm.

## Kết quả `ActionOutcome`: `withRedirect` và `fillForm` {#action-outcome}

Mọi handler trả về `ActionOutcome` với 4 mức thông báo (`ActionOutcome::success`, `::warning`, `::danger`, `::info`), nội dung phụ `->withBody(...)`, điều hướng nội bộ `->withRedirect($pageId)` (chỉ nhận id trang trong panel, ví dụ `'orders'` hoặc `'products/42/edit'`) và điền sẵn trường trên trang sửa `->fillForm($values)`:

```php check="ActionOutcome,success,withBody,withRedirect"
return ActionOutcome::success('Đã xác nhận đơn hàng')
    ->withBody('Đơn đã chuyển sang trạng thái Đang giao.')
    ->withRedirect('orders');
```

### Điền sẵn biểu mẫu không tự lưu (`fillForm`) {#fill-form}

Dùng `->fillForm(['description' => ...])` trên action một bản ghi (đầu trang sửa) để gợi ý giá trị cho các trường trong form mà **không tự lưu vào cơ sở dữ liệu**. Ví dụ action **"Viết mô tả mẫu"** trong Shop PHP:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Action,ActionContext,ActionOutcome,Icon,canRun,handle,success,withBody,fillForm"
Action::make('draft-description', 'Viết mô tả mẫu')
    ->icon(Icon::Doc)
    ->canRun([ProductPolicy::class, 'update'])
    ->handle(static function (ActionContext $ctx, Product $product): ActionOutcome {
        $categoryName = Category::query()->find($product->category_id)?->name ?: 'tiệm bánh';
        $draft = "{$product->name} thuộc danh mục {$categoryName} — làm mới mỗi ngày từ nguyên liệu chọn lọc tại Tiệm bánh Lá.";

        return ActionOutcome::success('Đã điền mô tả mẫu')
            ->withBody('Kiểm tra nội dung rồi bấm Lưu để áp dụng.')
            ->fillForm(['description' => $draft]);
    });
```

Quy tắc bảo mật và hành vi của `fillForm`:

- **Lọc phía máy chủ:** máy chủ chỉ giữ `fill_form` cho **action một bản ghi của resource** (`Table::action` và `Resource::headerActions`), và tự động loại mọi khoá không phải tên trường đã khai trong `Resource::form`. Với action hàng loạt (`BulkAction`) và action đầu bảng (`HeaderAction`), máy chủ bỏ hẳn `fill_form`.
- **Áp trên trang sửa:** bộ hiển thị chỉ áp `fill_form` khi action chạy từ đầu trang sửa của chính bản ghi đó, đánh dấu form đã sửa (`SaveBar`) và hiện nút **Hoàn tác** một bước (mất khi người dùng sửa tiếp hoặc lưu).
- **Soạn nháp từ đầu:** trang tạo mới không dùng `fillForm`; hãy dùng `HeaderAction` ở đầu bảng để tạo bản ghi nháp rồi gọi `->withRedirect("products/{$draft->id}/edit")`.

:::cards
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận, gõ tên, bắt buộc lý do và biểu mẫu hộp thoại với `field` và `rules`.
- actions/bulk-delete-action | BulkDeleteAction | Xoá hàng loạt tích hợp sẵn trong một giao dịch.
:::
